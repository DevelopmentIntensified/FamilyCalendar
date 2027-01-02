/**
 * tasks lists state (029): the Lists panel on `/calendar/tasks` — load, create,
 * check/uncheck the whole list, show single or expanded, add/remove Tasks, set a
 * date, archive and delete. Every write is optimistic where it can be (the
 * display mode, a removal), toasts name what happened, and a failure rolls back
 * with the server's words. After a write that changes Task rows (done, archive,
 * date, membership) it asks the page to re-read so the rows follow.
 *
 * Behaviour lives here; `TaskListsPanel.svelte` is layout.
 *
 * Doc: ./README.md#invariants
 */
import type { Toasts } from '$lib/kernel/client/toasts.svelte';
import type { TasksApi } from './tasks.api';
import type { TaskBatchWire } from './tasks.contract';

export type TaskListsStateOptions = {
	readonly api: TasksApi;
	readonly toasts: Toasts;
	/** Re-read the page's Task rows after a write that changed them. */
	readonly refresh: () => Promise<void>;
};

export class TaskListsState {
	lists = $state<TaskBatchWire[]>([]);
	/** `loading` until the first read settles; `error` keeps the panel usable offline. */
	loading = $state(true);
	error = $state('');
	busyId = $state<string | null>(null);
	creating = $state(false);

	private readonly api: TasksApi;
	private readonly toasts: Toasts;
	private readonly refresh: () => Promise<void>;

	constructor(options: TaskListsStateOptions) {
		this.api = options.api;
		this.toasts = options.toasts;
		this.refresh = options.refresh;
	}

	/** Ids of every Task that is in some list (so pickers offer only loose ones). */
	get memberIds(): Set<string> {
		return new Set(this.lists.flatMap((list) => list.taskIds));
	}

	/** "done/total" for each list's own Task row, by that row's Task id. */
	get badges(): Record<string, string> {
		const out: Record<string, string> = {};
		for (const list of this.lists) if (list.taskId) out[list.taskId] = `${list.done}/${list.total}`;
		return out;
	}

	/** Tasks of lists shown as ONE row: they leave the main task list. */
	get collapsedIds(): Set<string> {
		return new Set(
			this.lists.filter((list) => list.displayMode !== 'expanded').flatMap((list) => list.taskIds)
		);
	}

	async load(): Promise<void> {
		this.loading = true;
		let result;
		try {
			result = await this.api.listLists();
		} catch {
			this.loading = false;
			return;
		}
		this.loading = false;
		if (!result.ok) {
			this.error = result.error;
			return;
		}
		this.error = '';
		this.lists = result.data.lists;
	}

	dismissError(): void {
		this.error = '';
	}

	private replace(list: TaskBatchWire): void {
		this.lists = this.lists.map((row) => (row.id === list.id ? list : row));
	}

	private fail(message: string): void {
		this.error = message;
		this.toasts.error(message);
	}

	async create(input: {
		title: string;
		dueDate: string | null;
		taskIds: string[];
	}): Promise<boolean> {
		const title = input.title.trim();
		if (!title) {
			this.error = 'Give the list a name.';
			return false;
		}
		this.creating = true;
		const result = await this.api.createList({
			title,
			dueDate: input.dueDate,
			taskIds: input.taskIds
		});
		this.creating = false;
		if (!result.ok) {
			this.fail(result.error);
			return false;
		}
		this.error = '';
		this.lists = [...this.lists, result.data.list];
		this.toasts.success(`List "${result.data.list.title}" created.`);
		if (input.taskIds.length > 0 || input.dueDate) await this.refresh();
		return true;
	}

	/** Display mode is purely visual, so it flips at once and rolls back on a failed save. */
	async setMode(list: TaskBatchWire, displayMode: 'single' | 'expanded'): Promise<void> {
		if (list.displayMode === displayMode) return;
		const before = list;
		this.replace({ ...list, displayMode });
		const result = await this.api.updateList(list.id, { displayMode });
		if (!result.ok) {
			this.replace(before);
			this.fail(result.error);
		}
	}

