/**
 * tasks page state — the `/calendar/tasks` screen's behaviour: the chips,
 * search, sort and jump-bar state, the per-id optimistic completion override,
 * the focus start/stop with its 4 s settle, the category manager's optimistic
 * rename/delete, the editor sheet's save, and every toast the page prints.
 *
 * No `$effect` and no DOM: side effects are explicit methods and the clock is
 * passed in, so the class is tested in node with a fake api (`port-ui.md`).
 * Timers go through the kernel scheduler port.
 *
 * Legacy homes folded in: the page's script (`+page.svelte:1-419`),
 * `client/taskFeedback.ts`, `client/taskFocus.ts`, `client/taskEditSave.ts`,
 * `client/taskCategories.ts`, `utils/familyTaskActions.ts` and
 * `components/tasks/TaskCategoryManager.svelte`'s optimistic list.
 */

import { localPref } from '$lib/kernel/client/localPref';
import { queueMutation } from '$lib/kernel/client/offlineQueue';
import type { ToastAction, Toasts } from '$lib/kernel/client/toasts.svelte';
import { systemClock } from '$lib/kernel/time/clock';
import { systemScheduler, type Scheduler } from '$lib/kernel/time/scheduler';
import type { TasksApi } from './tasks.api';
import type {
	TaskCategoryItem,
	TaskUpdatePayload,
	TaskPageRow,
	TaskRosterMember,
	TaskSections
} from './tasks.contract';
import { buildTaskEditPayload, type TaskEditDraft } from './tasks.editor.rules';
import { taskRecurringCompleteText, taskRecurringSkipText } from './tasks.display.rules';
import {
	matchesTaskCategory,
	matchesTaskDue,
	matchesTaskMember,
	taskDueColumns,
	taskFilterSummary,
	taskInactiveRows,
	taskTopThree,
	type TaskDueFilter,
	type TaskFilterKey
} from './tasks.overview.rules';
import {
	matchesTaskChip,
	matchesTaskSearch,
	matchesTaskTagFilter,
	sortTaskRows,
	splitTasksByRecurrence,
	taskAssignmentsCard,
	taskInOwnerView,
	taskMemberName,
	taskTimeFilterView,
	TASK_SORT_KEYS,
	TASK_TIME_FILTERS,
	type TaskChip,
	type TaskRecentCompletion,
	type TaskOwnerView,
	type TaskSortKey,
	type TaskTimeFilter
} from './tasks.list.rules';

/** The desktop clocks its queue within seconds; the phone waits 4 s too (#290). */
export const FOCUS_SETTLE_MS = 4_000;

const SORT_KEY = 'familyplanz:tasksSortBy';
const TAG_FILTER_KEY = 'familyplanz:tagFilter';
const PREF_VERSION = 1;
const UNDO_CHANGED = "Couldn't undo — the task may have changed. Refresh and try again.";
const UNDO_OFFLINE = "Couldn't undo — check your connection and try again.";

const isSortKey = (raw: unknown): raw is TaskSortKey =>
	typeof raw === 'string' && TASK_SORT_KEYS.some((entry) => entry.value === raw);
const isString = (raw: unknown): raw is string => typeof raw === 'string';

type PrefStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export type TasksStateOptions = {
	readonly api: TasksApi;
	readonly toasts: Toasts;
	/** Re-reads the page's load data (SvelteKit `invalidateAll`). */
	readonly refresh: () => Promise<void>;
	readonly sections: TaskSections;
	/** The viewer's recurring check-offs of the last seven days (Done's recurring half). */
	readonly recentCompletions?: readonly TaskRecentCompletion[];
	/** Labels of the page's own load legs that degraded (the layout's warnings). */
	readonly loadWarnings?: readonly string[];
	readonly categories: readonly TaskCategoryItem[];
	readonly roster: readonly TaskRosterMember[];
	readonly currentUserId: string | undefined;
	/** The clock, for due buckets and toasts (R5). */
	readonly clock?: () => Date;
	readonly schedule?: Scheduler;
	readonly storage?: PrefStorage | null;
};

