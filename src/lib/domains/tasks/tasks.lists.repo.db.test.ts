/**
 * tasks lists repo against real Postgres: the caller-scoped reads and writes,
 * membership by `tasks.list_id`, the SET NULL on delete and the archive filter.
 * Every test runs in `rollbackTest`.
 *
 * Doc: ./README.md#how-to-test
 */
import { describe, expect } from 'vitest';
import { seedUser } from '$lib/kernel/testing/seedRows.server';
import { rollbackTest } from '$lib/kernel/testing/testDb.server';
import {
	archiveListRow,
	clearTasksFromList,
	deleteListById,
	findListById,
	insertList,
	listListsForUser,
	listTasksInLists,
	setListTasksDue,
	setTasksList
} from './tasks.lists.repo.server';
import { seedTask } from './tasks.fixtures.server';

const NOW = new Date('2026-03-01T09:00:00.000Z');
const DUE = '2026-03-10T18:00:00.000Z';
const list = (userId: string, title = 'L') =>
	({ userId, title, dueDate: null, displayMode: 'single', now: NOW }) as const;

describe('task lists repo', () => {
	rollbackTest('reads only the caller`s live lists and finds by id per caller', async (db) => {
		const mia = await seedUser(db);
		const sam = await seedUser(db);
		const mine = await insertList(db, list(mia.id, 'Mine'));
		await insertList(db, list(sam.id, 'Theirs'));
		const gone = await insertList(db, list(mia.id, 'Gone'));
		await archiveListRow(db, mia.id, gone.id, NOW.toISOString(), NOW);

		expect((await listListsForUser(db, mia.id)).map((row) => row.title)).toEqual(['Mine']);
		expect(await findListById(db, sam.id, mine.id)).toBeNull();
		expect((await findListById(db, mia.id, mine.id))?.title).toBe('Mine');
	});

	rollbackTest(
		'membership is caller-owned, one list per task, and delete frees the tasks',
		async (db) => {
			const mia = await seedUser(db);
			const sam = await seedUser(db);
			const one = await insertList(db, list(mia.id, 'One'));
			const two = await insertList(db, list(mia.id, 'Two'));
			const a = await seedTask(db, { title: 'A', userId: mia.id });
			const theirs = await seedTask(db, { title: 'S', userId: sam.id });

			expect(await setTasksList(db, mia.id, one.id, [a.id, theirs.id])).toBe(1);
			expect(await setTasksList(db, mia.id, two.id, [a.id])).toBe(1);
			expect(await listTasksInLists(db, [one.id])).toHaveLength(0);
			expect((await listTasksInLists(db, [two.id])).map((t) => t.id)).toEqual([a.id]);

			expect(await setListTasksDue(db, mia.id, two.id, DUE)).toBe(1);
			expect(await clearTasksFromList(db, mia.id, one.id, [a.id])).toBe(0);
			expect(await clearTasksFromList(db, mia.id, two.id, [a.id])).toBe(1);

			await setTasksList(db, mia.id, two.id, [a.id]);
			expect(await deleteListById(db, mia.id, two.id)).toBe(true);
			expect(await listTasksInLists(db, [two.id])).toHaveLength(0);
			expect(await deleteListById(db, sam.id, one.id)).toBe(false);
		}
	);
});
