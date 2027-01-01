/**
 * Client state for the Nextcloud card (Account › Calendar) and the file picker
 * (document links on events and tasks): every call goes through
 * `calendar.api.ts`, with a pending flag at once and the outcome as one inline
 * line (never a bare alert).
 *
 * Doc: ./README.md#nextcloud
 */
import type { CalendarApi } from './calendar.api';
import type {
	CalendarNextcloudBrowseResponse,
	CalendarNextcloudEntryWire,
	CalendarNextcloudResponse
} from './calendar.contract';

export type NextcloudApi = Pick<
	CalendarApi,
	'getNextcloud' | 'saveNextcloud' | 'removeNextcloud' | 'browseNextcloud'
>;

export interface NextcloudNote {
	readonly ok: boolean;
	readonly line: string;
}

export class CalendarNextcloudState {
	link = $state<CalendarNextcloudResponse | null>(null);
	busy = $state<'loading' | 'saving' | 'removing' | null>(null);
	note = $state<NextcloudNote | null>(null);
	baseUrl = $state('');
	username = $state('');
	appPassword = $state('');

	constructor(private readonly api: NextcloudApi) {}

	private adopt(link: CalendarNextcloudResponse): void {
		this.link = link;
		this.baseUrl = link.baseUrl ?? this.baseUrl;
		this.username = link.username ?? this.username;
		this.appPassword = '';
	}

	async load(): Promise<void> {
		this.busy = 'loading';
		const result = await this.api.getNextcloud();
		this.busy = null;
		if (result.ok) this.adopt(result.data);
		else this.note = { ok: false, line: result.error };
	}

	async save(): Promise<void> {
		if (this.busy) return;
		this.busy = 'saving';
		this.note = null;
		const result = await this.api.saveNextcloud({
			baseUrl: this.baseUrl,
			username: this.username,
			appPassword: this.appPassword.trim() || null
		});
		this.busy = null;
		if (!result.ok) {
			this.note = { ok: false, line: result.error };
			return;
		}
		const wasLinked = this.link?.linked === true;
		this.adopt(result.data);
		this.note = {
			ok: true,
			line: wasLinked
				? 'Saved.'
				: 'Connected. Pick files from Nextcloud when you add a link to an event or a task.'
		};
	}

	async remove(): Promise<void> {
		if (this.busy) return;
		this.busy = 'removing';
		const result = await this.api.removeNextcloud();
		this.busy = null;
		if (!result.ok) {
			this.note = { ok: false, line: result.error };
			return;
		}
		if (this.link) {
			this.link = {
				...this.link,
				linked: false,
				baseUrl: null,
				username: null,
				lastCheckedAt: null
			};
		}
		this.appPassword = '';
		this.note = { ok: true, line: 'Disconnected. Links already added stay where they are.' };
	}
}

/** Browsing one folder at a time and choosing an entry. */
export class CalendarNextcloudPickerState {
	page = $state<CalendarNextcloudBrowseResponse | null>(null);
	busy = $state(false);
	error = $state<string | null>(null);

	constructor(private readonly api: Pick<CalendarApi, 'browseNextcloud'>) {}

	async open(path = ''): Promise<void> {
		if (this.busy) return;
		this.busy = true;
		this.error = null;
		const result = await this.api.browseNextcloud(path);
		this.busy = false;
		if (result.ok) this.page = result.data;
		else this.error = result.error;
	}

	async up(): Promise<void> {
		if (this.page?.parent != null) await this.open(this.page.parent);
	}

	/** Open a folder; a file is left to the caller to link. */
	async enter(entry: CalendarNextcloudEntryWire): Promise<void> {
		if (entry.folder) await this.open(entry.path);
	}
}