export class TasksPageState {
	/** Server rows, plus rows the quick-add added optimistically. */
	private serverRows = $state<TaskPageRow[]>([]);
	private addedRows = $state<TaskPageRow[]>([]);
	/** Pending / requested assignment queues, straight from the load. */
	pendingAssignments = $state<TaskPageRow[]>([]);
	requestedByMe = $state<TaskPageRow[]>([]);
	/** Recurring check-offs from the history table (a recurring row's completedAt stays null). */
	private recentCompletions = $state<TaskRecentCompletion[]>([]);
	/** Legs of the load that degraded, named by the read. */
	warnings = $state<string[]>([]);
	/** TaskId → optimistic completion state while a toggle is in flight. */
	private completedOverride = $state<Record<string, boolean>>({});
	/**
	 * TaskFocus runs one open span per user, so a single override is enough:
	 * the tapped row flips now, the team re-read drops it after the settle.
	 */
	private focusOverride = $state<{ id: string; startedAt: string | null } | null>(null);
	/** TaskId → the web session's optimistic state until the re-read lands (#347). */
	private sessionOverride = $state<Record<string, { startedAt: string | null; id: string | null }>>(
		{}
	);
	/** TaskId → optimistic inactive flag while a park/reactivate is in flight (#345). */
	private inactiveOverride = $state<Record<string, boolean>>({});

	chip = $state<TaskChip>('all');
	view = $state<TaskOwnerView>('any');
	timeFilter = $state<TaskTimeFilter>('all');
	searchQuery = $state('');
	sortBy = $state<TaskSortKey>('urgency');
	tagFilter = $state('');
	/** The C top's extra axes (#344/#348): who it is for, its category, its due window. */
	member = $state<string | null>(null);
	categoryFilter = $state<string>('all');
	dueFilter = $state<TaskDueFilter>('any');
	busyId = $state<string | null>(null);
	focusBusyId = $state<string | null>(null);
	celebratingId = $state<string | null>(null);
	clearBusy = $state(false);
	editing = $state<TaskPageRow | null>(null);
	editSaving = $state(false);
	categories = $state<TaskCategoryItem[]>([]);
	/** Multi-select (#346): on once a row is picked; the bulk bar acts on these ids. */
	selecting = $state(false);
	selectedIds = $state<string[]>([]);
	bulkBusy = $state(false);
	/** The inline banner text (`role="alert"` above the list). */
	error = $state('');

	private readonly api: TasksApi;
	private readonly toasts: Toasts;
	private readonly refresh: () => Promise<void>;
	private readonly roster: readonly TaskRosterMember[];
	private readonly currentUserId: string | undefined;
	private readonly clock: () => Date;
	private readonly schedule: Scheduler;
	private readonly sortPref: ReturnType<typeof localPref<TaskSortKey>>;
	private readonly tagPref: ReturnType<typeof localPref<string>>;
	private celebrateCancel: (() => void) | null = null;
	private settleCancel: (() => void) | null = null;

	constructor(options: TasksStateOptions) {
		this.api = options.api;
		this.toasts = options.toasts;
		this.refresh = options.refresh;
		this.roster = options.roster;
		this.currentUserId = options.currentUserId;
		this.clock = options.clock ?? systemClock.now;
		this.schedule = options.schedule ?? systemScheduler;
		this.sortPref = localPref({
			key: SORT_KEY,
			version: PREF_VERSION,
			fallback: 'urgency' as TaskSortKey,
			parse: (raw) => (isSortKey(raw) ? raw : null),
			storage: options.storage
		});
		this.tagPref = localPref({
			key: TAG_FILTER_KEY,
			version: PREF_VERSION,
			fallback: '',
			parse: (raw) => (isString(raw) ? raw : null),
			storage: options.storage
		});
		this.serverRows = [...options.sections.myTasks].map(normalizeDueShapes);
		this.pendingAssignments = [...options.sections.pendingAssignments];
		this.requestedByMe = [...options.sections.requestedByMe];
		this.recentCompletions = [...(options.recentCompletions ?? [])];
		this.warnings = [...new Set([...options.sections.warnings, ...(options.loadWarnings ?? [])])];
		this.categories = [...options.categories];
		this.sortBy = this.sortPref.read();
		this.tagFilter = this.tagPref.read();
	}

	// --- Row access -----------------------------------------------------------

