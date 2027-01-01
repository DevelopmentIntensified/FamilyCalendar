/**
 * Client state for the feeds card (Account › Calendar) and the document-links
 * list (event and task sheets): every write goes through `calendar.api.ts`,
 * shows a pending flag at once and ends in one inline line (never a bare alert).
 *
 * Doc: ./README.md#ics-feeds-and-document-links
 */
import type { CalendarApi, DocumentLinkKind } from './calendar.api';
import type {
	CalendarDocumentLinkWire,
	CalendarFeedSyncResponse,
	CalendarFeedWire,
	CalendarFeedsResponse
} from './calendar.contract';

export type FeedsApi = Pick<CalendarApi, 'getFeeds' | 'addFeed' | 'syncFeed' | 'removeFeed'>;
export type DocumentLinksApi = Pick<
	CalendarApi,
	'listDocumentLinks' | 'addDocumentLink' | 'removeDocumentLink'
>;

export interface FeedNote {
	readonly ok: boolean;
	readonly line: string;
}

function plural(n: number, one: string, many: string): string {
	return `${n} ${n === 1 ? one : many}`;
}

/** One sync report as words. */
export function feedSyncNote(report: CalendarFeedSyncResponse): FeedNote {
	const parts: string[] = [];
	if (report.added > 0) parts.push(`added ${plural(report.added, 'event', 'events')}`);
	if (report.updated > 0) parts.push(`updated ${report.updated}`);
	if (report.removed > 0) parts.push(`removed ${report.removed}`);
	const name = report.feed.name;
	const error = report.feed.lastError ? ` ${report.feed.lastError}` : '';
	return {
		ok: !report.feed.lastError,
		line:
			parts.length > 0
				? `${name}: ${parts.join(', ')}.${error}`
				: `${name}: already up to date.${error}`
	};
}

export type FeedsBusy = 'loading' | 'adding' | `sync:${string}` | `remove:${string}` | null;

export class CalendarFeedsState {
	data = $state<CalendarFeedsResponse | null>(null);
	busy = $state<FeedsBusy>(null);
	note = $state<FeedNote | null>(null);
	url = $state('');
	name = $state('');
	calendarId = $state('');

	constructor(private readonly api: FeedsApi) {}

	async load(): Promise<void> {
		this.busy = 'loading';
		const result = await this.api.getFeeds();
		this.busy = null;
		if (!result.ok) {
			this.note = { ok: false, line: result.error };
			return;
		}
		this.data = result.data;
		this.calendarId = this.calendarId || result.data.calendars[0]?.id || '';
	}

	private replace(feed: CalendarFeedWire): void {
		if (!this.data) return;
		const known = this.data.feeds.some((row) => row.id === feed.id);
		this.data = {
			...this.data,
			feeds: known
				? this.data.feeds.map((row) => (row.id === feed.id ? feed : row))
				: [...this.data.feeds, feed]
		};
	}

	async add(): Promise<void> {
		if (this.busy) return;
		this.busy = 'adding';
		this.note = null;
		const result = await this.api.addFeed({
			url: this.url,
			name: this.name,
			calendarId: this.calendarId
		});
		this.busy = null;
		if (!result.ok) {
			this.note = { ok: false, line: result.error };
			return;
		}
		this.replace(result.data.feed);
		this.url = '';
		this.name = '';
		this.note = feedSyncNote(result.data);
	}

	async sync(id: string): Promise<void> {
		if (this.busy) return;
		this.busy = `sync:${id}`;
		this.note = null;
		const result = await this.api.syncFeed(id);
		this.busy = null;
		if (!result.ok) {
			this.note = { ok: false, line: result.error };
			await this.load();
			return;
		}
		this.replace(result.data.feed);
		this.note = feedSyncNote(result.data);
	}

	async remove(id: string): Promise<void> {
		if (this.busy) return;
		this.busy = `remove:${id}`;
		this.note = null;
		const result = await this.api.removeFeed(id);
		this.busy = null;
		if (!result.ok) {
			this.note = { ok: false, line: result.error };
			return;
		}
		if (this.data)
			this.data = { ...this.data, feeds: this.data.feeds.filter((row) => row.id !== id) };
		this.note = { ok: true, line: 'Unsubscribed. Events already added stay on your calendar.' };
	}
}

export class CalendarDocumentLinksState {
	links = $state<readonly CalendarDocumentLinkWire[]>([]);
	loaded = $state(false);
	busy = $state<'loading' | 'adding' | `remove:${string}` | null>(null);
	error = $state<string | null>(null);
	url = $state('');
	title = $state('');

	constructor(
		private readonly api: DocumentLinksApi,
		private readonly kind: DocumentLinkKind,
		private readonly id: string
	) {}

	async load(): Promise<void> {
		this.busy = 'loading';
		const result = await this.api.listDocumentLinks(this.kind, this.id);
		this.busy = null;
		this.loaded = true;
		if (result.ok) this.links = result.data.links;
		else this.error = result.error;
	}

	async add(): Promise<void> {
		if (this.busy || !this.url.trim()) return;
		this.busy = 'adding';
		this.error = null;
		const result = await this.api.addDocumentLink(this.kind, this.id, {
			url: this.url,
			title: this.title
		});
		this.busy = null;
		if (!result.ok) {
			this.error = result.error;
			return;
		}
		this.links = [...this.links, result.data];
		this.url = '';
		this.title = '';
	}

	/** Link a file or folder chosen in the Nextcloud picker. */
	async addPicked(url: string, title: string): Promise<void> {
		this.url = url;
		this.title = title;
		await this.add();
	}

	async remove(linkId: string): Promise<void> {
		if (this.busy) return;
		this.busy = `remove:${linkId}`;
		this.error = null;
		const before = this.links;
		this.links = before.filter((row) => row.id !== linkId);
		const result = await this.api.removeDocumentLink(this.kind, this.id, linkId);
		this.busy = null;
		if (!result.ok) {
			this.links = before;
			this.error = result.error;
		}
	}
}