	/** Check (or uncheck) every Task in the list; the toast offers Undo. */
	async setDone(list: TaskBatchWire, done: boolean): Promise<void> {
		this.busyId = list.id;
		const result = await this.api.setListDone(list.id, done);
		this.busyId = null;
		if (!result.ok) {
			this.fail(result.error);
			return;
		}
		this.error = '';
		this.replace(result.data.list);
		const n = list.total;
		const noun = n === 1 ? 'task' : 'tasks';
		this.toasts.success(
			done
				? `"${list.title}" done — ${n} ${noun} checked off.`
				: `"${list.title}" reopened — ${n} ${noun}.`,
			{ label: 'Undo', run: () => void this.setDone(result.data.list, !done) }
		);
		await this.refresh();
	}

	async rename(list: TaskBatchWire, title: string): Promise<boolean> {
		const next = title.trim();
		if (!next) {
			this.error = 'Give the list a name.';
			return false;
		}
		if (next === list.title) return true;
		const result = await this.api.updateList(list.id, { title: next });
		if (!result.ok) {
			this.fail(result.error);
			return false;
		}
		this.replace(result.data.list);
		return true;
	}

	/** A date is written over the Tasks' own (restored when they leave); `null` clears it. */
	async setDue(list: TaskBatchWire, dueDate: string | null): Promise<void> {
		this.busyId = list.id;
		const result = await this.api.updateList(list.id, { dueDate });
		this.busyId = null;
		if (!result.ok) {
			this.fail(result.error);
			return;
		}
		this.replace(result.data.list);
		this.toasts.success(
			dueDate
				? `"${list.title}" due date set — ${list.total} ${list.total === 1 ? 'task' : 'tasks'} follow it.`
				: `"${list.title}" date cleared — tasks keep their own dates.`
		);
		await this.refresh();
	}

	async addTasks(list: TaskBatchWire, taskIds: string[]): Promise<void> {
		if (taskIds.length === 0) return;
		this.busyId = list.id;
		const result = await this.api.updateList(list.id, { addTaskIds: taskIds });
		this.busyId = null;
		if (!result.ok) {
			this.fail(result.error);
			return;
		}
		this.replace(result.data.list);
		// A Task lives in one list: moving it here takes it out of any other.
		await this.load();
		this.toasts.success(
			`Added ${taskIds.length} ${taskIds.length === 1 ? 'task' : 'tasks'} to "${list.title}".`
		);
		await this.refresh();
	}

	/** Make a brand-new Task inside the list (it takes the list's date). */
	async createInList(list: TaskBatchWire, title: string): Promise<void> {
		const name = title.trim();
		if (!name) return;
		this.busyId = list.id;
		const result = await this.api.create({ title: name, listId: list.id });
		this.busyId = null;
		if (!result.ok) {
			this.fail(result.error);
			return;
		}
		await this.load();
		this.toasts.success(`Added "${name}" to "${list.title}".`);
		await this.refresh();
	}

	async removeTask(list: TaskBatchWire, taskId: string): Promise<void> {
		const before = list;
		this.replace({
			...list,
			taskIds: list.taskIds.filter((id) => id !== taskId),
			total: list.total - 1
		});
		const result = await this.api.updateList(list.id, { removeTaskIds: [taskId] });
		if (!result.ok) {
			this.replace(before);
			this.fail(result.error);
			return;
		}
		this.replace(result.data.list);
		await this.refresh();
	}

	/** Complete and archive the list and its Tasks (the panel confirms first). */
	async archive(list: TaskBatchWire): Promise<void> {
		this.busyId = list.id;
		const result = await this.api.archiveList(list.id);
		this.busyId = null;
		if (!result.ok) {
			this.fail(result.error);
			return;
		}
		this.lists = this.lists.filter((row) => row.id !== list.id);
		const n = result.data.archivedTaskIds.length;
		this.toasts.success(`"${list.title}" archived — ${n} ${n === 1 ? 'task' : 'tasks'}.`);
		await this.refresh();
	}

	/** Delete the list only; its Tasks return to the main list (the panel confirms first). */
	async remove(list: TaskBatchWire): Promise<void> {
		this.busyId = list.id;
		const result = await this.api.deleteList(list.id);
		this.busyId = null;
		if (!result.ok) {
			this.fail(result.error);
			return;
		}
		this.lists = this.lists.filter((row) => row.id !== list.id);
		this.toasts.success(`List "${list.title}" deleted — its tasks stay in the main list.`);
		await this.refresh();
	}
}