	/** The roster name for a user id; `You` for the viewer, the id stub otherwise. */
	memberName = (userId: string): string =>
		taskMemberName(
			this.roster.find((member) => member.userId === userId),
			userId,
			this.currentUserId
		);

	/** Every row, the focus override applied — the row renders what it is told. */
	allRows = $derived.by((): TaskPageRow[] => {
		const serverIds = new Set(this.serverRows.map((row) => row.id));
		const merged = [...this.addedRows.filter((row) => !serverIds.has(row.id)), ...this.serverRows];
		const override = this.focusOverride;
		const parked = this.inactiveOverride;
		return merged.map((row) => {
			let next = row;
			if (override && row.id === override.id)
				next = { ...next, focusStartedAt: override.startedAt };
			if (row.id in parked) next = { ...next, inactive: parked[row.id] };
			if (row.id in this.completedOverride) {
				// The optimistic toggle shows on the row itself, not only in the split.
				const completing = this.completedOverride[row.id];
				next = {
					...next,
					completedAt: completing ? (row.completedAt ?? this.clock().toISOString()) : null
				};
			}
			const live = this.sessionOverride[row.id];
			if (live)
				next = { ...next, phoneFocusStartedAt: live.startedAt, phoneFocusSessionId: live.id };
			return next;
		});
	});

	private completedOf(row: TaskPageRow): boolean {
		return row.id in this.completedOverride ? this.completedOverride[row.id] : !!row.completedAt;
	}

	openTasks = $derived(this.allRows.filter((row) => !this.completedOf(row)));
	completedTasks = $derived(this.allRows.filter((row) => this.completedOf(row)));

	/** Chip + tag + search, applied to each half. */
	filteredOpen = $derived(this.openTasks.filter((row) => this.passesFilters(row)));
	filteredDone = $derived(this.completedTasks.filter((row) => this.passesFilters(row)));

	/** What the chips/search/tag filter and the owner axis left, in list order. */
	visibleOpen = $derived(this.filteredOpen.filter((row) => this.inView(row)));
	visibleDone = $derived(this.filteredDone.filter((row) => this.inView(row)));
	matched = $derived([...this.visibleOpen, ...this.visibleDone]);
	/** The time axis in one pass: the active chip's rows and every chip's count agree. */
	private timeView = $derived.by(() =>
		taskTimeFilterView({
			rows: this.matched,
			recurringCompletions: this.recentCompletions,
			filter: this.timeFilter,
			now: this.clock()
		})
	);
	counts = $derived(this.timeView.counts);
	rows = $derived(
		[...this.timeView.rows].sort((a, b) => sortTaskRows(a, b, this.sortBy, this.clock()))
	);
	split = $derived(splitTasksByRecurrence(this.rows));
	/** Prototype A: the Top 3 strip and the Today / Upcoming / Later columns. */
	topThree = $derived.by(() => taskTopThree(this.rows, this.clock()));
	columns = $derived.by(() => taskDueColumns(this.rows, this.clock()));
	inactiveRows = $derived(taskInactiveRows(this.rows));
	completedThisWeek = $derived(this.timeView.doneThisWeek);
	/** The Assignments card: self-assignments dropped, "waiting" = pending only. */
	assignments = $derived(taskAssignmentsCard(this.pendingAssignments, this.requestedByMe));

	tagFilterActive = $derived(this.tagFilter.trim().length > 0);
	queryActive = $derived(this.searchQuery.trim().length > 0);
	chipActive = $derived(this.chip !== 'all');
	viewActive = $derived(this.view !== 'any' || this.member !== null);
	categoryActive = $derived(this.categoryFilter !== 'all');
	dueActive = $derived(this.dueFilter !== 'any');
	timeActive = $derived(this.timeFilter !== 'all');
	anyFilterActive = $derived(
		this.tagFilterActive ||
			this.queryActive ||
			this.chipActive ||
			this.viewActive ||
			this.timeActive ||
			this.categoryActive ||
			this.dueActive
	);

	/** The Filters panel's axes off their default: the summary chips and the badge count. */
	filterSummary = $derived(
		taskFilterSummary({
			categoryFilter: this.categoryFilter,
			dueFilter: this.dueFilter,
			chip: this.chip,
			searchQuery: this.searchQuery,
			tagFilter: this.tagFilter
		})
	);

