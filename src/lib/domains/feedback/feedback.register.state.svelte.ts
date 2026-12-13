/**
 * feedback register state: one admin register's client state, one class per
 * kind so the rows stay typed (a bug row and a phrase row render differently).
 *
 * The class owns the optimistic resolve, its rollback, the pending flag and
 * the toast; the export text is derived from the open rows, so a resolve
 * removes the row from the agent text without a reload (issue 262). Runes and
 * methods only — no `$effect` — so it is tested in node with a fake api and
 * `memoryToasts()`.
 *
 * The admin screen builds one of these from its page data and passes the
 * fields to `ui/FeedbackRegister.svelte`; `now` and `zone` come from the
 * page load (the same pair the server export used), never from the clock
 * here (rule R5).
 *
 * Doc: ./README.md#public-interface
 */
import type { Toasts } from '$lib/kernel/client/toasts.svelte';
import { dayKey } from '$lib/kernel/time/dates';
import type {
	FeedbackBugBulkApi,
	FeedbackPhraseBulkApi,
	FeedbackRegisterApi
} from './feedback.api';
import type {
	BugReportWithReporter,
	FeedbackBugRegister,
	FeedbackPhraseRegister,
	UnmatchedPhraseView
} from './feedback.contract';
import { formatBugReportsExport, formatUnmatchedPhrasesExport } from './feedback.export.rules';
import {
	bugReportCountLabel,
	markBugReportResolved,
	markBugReportsReopened,
	markBugReportsResolved,
	markUnmatchedPhraseResolved,
	markUnmatchedPhrasesReopened,
	markUnmatchedPhrasesResolved,
	unmatchedPhraseCountLabel
} from './feedback.rules';

/** The bug-report register: rows, an optimistic resolve and the agent export text. */
export class FeedbackBugRegisterState {
	open = $state<BugReportWithReporter[]>([]);
	resolved = $state<BugReportWithReporter[]>([]);
	/** The row a resolve is in flight for, so its button can show it. */
	pendingId = $state<string | null>(null);
	/** Ids ticked for "Resolve selected", in tick order. */
	selected = $state<string[]>([]);
	/** A bulk resolve or its Undo is in flight; every resolve control waits. */
	bulkPending = $state(false);

	private readonly api: FeedbackRegisterApi & FeedbackBugBulkApi;
	/** The last bulk call (or Undo) in flight, so a test can await it. */
	private inflight: Promise<void> = Promise.resolve();
	private readonly toasts: Toasts;
	private readonly now: Date;
	private readonly zone: string;
	/** `YYYY-MM-DD` for the export's download name, in the page's zone. */
	readonly today: string;

	/**
	 * The agent-ready text of the open rows only (issue 262: it follows a
	 * resolve). A getter, not a `$derived` field: the field initialiser would
	 * read `now`/`zone` before the constructor assigns them.
	 */
	get exportText(): string {
		return formatBugReportsExport(this.open, this.now, this.zone);
	}

	constructor(
		api: FeedbackRegisterApi & FeedbackBugBulkApi,
		toasts: Toasts,
		initial: FeedbackBugRegister,
		now: Date,
		zone: string
	) {
		this.api = api;
		this.toasts = toasts;
		this.now = now;
		this.zone = zone;
		this.today = dayKey(now, zone);
		this.open = [...initial.open];
		this.resolved = [...initial.resolved];
	}

	/** Resolve one report: optimistic move, then keep it or roll back and explain. */
	async resolve(id: string): Promise<void> {
		if (this.pendingId !== null || this.bulkPending) return;
		const open = this.open;
		const resolved = this.resolved;
		this.pendingId = id;
		const marked = markBugReportResolved({ open, resolved }, id, this.now);
		this.open = [...marked.open];
		this.resolved = [...marked.resolved];
		const result = await this.api.resolveBugReport(id);
		this.pendingId = null;
		if (!result.ok) {
			this.open = [...open];
			this.resolved = [...resolved];
			this.toasts.error(result.error);
			return;
		}
		this.selected = this.selected.filter((selectedId) => selectedId !== id);
		this.toasts.success('Resolved');
	}

	/** Tick or untick one open report for "Resolve selected". */
	toggleSelected(id: string): void {
		this.selected = this.selected.includes(id)
			? this.selected.filter((selectedId) => selectedId !== id)
			: [...this.selected, id];
	}

	/** "Resolve all open": every report the register shows as open, in one call. */
	resolveAllOpen(): Promise<void> {
		return this.track(this.resolveMany(this.open.map((row) => row.id)));
	}

	/** "Resolve selected": the ticked reports that are still open, in one call. */
	resolveSelected(): Promise<void> {
		return this.track(this.resolveMany(this.selected));
	}

	/** Resolves once the last bulk call or Undo has settled. */
	settled(): Promise<void> {
		return this.inflight;
	}

	private track(run: Promise<void>): Promise<void> {
		this.inflight = run;
		return run;
	}

	/** Optimistic bulk close, then keep it with an Undo toast or roll back and explain. */
	private async resolveMany(ids: readonly string[]): Promise<void> {
		if (this.pendingId !== null || this.bulkPending) return;
		const openIds = new Set(this.open.map((row) => row.id));
		const targets = ids.filter((id) => openIds.has(id));
		if (targets.length === 0) return;
		const before = { open: this.open, resolved: this.resolved, selected: this.selected };
		this.bulkPending = true;
		const marked = markBugReportsResolved(before, targets, this.now);
		this.open = [...marked.open];
		this.resolved = [...marked.resolved];
		this.selected = this.selected.filter((id) => !targets.includes(id));
		const result = await this.api.resolveBugReports(targets);
		this.bulkPending = false;
		if (!result.ok) {
			this.open = [...before.open];
			this.resolved = [...before.resolved];
			this.selected = [...before.selected];
			this.toasts.error(result.error);
			return;
		}
		const closed = [...result.data.ids];
		this.toasts.success(`Resolved ${bugReportCountLabel(closed.length)}`, {
			label: 'Undo',
			run: () => void this.track(this.reopen(closed))
		});
	}

