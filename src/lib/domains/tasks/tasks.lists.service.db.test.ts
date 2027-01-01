/**
 * tasks lists services against real Postgres: create with starting Tasks and a
 * due date, the list date cascade onto its Tasks, membership (add, remove, one
 * list per Task, only the caller's own Tasks), check/uncheck the whole list,
 * archive (completes, archives, Recurring Tasks leave) and delete (frees the
 * Tasks). Every test runs in `rollbackTest`; the ctx pins the clock.
 *
 * Doc: ./README.md#how-to-test
 */
import { eq } from 'drizzle-orm';
import { describe, expect } from 'vitest';
import { actorFromUser } from '$lib/kernel/ctx/actor';
import { taskLists, tasks } from '$lib/kernel/db/tables.server';
import { seedUser } from '$lib/kernel/testing/seedRows.server';
import { testCtx } from '$lib/kernel/testing/testCtx.server';
import { rollbackTest } from '$lib/kernel/testing/testDb.server';
import {
	archiveTaskList,
	createTaskList,
	listTaskLists,
	removeTaskList,
	setTaskListDone,
	updateTaskList
} from './tasks.lists.service.server';
import { seedTask } from './tasks.fixtures.server';

const NOW = '2026-03-01T09:00:00.000Z';
const DUE = '2026-03-10T18:00:00.000Z';

async function row(db: Parameters<typeof seedTask>[0], id: string) {
	const [task] = await db.select().from(tasks).where(eq(tasks.id, id));
	return task;
}

describe('createTaskList', () => {
	rollbackTest(
		'creates a list, moves the caller`s Tasks in and writes the list date onto them',
		async (db) => {
			const mia = await seedUser(db);
			const a = await seedTask(db, { title: 'Balloons', userId: mia.id });
			const b = await seedTask(db, { title: 'Cake', userId: mia.id });
			const ctx = testCtx({ db, now: NOW });

			const list = await createTaskList(ctx, actorFromUser(mia, 'session'), {
				title: 'Party prep',
				dueDate: DUE,
				displayMode: 'expanded',
				taskIds: [a.id, b.id]
			});

			expect(list).toMatchObject({
				title: 'Party prep',
				dueDate: DUE,
				displayMode: 'expanded',
				total: 2,
				done: 0
			});
			expect([...list.taskIds].sort()).toEqual([a.id, b.id].sort());
			expect((await row(db, a.id)).dueDate).not.toBeNull();
			expect(new Date((await row(db, b.id)).dueDate as string).toISOString()).toBe(DUE);
		}
	);

	rollbackTest('ignores Tasks the caller does not own', async (db) => {
		const mia = await seedUser(db);
		const sam = await seedUser(db);
		const theirs = await seedTask(db, { title: 'Sam`s', userId: sam.id });
		const ctx = testCtx({ db, now: NOW });

		const list = await createTaskList(ctx, actorFromUser(mia, 'session'), {
			title: 'Mine',
			taskIds: [theirs.id]
		});

		expect(list.total).toBe(0);
		expect((await row(db, theirs.id)).listId).toBeNull();
	});
});

describe('updateTaskList', () => {
	rollbackTest(
		'a new list date overwrites every Task`s date; clearing it gives their own back',
		async (db) => {
			const mia = await seedUser(db);
			const a = await seedTask(db, { title: 'A', userId: mia.id });
			const ctx = testCtx({ db, now: NOW });
			const actor = actorFromUser(mia, 'session');
			const list = await createTaskList(ctx, actor, { title: 'L', taskIds: [a.id] });

			await updateTaskList(ctx, actor, { listId: list.id, patch: { dueDate: DUE } });
			expect(new Date((await row(db, a.id)).dueDate as string).toISOString()).toBe(DUE);

			const cleared = await updateTaskList(ctx, actor, {
				listId: list.id,
				patch: { dueDate: null }
			});
			expect(cleared.dueDate).toBeNull();
			// Clearing the list date gives the Task its own date back (it had none).
			expect((await row(db, a.id)).dueDate).toBeNull();
		}
	);

	rollbackTest(
		'adds and removes Tasks, a Task moves between lists, and a foreign list is 404',
		async (db) => {
			const mia = await seedUser(db);
			const sam = await seedUser(db);
			const a = await seedTask(db, { title: 'A', userId: mia.id });
			const ctx = testCtx({ db, now: NOW });
			const actor = actorFromUser(mia, 'session');
			const one = await createTaskList(ctx, actor, { title: 'One', taskIds: [a.id] });
			const two = await createTaskList(ctx, actor, { title: 'Two' });

			await updateTaskList(ctx, actor, { listId: two.id, patch: { addTaskIds: [a.id] } });
			expect((await row(db, a.id)).listId).toBe(two.id);

			// Removing from the list it is NOT in changes nothing.
			await updateTaskList(ctx, actor, { listId: one.id, patch: { removeTaskIds: [a.id] } });
			expect((await row(db, a.id)).listId).toBe(two.id);
			await updateTaskList(ctx, actor, { listId: two.id, patch: { removeTaskIds: [a.id] } });
			expect((await row(db, a.id)).listId).toBeNull();

			await expect(
				updateTaskList(ctx, actorFromUser(sam, 'session'), {
					listId: one.id,
					patch: { title: 'x' }
				})
			).rejects.toThrow('List not found');
		}
	);
});