	// --- Filters --------------------------------------------------------------

	/**
	 * Tasks folded into a collapsed list's single row (029): the list panel shows
	 * them, the main list does not. An expanded list leaves its Tasks in the list.
	 */
	hiddenTaskIds = $state<ReadonlySet<string>>(new Set());

	/** 037: "done/total" shown on a task list's own row, by that row's Task id. */
	listBadges = $state<Readonly<Record<string, string>>>({});

	private passesFilters(row: TaskPageRow): boolean {
		return (
			!this.hiddenTaskIds.has(row.id) &&
			matchesTaskChip(row, this.chip) &&
			matchesTaskTagFilter(row.tags, this.tagFilter) &&
			matchesTaskSearch(row, this.searchQuery, this.memberName) &&
			matchesTaskCategory(row, this.categoryFilter) &&
			matchesTaskDue(row, this.dueFilter, this.clock())
		);
	}

	private inView(row: TaskPageRow): boolean {
		return (
			taskInOwnerView(row, this.view, this.currentUserId) && matchesTaskMember(row, this.member)
		);
	}

	setChip(chip: TaskChip): void {
		this.chip = chip;
	}

	setView(view: TaskOwnerView): void {
		this.view = view;
		this.member = null;
	}

	/** A person chip: one family member's assignments (the owner view steps aside). */
	setMember(member: string | null): void {
		this.member = member;
		this.view = 'any';
	}

	setCategoryFilter(category: string): void {
		this.categoryFilter = category;
	}

	setDueFilter(filter: TaskDueFilter): void {
		this.dueFilter = filter;
	}

	/** The empty state's "Reset filters": every axis back to everything. */
	resetFilters(): void {
		this.chip = 'all';
		this.view = 'any';
		this.member = null;
		this.timeFilter = 'all';
		this.searchQuery = '';
		this.categoryFilter = 'all';
		this.dueFilter = 'any';
		this.setTagFilter('');
	}

	/** A summary chip's ×: that one panel axis back to its default. */
	clearFilter(key: TaskFilterKey): void {
		if (key === 'search') this.setSearchQuery('');
		else if (key === 'tag') this.setTagFilter('');
		else if (key === 'category') this.categoryFilter = 'all';
		else if (key === 'due') this.dueFilter = 'any';
		else this.chip = 'all';
	}

	setTimeFilter(filter: TaskTimeFilter): void {
		this.timeFilter = filter;
	}

	setSearchQuery(query: string): void {
		this.searchQuery = query;
	}

	setSortBy(key: TaskSortKey): void {
		this.sortBy = key;
		this.sortPref.write(key);
	}

	setTagFilter(filter: string): void {
		this.tagFilter = filter;
		this.tagPref.write(filter);
	}

	/** The label the jump bar and the active-filter line print. */
	timeFilterLabel = (filter: TaskTimeFilter): string =>
		TASK_TIME_FILTERS.find((entry) => entry.value === filter)?.label ?? '';

	dismissError(): void {
		this.error = '';
	}

	/** The quick-add's optimistic insert; the next re-read reconciles it. */
	addTask(row: TaskPageRow): void {
		this.addedRows = [normalizeDueShapes(row), ...this.addedRows];
	}

	/** The manager overlays the load's list; a new server list replaces it. */
	syncCategories(categories: readonly TaskCategoryItem[]): void {
		const same =
			categories.length === this.categories.length &&
			categories.every(
				(category, i) =>
					category.id === this.categories[i]?.id && category.name === this.categories[i]?.name
			);
		if (!same) this.categories = [...categories];
	}

	/**
	 * A re-read (`invalidateAll`) hands the Screen new load data; the state
	 * adopts the queues and warnings it did not receive through a method.
	 * The main list arrives through `refresh`'s own load, so only these move.
	 */
	syncSections(
		sections: TaskSections,
		loadWarnings: readonly string[],
		recentCompletions: readonly TaskRecentCompletion[] = []
	): void {
		this.serverRows = [...sections.myTasks].map(normalizeDueShapes);
		// The re-read carries the session overlay itself (#347).
		this.sessionOverride = {};
		this.recentCompletions = [...recentCompletions];
		this.pendingAssignments = [...sections.pendingAssignments];
		this.requestedByMe = [...sections.requestedByMe];
		this.warnings = [...new Set([...sections.warnings, ...loadWarnings])];
	}

