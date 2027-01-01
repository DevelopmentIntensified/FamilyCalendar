/**
 * tasks lists repo: the per-user task lists (029) and their membership in
 * `tasks.list_id`. Every statement is caller-scoped: a list is the caller's,
 * and only Tasks the caller OWNS can join one.
 *
 * Doc: ./README.md#invariants
 */
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import type { Db } from '$lib/kernel/db/database.server';
import {
	taskListPriorDates,
	taskLists,
	tasks,
	type NewTaskBatchRow,
	type TaskBatchRow,
	type TaskRow
} from '$lib/kernel/db/tables.server';

export async function listListsForUser(db: Db, userId: string): Promise<TaskBatchRow[]> {
	return await db
		.select()
		.from(taskLists)
		.where(and(eq(taskLists.userId, userId), isNull(taskLists.archivedAt)))
		.orderBy(asc(taskLists.createdAt), asc(taskLists.id));
}

export async function findListById(
	db: Db,
	userId: string,
	id: string
): Promise<TaskBatchRow | null> {
	const [row] = await db
		.select()
		.from(taskLists)
		.where(and(eq(taskLists.userId, userId), eq(taskLists.id, id)));
	return row ?? null;
}

export async function insertList(
	db: Db,
	values: {
		readonly userId: string;
		readonly title: string;
		readonly dueDate: string | null;
		readonly displayMode: string;
		readonly now: Date;
	}
): Promise<TaskBatchRow> {
	const row: NewTaskBatchRow = {
		userId: values.userId,
		title: values.title,
		dueDate: values.dueDate,
		displayMode: values.displayMode,
		createdAt: values.now,
		updatedAt: values.now
	};
	const [created] = await db.insert(taskLists).values(row).returning();
	return created;
}

export async function updateList(
	db: Db,
	userId: string,
	id: string,
	patch: {
		readonly title?: string;
		readonly dueDate?: string | null;
		readonly displayMode?: string;
		readonly now: Date;
	}
): Promise<TaskBatchRow | null> {
	const { now, ...fields } = patch;
	const [row] = await db
		.update(taskLists)
		.set({ ...fields, updatedAt: now })
		.where(and(eq(taskLists.userId, userId), eq(taskLists.id, id)))
		.returning();
	return row ?? null;
}

/** Delete a list; its Tasks stay (the FK clears their `list_id`). */
export async function deleteListById(db: Db, userId: string, id: string): Promise<boolean> {
	const removed = await db
		.delete(taskLists)
		.where(and(eq(taskLists.userId, userId), eq(taskLists.id, id)))
		.returning({ id: taskLists.id });
	return removed.length > 0;
}

/** Every unarchived Task in the given lists (all owned by the caller's lists). */
export async function listTasksInLists(db: Db, listIds: readonly string[]): Promise<TaskRow[]> {
	if (listIds.length === 0) return [];
	return await db
		.select()
		.from(tasks)
		.where(and(inArray(tasks.listId, [...listIds]), isNull(tasks.archivedAt)))
		.orderBy(asc(tasks.createdAt), asc(tasks.id));
}

/**
 * Put the caller's OWN Tasks in a list (a Task is in one list: moving replaces).
 * Returns how many rows moved; ids the caller does not own are ignored.
 */
export async function setTasksList(
	db: Db,
	userId: string,
	listId: string | null,
	taskIds: readonly string[]
): Promise<number> {
	if (taskIds.length === 0) return 0;
	const moved = await db
		.update(tasks)
		.set({ listId })
		.where(and(eq(tasks.userId, userId), inArray(tasks.id, [...taskIds])))
		.returning({ id: tasks.id });
	return moved.length;
}

/** Remove Tasks from THIS list only (ids in another list are untouched). */
export async function clearTasksFromList(
	db: Db,
	userId: string,
	listId: string,
	taskIds: readonly string[]
): Promise<number> {
	if (taskIds.length === 0) return 0;
	const moved = await db
		.update(tasks)
		.set({ listId: null })
		.where(and(eq(tasks.userId, userId), eq(tasks.listId, listId), inArray(tasks.id, [...taskIds])))
		.returning({ id: tasks.id });
	return moved.length;
}

/**
 * Write one due date onto every live Task in a list. The first time a Task's date
 * is overwritten its own date is remembered (`task_list_prior_dates`), so leaving
 * the list can give it back. Later list-date changes keep the first memory.
 */
export async function setListTasksDue(
	db: Db,
	userId: string,
	listId: string,
	dueDate: string
): Promise<number> {
	return await db.transaction(async (tx) => {
		const members = await tx
			.select({ id: tasks.id, dueDate: tasks.dueDate })
			.from(tasks)
			.where(and(eq(tasks.userId, userId), eq(tasks.listId, listId), isNull(tasks.archivedAt)));
		if (members.length === 0) return 0;
		await tx
			.insert(taskListPriorDates)
			.values(members.map((task) => ({ taskId: task.id, priorDue: task.dueDate })))
			.onConflictDoNothing();
		await tx
			.update(tasks)
			.set({ dueDate })
			.where(
				inArray(
					tasks.id,
					members.map((task) => task.id)
				)
			);
		return members.length;
	});
}

/**
 * Give Tasks back the due date they had before a list's date was applied
 * (only the caller's, only those with a memory), and forget the memory.
 * Pass `taskIds` for specific Tasks or `listId` for every Task in that list.
 */
export async function restoreTasksDue(
	db: Db,
	userId: string,
	scope: { readonly taskIds?: readonly string[]; readonly listId?: string }
): Promise<number> {
	return await db.transaction(async (tx) => {
		const owned = and(
			eq(tasks.userId, userId),
			scope.listId ? eq(tasks.listId, scope.listId) : undefined,
			scope.taskIds ? inArray(tasks.id, [...scope.taskIds]) : undefined
		);
		const rows = await tx
			.select({ id: tasks.id, priorDue: taskListPriorDates.priorDue })
			.from(tasks)
			.innerJoin(taskListPriorDates, eq(taskListPriorDates.taskId, tasks.id))
			.where(owned);
		for (const row of rows) {
			await tx.update(tasks).set({ dueDate: row.priorDue }).where(eq(tasks.id, row.id));
		}
		if (rows.length) {
			await tx.delete(taskListPriorDates).where(
				inArray(
					taskListPriorDates.taskId,
					rows.map((row) => row.id)
				)
			);
		}
		return rows.length;
	});
}

/** Archive the listed Tasks (callers pass only completed, non-recurring ones); returns the ids archived. */
export async function archiveListTasks(
	db: Db,
	userId: string,
	listId: string,
	taskIds: readonly string[],
	nowIso: string
): Promise<string[]> {
	if (taskIds.length === 0) return [];
	const rows = await db
		.update(tasks)
		.set({ archivedAt: nowIso })
		.where(
			and(
				eq(tasks.userId, userId),
				eq(tasks.listId, listId),
				inArray(tasks.id, [...taskIds]),
				isNull(tasks.archivedAt)
			)
		)
		.returning({ id: tasks.id });
	return rows.map((row) => row.id);
}

/** Mark a list archived (it leaves the list read; its Tasks are archived separately). */
export async function archiveListRow(
	db: Db,
	userId: string,
	id: string,
	nowIso: string,
	now: Date
): Promise<TaskBatchRow | null> {
	const [row] = await db
		.update(taskLists)
		.set({ archivedAt: nowIso, updatedAt: now })
		.where(and(eq(taskLists.userId, userId), eq(taskLists.id, id)))
		.returning();
	return row ?? null;
}