describe('setTaskListDone', () => {
	rollbackTest('checks every open Task, then unchecking reopens them', async (db) => {
		const mia = await seedUser(db);
		const a = await seedTask(db, { title: 'A', userId: mia.id });
		const b = await seedTask(db, { title: 'B', userId: mia.id, completedAt: NOW });
		const ctx = testCtx({ db, now: NOW });
		const actor = actorFromUser(mia, 'session');
		const list = await createTaskList(ctx, actor, { title: 'L', taskIds: [a.id, b.id] });

		await setTaskListDone(ctx, actor, { listId: list.id, done: true });
		expect((await row(db, a.id)).completedAt).not.toBeNull();
		expect((await row(db, b.id)).completedAt).not.toBeNull();
		expect((await listTaskLists(ctx, actor))[0]).toMatchObject({ total: 2, done: 2 });

		await setTaskListDone(ctx, actor, { listId: list.id, done: false });
		expect((await row(db, a.id)).completedAt).toBeNull();
		expect((await row(db, b.id)).completedAt).toBeNull();
	});
});

describe('archiveTaskList', () => {
	rollbackTest(
		'completes and archives the Tasks and the list; Recurring Tasks leave and stay live',
		async (db) => {
			const mia = await seedUser(db);
			const a = await seedTask(db, { title: 'A', userId: mia.id });
			const weekly = await seedTask(db, {
				title: 'Weekly',
				userId: mia.id,
				recurrenceFrequency: 'weekly',
				recurrenceInterval: 1,
				dueDate: DUE
			});
			const ctx = testCtx({ db, now: NOW });
			const actor = actorFromUser(mia, 'session');
			const list = await createTaskList(ctx, actor, { title: 'L', taskIds: [a.id, weekly.id] });

			const result = await archiveTaskList(ctx, actor, { listId: list.id });

			expect(result.archivedTaskIds).toEqual([a.id]);
			const archived = await row(db, a.id);
			expect(archived.completedAt).not.toBeNull();
			expect(archived.archivedAt).not.toBeNull();
			const live = await row(db, weekly.id);
			expect(live.archivedAt).toBeNull();
			expect(live.listId).toBeNull();
			expect(await listTaskLists(ctx, actor)).toEqual([]);
		}
	);
});

describe('removeTaskList', () => {
	rollbackTest('deletes the list and frees its Tasks', async (db) => {
		const mia = await seedUser(db);
		const a = await seedTask(db, { title: 'A', userId: mia.id });
		const ctx = testCtx({ db, now: NOW });
		const actor = actorFromUser(mia, 'session');
		const list = await createTaskList(ctx, actor, { title: 'L', taskIds: [a.id] });

		await removeTaskList(ctx, actor, { listId: list.id });

		expect(await db.select().from(taskLists)).toHaveLength(0);
		const freed = await row(db, a.id);
		expect(freed).toBeDefined();
		expect(freed.listId).toBeNull();
	});
});

describe('a Task keeps its own date while a list date is applied', () => {
	const OWN = '2026-03-05T12:00:00.000Z';

	rollbackTest('restores it when removed, when moved, and when the list is deleted', async (db) => {
		const mia = await seedUser(db);
		const a = await seedTask(db, { title: 'A', userId: mia.id, dueDate: OWN });
		const b = await seedTask(db, { title: 'B', userId: mia.id, dueDate: OWN });
		const c = await seedTask(db, { title: 'C', userId: mia.id, dueDate: OWN });
		const ctx = testCtx({ db, now: NOW });
		const actor = actorFromUser(mia, 'session');
		const due = (id: string) =>
			row(db, id).then((t) => new Date(t.dueDate as string).toISOString());

		const one = await createTaskList(ctx, actor, {
			title: 'One',
			dueDate: DUE,
			taskIds: [a.id, b.id, c.id]
		});
		expect(await due(a.id)).toBe(DUE);

		// Removed from the list: own date is back.
		await updateTaskList(ctx, actor, { listId: one.id, patch: { removeTaskIds: [a.id] } });
		expect(await due(a.id)).toBe(OWN);

		// A later list-date change keeps the FIRST remembered date.
		await updateTaskList(ctx, actor, {
			listId: one.id,
			patch: { dueDate: '2026-03-20T18:00:00.000Z' }
		});
		expect(await due(b.id)).toBe('2026-03-20T18:00:00.000Z');

		// Moved to a list with no date: own date is back, not the old list's.
		const two = await createTaskList(ctx, actor, { title: 'Two' });
		await updateTaskList(ctx, actor, { listId: two.id, patch: { addTaskIds: [b.id] } });
		expect(await due(b.id)).toBe(OWN);

		// Deleting the list gives the rest back.
		await removeTaskList(ctx, actor, { listId: one.id });
		expect(await due(c.id)).toBe(OWN);
	});

	rollbackTest(
		'a Task with no date gets none back; a Task added later takes the list date',
		async (db) => {
			const mia = await seedUser(db);
			const a = await seedTask(db, { title: 'A', userId: mia.id });
			const ctx = testCtx({ db, now: NOW });
			const actor = actorFromUser(mia, 'session');
			const list = await createTaskList(ctx, actor, { title: 'L', dueDate: DUE });

			await updateTaskList(ctx, actor, { listId: list.id, patch: { addTaskIds: [a.id] } });
			expect(new Date((await row(db, a.id)).dueDate as string).toISOString()).toBe(DUE);

			await updateTaskList(ctx, actor, { listId: list.id, patch: { removeTaskIds: [a.id] } });
			expect((await row(db, a.id)).dueDate).toBeNull();
		}
	);
});