	// --- Completion -----------------------------------------------------------

	private clearOverride(taskId: string): void {
		const next = { ...this.completedOverride };
		delete next[taskId];
		this.completedOverride = next;
	}

	private celebrate(taskId: string): void {
		this.celebrateCancel?.();
		this.celebratingId = taskId;
		if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate?.(15);
		this.celebrateCancel = this.schedule(() => {
			this.celebratingId = null;
		}, 900);
	}

	private taskById(taskId: string): TaskPageRow | undefined {
		return this.allRows.find((row) => row.id === taskId);
	}

	/** Toggle one Task: optimistic flip, the feedback toast on confirm, then the re-read. */
	async toggle(taskId: string): Promise<void> {
		if (this.busyId) return;
		const task = this.taskById(taskId);
		if (!task) return;
		const completing = !this.completedOf(task);
		const previousDueDate = task.dueDate;
		this.busyId = taskId;
		this.error = '';
		this.completedOverride = { ...this.completedOverride, [taskId]: completing };
		const result = await this.api.update(taskId, { toggleComplete: true });
		this.busyId = null;
		if (!result.ok) {
			if (result.status === 0) {
				// Network error: replay when back online, keep the optimistic row.
				await queueMutation(`/api/tasks/${taskId}`, 'PUT', { toggleComplete: true });
				return;
			}
			this.error = result.error;
			this.clearOverride(taskId);
			return;
		}
		// Feedback the moment the server confirms — the re-read below can be slow.
		this.confirmToggle(task, taskId, completing, result.data.task, previousDueDate);
		await this.refresh();
		this.clearOverride(taskId);
	}

	/** The toggle's toast (and celebration): done, recurring done + Undo, or not done. */
	private confirmToggle(
		task: TaskPageRow,
		taskId: string,
		completing: boolean,
		updated: Parameters<typeof taskRecurringCompleteText>[0],
		previousDueDate: string | null
	): void {
		if (!completing) {
			this.toasts.success(`"${task.title}" marked not done.`);
			return;
		}
		this.celebrate(taskId);
		if (updated.recurrenceFrequency) {
			const action: ToastAction = {
				label: 'Undo',
				run: () => {
					void this.undo(taskId, previousDueDate);
				}
			};
			this.toasts.success(taskRecurringCompleteText(updated, this.clock()), action);
			return;
		}
		this.toasts.success(`"${task.title}" marked done.`, {
			label: 'Undo',
			run: () => {
				void this.toggle(taskId);
			}
		});
	}

	/** Undo a recurring completion: restore the cursor, count and history row. */
	private async undo(taskId: string, previousDueDate: string | null): Promise<void> {
		const result = await this.api.update(taskId, {
			undoComplete: true,
			previousDueDate: previousDueDate ?? null
		});
		if (!result.ok) {
			this.toasts.error(result.status === 0 ? UNDO_OFFLINE : UNDO_CHANGED);
			return;
		}
		await this.refresh();
		this.toasts.success('↩️ Undone — back to the previous occurrence.');
	}

	/** Skip a recurring occurrence: cursor only, explicitly not counted. */
	async skip(taskId: string): Promise<void> {
		if (this.busyId) return;
		this.busyId = taskId;
		this.error = '';
		const result = await this.api.update(taskId, { advanceToNext: true });
		this.busyId = null;
		if (!result.ok) {
			this.error = result.error;
			return;
		}
		await this.refresh();
		this.toasts.info(taskRecurringSkipText(result.data.task, this.clock()));
	}

	// --- Multi-select (#346) ----------------------------------------------------

	enterSelect(): void {
		this.selecting = true;
	}

	exitSelect(): void {
		this.selecting = false;
		this.selectedIds = [];
	}

	toggleSelected(taskId: string): void {
		this.selecting = true;
		this.selectedIds = this.selectedIds.includes(taskId)
			? this.selectedIds.filter((id) => id !== taskId)
			: [...this.selectedIds, taskId];
	}

