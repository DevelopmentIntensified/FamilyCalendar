/**
 * links state: the "Linked" block on a Task, Event, shopping item or Bill. It
 * loads the links, adds one with an optimistic chip, and removes one with a
 * rollback; the picker's candidates load once per kind, on demand.
 *
 * Doc: ./README.md#public-interface
 */
import type { LinkWire } from './links.contract';
import type { LinkCandidate, LinksApi } from './links.api';
import type { LinkKind } from './links.rules';

/** What each kind of item may be linked to in the picker (a Bill comes from the person's Budget). */
export function pickerKindsFor(self: LinkKind): LinkKind[] {
	return self === 'task' ? ['event', 'grocery_item', 'bill'] : ['task'];
}

export const LINK_KIND_LABEL: Record<LinkKind, string> = {
	task: 'Task',
	event: 'Event',
	bill: 'Bill',
	grocery_item: 'Shopping'
};

export class LinksState {
	links = $state<LinkWire[]>([]);
	loading = $state(true);
	error = $state<string | null>(null);
	pickKind = $state<LinkKind>('task');
	candidates = $state<LinkCandidate[]>([]);
	candidatesLoading = $state(false);
	pickId = $state('');
	adding = $state(false);

	private cache = new Map<LinkKind, LinkCandidate[]>();

	constructor(
		private readonly deps: {
			api: LinksApi;
			self: { kind: LinkKind; id: string };
			/** The page re-reads its Tasks after a follow switch moved a date. */
			onTaskDateChanged?: () => void;
		}
	) {
		this.pickKind = pickerKindsFor(deps.self.kind)[0];
	}

	get kinds(): LinkKind[] {
		return pickerKindsFor(this.deps.self.kind);
	}

	/** Candidates not already linked. */
	get available(): LinkCandidate[] {
		const taken = new Set(
			this.links.filter((l) => l.other.kind === this.pickKind).map((l) => l.other.id)
		);
		return this.candidates.filter((c) => !taken.has(c.id));
	}

	async load(): Promise<void> {
		this.loading = true;
		const res = await this.deps.api.list(this.deps.self.kind, this.deps.self.id);
		if (res.ok) {
			this.links = res.data.links;
			this.error = null;
		} else this.error = res.error;
		this.loading = false;
	}

	async chooseKind(kind: LinkKind): Promise<void> {
		this.pickKind = kind;
		this.pickId = '';
		await this.loadCandidates();
	}

	async loadCandidates(): Promise<void> {
		const cached = this.cache.get(this.pickKind);
		if (cached) {
			this.candidates = cached;
			return;
		}
		this.candidatesLoading = true;
		const kind = this.pickKind;
		const res =
			kind === 'task'
				? await this.deps.api.taskCandidates()
				: kind === 'event'
					? await this.deps.api.eventCandidates()
					: kind === 'grocery_item'
						? await this.deps.api.groceryCandidates()
						: await this.deps.api.billCandidates();
		this.candidatesLoading = false;
		if (!res.ok) {
			this.error = res.error;
			return;
		}
		this.cache.set(kind, res.data);
		if (this.pickKind === kind) this.candidates = res.data;
	}

	async add(): Promise<void> {
		const target = this.candidates.find((c) => c.id === this.pickId);
		if (!target || this.adding) return;
		this.adding = true;
		const res = await this.deps.api.add(this.deps.self, { kind: this.pickKind, id: target.id });
		this.adding = false;
		if (!res.ok) {
			this.error = res.error;
			return;
		}
		this.error = null;
		this.pickId = '';
		if (!this.links.some((l) => l.id === res.data.link.id)) {
			this.links = [...this.links, res.data.link];
		}
	}

	/** Toggle "due date follows the event"; on success the Task's new date is the server's, so ask the page to refresh. */
	async setFollowDate(linkId: string, followDate: boolean): Promise<void> {
		const before = this.links;
		this.links = before.map((l) => (l.id === linkId ? { ...l, followDate } : l));
		const res = await this.deps.api.setFollowDate(linkId, followDate);
		if (!res.ok) {
			this.links = before;
			this.error = res.error;
			return;
		}
		this.error = null;
		if (followDate) this.deps.onTaskDateChanged?.();
	}

	async remove(linkId: string): Promise<void> {
		const before = this.links;
		this.links = before.filter((l) => l.id !== linkId);
		const res = await this.deps.api.remove(linkId);
		if (!res.ok) {
			this.links = before;
			this.error = res.error;
		}
	}
}
