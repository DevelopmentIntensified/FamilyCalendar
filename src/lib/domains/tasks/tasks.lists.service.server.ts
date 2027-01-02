/**
 * tasks lists service: task lists (029) — a named batch of the caller's Tasks
 * with one due date, shown as one row or expanded.
 *
 * Rules:
 * - A Task is in at most one list; moving it replaces. Only the caller's OWN
 *   Tasks can join.
 * - Setting a list's due date WRITES it onto every Task in the list (the list
 *   date is the Tasks' date; clearing the list date leaves theirs alone).
 * - Checking the list completes every open Task in it through the one
 *   completion use-case (a Recurring Task advances once, as a single check-off
 *   does); unchecking reopens the completed ones.
 * - Archiving completes what is open, archives every completed non-recurring
 *   Task and the list row; Recurring Tasks leave the list and stay live.
 * - Deleting a list frees its Tasks (they return to the main list).
 * Not atomic across Tasks (each check-off is its own write, as in bulk edit).
 *
 * Doc: ./README.md#invariants
 */
import type { Actor } from '$lib/kernel/ctx/actor';
import type { Ctx } from '$lib/kernel/ctx/ctx.server';
import type { TaskBatchRow, TaskRow } from '$lib/kernel/db/tables.server';
import { notFound } from '$lib/kernel/errors/appError';
import { toggleTaskCompletion } from './tasks.completion.service.server';
import {
	TASK_LIST_NOT_FOUND,
	type TaskListCreateBody,
	type TaskListPatchBody,
	type TaskBatchWire
} from './tasks.contract';
import {
	archiveListRow,
	archiveListTasks,
	clearTasksFromList,
	deleteListById,
	findListById,
	insertList,
	listListsForUser,
	listTasksInLists,
	restoreTasksDue,
	setListTasksDue,
	setTasksList,
	updateList
} from './tasks.lists.repo.server';

function toWire(row: TaskBatchRow, members: readonly TaskRow[]): TaskBatchWire {
	return {
		id: row.id,
		title: row.title,
		dueDate: row.dueDate === null ? null : new Date(row.dueDate).toISOString(),
		displayMode: row.displayMode === 'expanded' ? 'expanded' : 'single',
		taskIds: members.map((task) => task.id),
		total: members.length,
		done: members.filter((task) => task.completedAt !== null).length,
		createdAt: row.createdAt.toISOString(),
		updatedAt: row.updatedAt.toISOString()
	};
}

async function wireOne(ctx: Ctx, row: TaskBatchRow): Promise<TaskBatchWire> {
	return toWire(row, await listTasksInLists(ctx.db, [row.id]));
}

export async function requireList(ctx: Ctx, actor: Actor, id: string): Promise<TaskBatchRow> {
	const row = await findListById(ctx.db, actor.id, id);
	if (!row) throw notFound(TASK_LIST_NOT_FOUND);
	return row;
}

/** The caller's lists, oldest first, each with its live Tasks' ids and a done/total count. */
export async function listTaskLists(ctx: Ctx, actor: Actor): Promise<TaskBatchWire[]> {
	const rows = await listListsForUser(ctx.db, actor.id);
	const members = await listTasksInLists(
		ctx.db,
		rows.map((row) => row.id)
	);
	return rows.map((row) =>
		toWire(
			row,
			members.filter((task) => task.listId === row.id)
		)
	);
}

export async function createTaskList(
	ctx: Ctx,
	actor: Actor,
	input: TaskListCreateBody
): Promise<TaskBatchWire> {
	const dueDate = input.dueDate ? new Date(input.dueDate).toISOString() : null;
	const row = await insertList(ctx.db, {
		userId: actor.id,
		title: input.title,
		dueDate,
		displayMode: input.displayMode ?? 'single',
		now: ctx.clock.now()
	});
	if (input.taskIds?.length) {
		// A Task leaving another list gets its own date back before this list's date lands.
		await restoreTasksDue(ctx.db, actor.id, { taskIds: input.taskIds });
		await setTasksList(ctx.db, actor.id, row.id, input.taskIds);
	}
	if (dueDate) await setListTasksDue(ctx.db, actor.id, row.id, dueDate);
	return await wireOne(ctx, row);
}

