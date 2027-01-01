/**
 * The Lodestone card's client state (#361): load the link, link/relink, sync
 * and unlink through `calendar.api.ts`, with a pending flag at once and the
 * outcome as one inline line (never a bare alert).
 *
 * Doc: ./README.md#lodestone-link
 */
import type { CalendarApi } from './calendar.api';
import type {
	CalendarLodestoneLinkResponse,
	CalendarLodestoneSyncResponse
} from './calendar.contract';

export type LodestoneApi = Pick<
	CalendarApi,
	'getLodestoneLink' | 'saveLodestoneLink' | 'removeLodestoneLink' | 'syncLodestone'
>;

export type LodestoneBusy = 'loading' | 'saving' | 'syncing' | 'removing' | null;

/** The result line under the card, plus the names and errors worth listing. */
export interface LodestoneNote {
	readonly ok: boolean;
	readonly line: string;
	readonly details: readonly string[];
}

function plural(n: number, one: string, many: string): string {
	return `${n} ${n === 1 ? one : many}`;
}

/** One sync report as words. */
export function lodestoneSyncNote(report: CalendarLodestoneSyncResponse): LodestoneNote {
	const parts: string[] = [];
	if (report.added > 0) parts.push(`added ${plural(report.added, 'date', 'dates')} from Lodestone`);
	if (report.updated > 0) parts.push(`updated ${report.updated}`);
	if (report.sent > 0)
		parts.push(`sent ${plural(report.sent, 'birthday', 'birthdays')} to Lodestone`);
	if (report.peopleSent > 0)
		parts.push(`sent ${plural(report.peopleSent, 'event', 'events')} with people to Lodestone`);
	if (report.peopleEdited > 0)
		parts.push(`carried ${plural(report.peopleEdited, 'edit', 'edits')} between the two`);
	if (report.removed > 0)
		parts.push(`removed ${plural(report.removed, 'deleted date', 'deleted dates')}`);
	const line =
		parts.length > 0
			? `Synced: ${parts.join(', ')}.`
			: 'Synced. Everything was already up to date.';
	const details = [
		...report.errors,
		...(report.unmatched.length > 0
			? [`No Lodestone person named ${report.unmatched.join(', ')}.`]
			: [])
	];
	return { ok: report.errors.length === 0, line, details };
}

export class CalendarLodestoneState {
	link = $state<CalendarLodestoneLinkResponse | null>(null);
	busy = $state<LodestoneBusy>(null);
	note = $state<LodestoneNote | null>(null);
	baseUrl = $state('');
	token = $state('');
	calendarId = $state('');

	constructor(private readonly api: LodestoneApi) {}

	private adopt(link: CalendarLodestoneLinkResponse): void {
		this.link = link;
		this.baseUrl = link.baseUrl ?? this.baseUrl;
		this.calendarId = link.calendarId ?? (this.calendarId || link.calendars[0]?.id || '');
		this.token = '';
	}

	async load(): Promise<void> {
		this.busy = 'loading';
		const result = await this.api.getLodestoneLink();
		this.busy = null;
		if (result.ok) this.adopt(result.data);
		else this.note = { ok: false, line: result.error, details: [] };
	}

	async save(): Promise<void> {
		if (this.busy) return;
		this.busy = 'saving';
		this.note = null;
		const result = await this.api.saveLodestoneLink({
			baseUrl: this.baseUrl,
			token: this.token.trim() || null,
			calendarId: this.calendarId
		});
		this.busy = null;
		if (!result.ok) {
			this.note = { ok: false, line: result.error, details: [] };
			return;
		}
		const wasLinked = this.link?.linked === true;
		this.adopt(result.data);
		this.note = {
			ok: true,
			line: wasLinked
				? 'Saved. Sync to bring the changes over.'
				: 'Linked to Lodestone. Tap Sync now to bring your dates over.',
			details: []
		};
	}

	async sync(): Promise<void> {
		if (this.busy) return;
		this.busy = 'syncing';
		this.note = null;
		const result = await this.api.syncLodestone();
		this.busy = null;
		if (!result.ok) {
			this.note = { ok: false, line: result.error, details: [] };
			return;
		}
		if (this.link) this.link = { ...this.link, lastSyncedAt: result.data.lastSyncedAt };
		this.note = lodestoneSyncNote(result.data);
	}

	async remove(): Promise<void> {
		if (this.busy) return;
		this.busy = 'removing';
		const result = await this.api.removeLodestoneLink();
		this.busy = null;
		if (!result.ok) {
			this.note = { ok: false, line: result.error, details: [] };
			return;
		}
		if (this.link)
			this.link = {
				...this.link,
				linked: false,
				baseUrl: null,
				lastSyncedAt: null,
				needsNewToken: false
			};
		this.note = {
			ok: true,
			line: 'Unlinked. Dates already added stay on your calendar.',
			details: []
		};
	}
}