	/** Every row the list shows right now (filters applied). */
	selectAllShown(): void {
		this.selecting = true;
		this.selectedIds = this.rows.map((row) => row.id);
	}

	private titleOf(taskId: string): string {
		return this.taskById(taskId)?.title ?? 'Task';
	}

	/** One request per id; the failures stay selected and are named in the toast. */
	private async fanOut(
		ids: readonly string[],
		label: string,
		run: (taskId: string) => Promise<{ ok: boolean }>
	): Promise<void> {
		if (this.bulkBusy || ids.length === 0) return;
		this.bulkBusy = true;
		this.error = '';
		const failed: string[] = [];
		for (const id of ids) {
			const result = await run(id);
			if (!result.ok) failed.push(id);
		}
		this.bulkBusy = false;
		const n = ids.length;
		if (failed.length) {
			this.toasts.error(
				`${label} — ${n - failed.length} of ${n} done; failed: ${failed.map((id) => this.titleOf(id)).join(', ')}.`
			);
			this.selectedIds = failed;
		} else {
			this.toasts.success(`${label} — ${n} ${n === 1 ? 'task' : 'tasks'}.`);
			this.exitSelect();
		}
		await this.refresh();
	}

	/** Due, assignee, priority, category or inactive for every selected task. */
	async bulkPatch(patch: TaskUpdatePayload, label: string): Promise<void> {
		await this.fanOut([...this.selectedIds], label, (id) => this.api.update(id, patch));
	}

	/** Complete the open selected tasks (done ones are left as they are), optimistically. */
	async bulkComplete(): Promise<void> {
		const open = this.selectedIds.filter((id) => {
			const row = this.taskById(id);
			return row && !this.completedOf(row);
		});
		const flipped = { ...this.completedOverride };
		for (const id of open) flipped[id] = true;
		this.completedOverride = flipped;
		await this.fanOut(open, 'Marked done', async (id) => {
			const result = await this.api.update(id, { toggleComplete: true });
			if (!result.ok) this.clearOverride(id);
			return result;
		});
		for (const id of open) this.clearOverride(id);
	}

	async bulkDelete(): Promise<void> {
		const ids = [...this.selectedIds];
		if (this.bulkBusy || ids.length === 0) return;
		this.bulkBusy = true;
		this.error = '';
		const failed: string[] = [];
		for (const id of ids) if (!(await this.api.remove(id)).ok) failed.push(id);
		this.bulkBusy = false;
		if (failed.length) {
			this.toasts.error(
				`Deleted ${ids.length - failed.length} of ${ids.length}; failed: ${failed.map((id) => this.titleOf(id)).join(', ')}.`
			);
			this.selectedIds = failed;
		} else {
			this.toasts.success(`Deleted ${ids.length} ${ids.length === 1 ? 'task' : 'tasks'}.`);
			this.exitSelect();
		}
		await this.refresh();
	}

	// --- Inactive (#345) -------------------------------------------------------

	/** Park (or reactivate) one Task: optimistic flip, PUT, toast with Undo, re-read. */
	async setInactive(taskId: string, inactive: boolean): Promise<void> {
		const task = this.taskById(taskId);
		if (!task) return;
		this.error = '';
		this.inactiveOverride = { ...this.inactiveOverride, [taskId]: inactive };
		const result = await this.api.update(taskId, { inactive });
		const drop = () => {
			const next = { ...this.inactiveOverride };
			delete next[taskId];
			this.inactiveOverride = next;
		};
		if (!result.ok) {
			drop();
			this.error = result.error;
			return;
		}
		const undo: ToastAction = {
			label: 'Undo',
			run: () => {
				void this.setInactive(taskId, !inactive);
			}
		};
		this.toasts.success(
			inactive
				? `"${task.title}" set inactive — it stays below your active tasks.`
				: `"${task.title}" is active again.`,
			undo
		);
		await this.refresh();
		drop();
	}

	// --- TaskFocus ------------------------------------------------------------