export async function updateTaskList(
	ctx: Ctx,
	actor: Actor,
	input: { readonly listId: string; readonly patch: Partial<TaskListPatchBody> }
): Promise<TaskBatchWire> {
	await requireList(ctx, actor, input.listId);
	const { title, dueDate, displayMode, addTaskIds, removeTaskIds } = input.patch;
	const due =
		dueDate === undefined ? undefined : dueDate === null ? null : new Date(dueDate).toISOString();
	const updated = await updateList(ctx.db, actor.id, input.listId, {
		...(title !== undefined ? { title } : {}),
		...(due !== undefined ? { dueDate: due } : {}),
		...(displayMode !== undefined ? { displayMode } : {}),
		now: ctx.clock.now()
	});
	if (!updated) throw notFound(TASK_LIST_NOT_FOUND);
	if (removeTaskIds?.length) {
		await restoreTasksDue(ctx.db, actor.id, { listId: input.listId, taskIds: removeTaskIds });
		await clearTasksFromList(ctx.db, actor.id, input.listId, removeTaskIds);
	}
	if (addTaskIds?.length) {
		await restoreTasksDue(ctx.db, actor.id, { taskIds: addTaskIds });
		await setTasksList(ctx.db, actor.id, input.listId, addTaskIds);
	}
	// The list date is the Tasks' date while they are in the list; clearing it gives theirs back.
	if (due === null) await restoreTasksDue(ctx.db, actor.id, { listId: input.listId });
	const effective = due === undefined ? updated.dueDate : due;
	if (typeof effective === 'string') {
		await setListTasksDue(ctx.db, actor.id, input.listId, new Date(effective).toISOString());
	}
	return await wireOne(ctx, updated);
}

/** Delete a list; its Tasks return to the main list. */
export async function removeTaskList(
	ctx: Ctx,
	actor: Actor,
	input: { readonly listId: string }
): Promise<void> {
	await requireList(ctx, actor, input.listId);
	await restoreTasksDue(ctx.db, actor.id, { listId: input.listId });
	await deleteListById(ctx.db, actor.id, input.listId);
}

/**
 * Check (`done: true`) or uncheck (`done: false`) the whole list. Check: every
 * open Task is checked off once. Uncheck: every completed Task reopens.
 */
export async function setTaskListDone(
	ctx: Ctx,
	actor: Actor,
	input: { readonly listId: string; readonly done: boolean }
): Promise<TaskBatchWire> {
	const list = await requireList(ctx, actor, input.listId);
	const members = await listTasksInLists(ctx.db, [list.id]);
	for (const task of members) {
		const isDone = task.completedAt !== null;
		if (input.done && !isDone) await toggleTaskCompletion(ctx, actor, { taskId: task.id });
		if (!input.done && isDone) await toggleTaskCompletion(ctx, actor, { taskId: task.id });
	}
	return await wireOne(ctx, list);
}

/**
 * Archive the list: complete what is open, archive every completed
 * non-recurring Task and the list row. Recurring Tasks leave the list and stay live.
 */
export async function archiveTaskList(
	ctx: Ctx,
	actor: Actor,
	input: { readonly listId: string }
): Promise<{ readonly archivedTaskIds: string[] }> {
	const list = await requireList(ctx, actor, input.listId);
	const members = await listTasksInLists(ctx.db, [list.id]);
	const plain = members.filter((task) => task.recurrenceFrequency === null);
	for (const task of plain) {
		if (task.completedAt === null) await toggleTaskCompletion(ctx, actor, { taskId: task.id });
	}
	const recurring = members.filter((task) => task.recurrenceFrequency !== null);
	if (recurring.length) {
		await restoreTasksDue(ctx.db, actor.id, {
			listId: list.id,
			taskIds: recurring.map((task) => task.id)
		});
		await clearTasksFromList(
			ctx.db,
			actor.id,
			list.id,
			recurring.map((task) => task.id)
		);
	}
	const now = ctx.clock.now();
	const archivedTaskIds = await archiveListTasks(
		ctx.db,
		actor.id,
		list.id,
		plain.map((task) => task.id),
		now.toISOString()
	);
	await archiveListRow(ctx.db, actor.id, list.id, now.toISOString(), now);
	return { archivedTaskIds };
}