	/** Undo a bulk close: optimistic move back to open, then keep it or roll back. */
	private async reopen(ids: readonly string[]): Promise<void> {
		if (ids.length === 0 || this.bulkPending) return;
		const before = { open: this.open, resolved: this.resolved };
		this.bulkPending = true;
		const marked = markBugReportsReopened(before, ids);
		this.open = [...marked.open];
		this.resolved = [...marked.resolved];
		const result = await this.api.reopenBugReports(ids);
		this.bulkPending = false;
		if (!result.ok) {
			this.open = [...before.open];
			this.resolved = [...before.resolved];
			this.toasts.error(result.error);
			return;
		}
		this.toasts.success(`Reopened ${bugReportCountLabel(result.data.ids.length)}`);
	}
}

/** The unmatched-phrase register: the same shape and behaviour, phrase rows. */
export class FeedbackPhraseRegisterState {
	open = $state<UnmatchedPhraseView[]>([]);
	resolved = $state<UnmatchedPhraseView[]>([]);
	pendingId = $state<string | null>(null);
	/** "Resolve all open" or its Undo is in flight; every resolve control waits. */
	bulkPending = $state(false);

	private readonly api: FeedbackRegisterApi & FeedbackPhraseBulkApi;
	/** The last bulk call (or Undo) in flight, so a test can await it. */
	private inflight: Promise<void> = Promise.resolve();
	private readonly toasts: Toasts;
	private readonly now: Date;
	private readonly zone: string;
	readonly today: string;

	/** The same getter shape as the bug register (issue 262). */
	get exportText(): string {
		return formatUnmatchedPhrasesExport(this.open, this.now, this.zone);
	}

	constructor(
		api: FeedbackRegisterApi & FeedbackPhraseBulkApi,
		toasts: Toasts,
		initial: FeedbackPhraseRegister,
		now: Date,
		zone: string
	) {
		this.api = api;
		this.toasts = toasts;
		this.now = now;
		this.zone = zone;
		this.today = dayKey(now, zone);
		this.open = [...initial.open];
		this.resolved = [...initial.resolved];
	}

	/** Resolve one phrase: optimistic move, then keep it or roll back and explain. */
	async resolve(id: string): Promise<void> {
		if (this.pendingId !== null || this.bulkPending) return;
		const open = this.open;
		const resolved = this.resolved;
		this.pendingId = id;
		const marked = markUnmatchedPhraseResolved({ open, resolved }, id, this.now);
		this.open = [...marked.open];
		this.resolved = [...marked.resolved];
		const result = await this.api.resolveUnmatchedPhrase(id);
		this.pendingId = null;
		if (!result.ok) {
			this.open = [...open];
			this.resolved = [...resolved];
			this.toasts.error(result.error);
			return;
		}
		this.toasts.success('Resolved');
	}

	/** "Resolve all open": every phrase the register shows as open, in one call. */
	resolveAllOpen(): Promise<void> {
		return this.track(this.resolveMany(this.open.map((row) => row.id)));
	}

	/** Resolves once the last bulk call or Undo has settled. */
	settled(): Promise<void> {
		return this.inflight;
	}

	private track(run: Promise<void>): Promise<void> {
		this.inflight = run;
		return run;
	}

	/** Optimistic bulk resolve, then keep it with an Undo toast or roll back and explain. */
	private async resolveMany(ids: readonly string[]): Promise<void> {
		if (this.pendingId !== null || this.bulkPending) return;
		const openIds = new Set(this.open.map((row) => row.id));
		const targets = ids.filter((id) => openIds.has(id));
		if (targets.length === 0) return;
		const before = { open: this.open, resolved: this.resolved };
		this.bulkPending = true;
		const marked = markUnmatchedPhrasesResolved(before, targets, this.now);
		this.open = [...marked.open];
		this.resolved = [...marked.resolved];
		const result = await this.api.resolveUnmatchedPhrases(targets);
		this.bulkPending = false;
		if (!result.ok) {
			this.open = [...before.open];
			this.resolved = [...before.resolved];
			this.toasts.error(result.error);
			return;
		}
		const closed = [...result.data.ids];
		this.toasts.success(`Resolved ${unmatchedPhraseCountLabel(closed.length)}`, {
			label: 'Undo',
			run: () => void this.track(this.reopen(closed))
		});
	}

	/** Undo a bulk resolve: optimistic move back to open, then keep it or roll back. */
	private async reopen(ids: readonly string[]): Promise<void> {
		if (ids.length === 0 || this.bulkPending) return;
		const before = { open: this.open, resolved: this.resolved };
		this.bulkPending = true;
		const marked = markUnmatchedPhrasesReopened(before, ids);
		this.open = [...marked.open];
		this.resolved = [...marked.resolved];
		const result = await this.api.reopenUnmatchedPhrases(ids);
		this.bulkPending = false;
		if (!result.ok) {
			this.open = [...before.open];
			this.resolved = [...before.resolved];
			this.toasts.error(result.error);
			return;
		}
		this.toasts.success(`Reopened ${unmatchedPhraseCountLabel(result.data.ids.length)}`);
	}
}