	private focusStartedAtOf(row: TaskPageRow): string | null {
		if (this.focusOverride && this.focusOverride.id === row.id) return this.focusOverride.startedAt;
		const value = row.focusStartedAt;
		if (!value) return null;
		const at = value instanceof Date ? value.getTime() : new Date(value).getTime();
		return Number.isNaN(at) ? null : new Date(at).toISOString();
	}

	private failFocus(result: { status: number; error: string }): void {
		this.error =
			result.status === 404 || result.status === 405
				? "This server can't start focus yet."
				: result.error;
	}

	private setSession(taskId: string, startedAt: string | null, id: string | null): void {
		this.sessionOverride = { ...this.sessionOverride, [taskId]: { startedAt, id } };
	}

	/** Stop one running web/phone session; false when the server refused. */
	private async stopSession(row: TaskPageRow): Promise<boolean> {
		const id = row.phoneFocusSessionId;
		if (!id) return true;
		const result = await this.api.endFocusSession(id, this.clock().toISOString());
		if (!result.ok) {
			this.failFocus(result);
			return false;
		}
		this.setSession(row.id, null, null);
		return true;
	}

	/**
	 * #347: the row's focus control times focus HERE — an open focus session on
	 * the server (the phone's #293 channel), so it works with no desktop running
	 * and survives a reload. A desktop-run focus still stops through the desktop.
	 * One session at a time: starting another first stops the running one.
	 */
	async toggleFocus(task: TaskPageRow): Promise<void> {
		if (this.focusBusyId) return;
		const row = this.taskById(task.id) ?? task;
		if (!row.phoneFocusStartedAt && this.focusStartedAtOf(row) !== null) {
			await this.desktopCommand(row, true);
			return;
		}
		this.focusBusyId = row.id;
		this.error = '';
		try {
			if (row.phoneFocusStartedAt) {
				if (!(await this.stopSession(row))) return;
				this.toasts.success(`Stopped focus on "${row.title}".`);
				await this.refresh();
				return;
			}
			const running = this.allRows.find(
				(other) => other.id !== row.id && other.phoneFocusStartedAt
			);
			if (running && !(await this.stopSession(running))) return;
			const startedAt = this.clock().toISOString();
			const result = await this.api.startFocusSession(row.id, startedAt);
			if (!result.ok) {
				this.failFocus(result);
				return;
			}
			this.setSession(row.id, result.data.session.startedAt ?? startedAt, result.data.session.id);
			this.toasts.success(`Focusing on "${row.title}" — tap stop when you are done.`);
			await this.refresh();
		} finally {
			this.focusBusyId = null;
		}
	}

	/** The TaskFocus desktop channel (#079): ask the desktop to start this Task. */
	async focusOnDesktop(task: TaskPageRow): Promise<void> {
		await this.desktopCommand(task, false);
	}

	/**
	 * Minutes are never written here — the desktop clock owns them and the
	 * re-read after the settle brings them back.
	 */
	private async desktopCommand(task: TaskPageRow, stop: boolean): Promise<void> {
		if (this.focusBusyId) return;
		this.focusBusyId = task.id;
		this.error = '';
		const result = await this.api.focusCommand(stop ? 'stop' : 'start', stop ? undefined : task.id);
		this.focusBusyId = null;
		if (!result.ok) {
			this.failFocus(result);
			return;
		}
		this.toasts.success(
			stop ? 'Asked TaskFocus to stop focus.' : 'Asked TaskFocus to start focus.'
		);
		this.focusOverride = {
			id: task.id,
			startedAt: stop ? null : this.clock().toISOString()
		};
		this.settleCancel?.();
		this.settleCancel = this.schedule(() => {
			void this.refresh().then(() => {
				if (this.focusOverride?.id === task.id) this.focusOverride = null;
			});
		}, FOCUS_SETTLE_MS);
	}

	// --- Assignments ----------------------------------------------------------

	/** Accept or decline a handoff; the server answers the new status. */
	async respond(task: Pick<TaskPageRow, 'id' | 'title'>, accept: boolean): Promise<void> {
		if (this.busyId) return;
		this.busyId = task.id;
		this.error = '';
		const result = await this.api.update(task.id, {
			assignmentStatus: accept ? 'accepted' : 'declined'
		});
		this.busyId = null;
		if (!result.ok) {
			this.error = result.error;
			return;
		}
		this.toasts.success(
			accept
				? `Accepted "${task.title}" — it's on your list.`
				: `Declined "${task.title}" — sent back to the requester.`
		);
		await this.refresh();
	}

	// --- Delete and clear -----------------------------------------------------

	async remove(taskId: string): Promise<void> {
		if (this.busyId) return;
		const gone = this.taskById(taskId);
		this.busyId = taskId;
		this.error = '';
		const result = await this.api.remove(taskId);
		this.busyId = null;
		if (!result.ok) {
			this.error = result.error;
			return;
		}
		this.toasts.success(`Deleted "${gone?.title ?? 'Task'}".`);
		await this.refresh();
	}

	/** One DELETE, even on a double tap: the guard is the busy flag. */
	async clearCompleted(): Promise<void> {
		if (this.clearBusy) return;
		this.clearBusy = true;
		this.error = '';
		const result = await this.api.clearCompleted();
		this.clearBusy = false;
		if (!result.ok) {
			if (result.status === 0) {
				await queueMutation('/api/tasks/completed', 'DELETE', null);
				return;
			}
			this.error = result.error;
			return;
		}
		this.toasts.success('Completed tasks cleared — fresh start.');
		await this.refresh();
	}

	// --- Editor ---------------------------------------------------------------

	openEditor(task: TaskPageRow): void {
		if (this.busyId) return;
		this.editing = task;
	}

	closeEditor(): void {
		this.editing = null;
	}

	/** PUT the draft; the sheet closes only on success and the toast names it. */
	async saveEdit(draft: TaskEditDraft): Promise<void> {
		const editing = this.editing;
		if (!editing || !draft.title.trim() || this.editSaving) return;
		const title = draft.title.trim();
		this.editSaving = true;
		this.error = '';
		const result = await this.api.update(
			editing.id,
			buildTaskEditPayload(editing, draft, this.currentUserId)
		);
		this.editSaving = false;
		if (!result.ok) {
			const reason = result.status === 0 ? 'check your connection.' : result.error;
			if (result.status !== 0) this.error = result.error;
			this.toasts.error(`Couldn't save "${title}" — ${reason}`);
			return;
		}
		const saved = result.data.task.title || title;
		this.toasts.success(`Saved "${saved}".`);
		this.editing = null;
		await this.refresh();
	}

	// --- Category manager -----------------------------------------------------

	/** Optimistic rename: the list changes on click, rolls back on refusal. */
	async renameCategory(categoryId: string, name: string): Promise<void> {
		const before = this.categories;
		const category = before.find((entry) => entry.id === categoryId);
		if (!category || name === category.name) return;
		this.error = '';
		this.categories = before
			.map((entry) => (entry.id === categoryId ? { ...entry, name } : entry))
			.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
		const result = await this.api.renameCategory(categoryId, name);
		if (!result.ok) {
			this.categories = before;
			this.error = result.error;
			this.toasts.error(`Couldn't rename "${category.name}": ${result.error}`);
			return;
		}
		this.toasts.success(
			`Renamed "${category.name}" to "${result.data.category.name}" — your tasks moved with it.`
		);
		await this.refresh();
	}

	/** Optimistic delete; a 404 means it is already gone, which is the goal. */
	async removeCategory(categoryId: string): Promise<void> {
		const before = this.categories;
		const category = before.find((entry) => entry.id === categoryId);
		if (!category) return;
		this.error = '';
		this.categories = before.filter((entry) => entry.id !== categoryId);
		const result = await this.api.removeCategory(categoryId);
		if (!result.ok && result.status !== 404) {
			this.categories = before;
			this.error = result.error;
			this.toasts.error(`Couldn't delete "${category.name}": ${result.error}`);
			return;
		}
		this.toasts.success(`Deleted "${category.name}" — its tasks are now uncategorized.`);
		await this.refresh();
	}
}

/** The due columns arrive as strings on the wire but a Date after devalue. */
function normalizeDueShapes(row: TaskPageRow): TaskPageRow {
	const startedAt = row.focusStartedAt;
	if (!startedAt || typeof startedAt === 'string') return row;
	return { ...row, focusStartedAt: startedAt.toISOString() };
}
