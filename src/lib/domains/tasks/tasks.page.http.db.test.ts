/**
 * The `/calendar/tasks` page load (#347): the caller's own focus sessions are
 * painted on the list rows — the open session's start and id (so the web can
 * stop it) and the closed, unabsorbed minutes — like `GET /api/tasks` does for
 * the phone. Without this the web focus button had nothing to show or stop.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { invokeLoad } from '$lib/kernel/testing/invokeHandlers.server';
import { seedUser } from '$lib/kernel/testing/seedRows.server';
import { testDb, truncateAll } from '$lib/kernel/testing/testDb.server';
import { goldenCtx } from '$lib/app/testing/goldenCtx.server';
import { seedTask, seedTaskFocusSession } from './tasks.fixtures.server';
import { load as loadTasksPage } from '../../../routes/(calendar)/calendar/tasks/+page.server';

type LoadedRow = { id: string; phoneFocusStartedAt?: string | null; phoneFocusSessionId?: string | null; phoneFocusMinutes?: number };

describe('tasks page load — focus overlay (#347)', () => {
	beforeEach(truncateAll);

	it('paints the open session and the closed minutes on the caller’s rows', async () => {
		const db = testDb();
		const mia = await seedUser(db, { firstName: 'Mia' });
		const running = await seedTask(db, { title: 'Essay', userId: mia.id });
		const logged = await seedTask(db, { title: 'Read', userId: mia.id });
		const startedAt = new Date(Date.now() - 5 * 60_000);
		const open = await seedTaskFocusSession(db, { userId: mia.id, taskId: running.id, startedAt });
		await seedTaskFocusSession(db, {
			userId: mia.id,
			taskId: logged.id,
			startedAt: new Date(Date.now() - 60 * 60_000),
			endedAt: new Date(Date.now() - 30 * 60_000)
		});

		const page = (await invokeLoad(loadTasksPage, {
			ctx: goldenCtx({ db }),
			user: mia,
			path: '/calendar/tasks'
		})) as { taskLists: { myTasks: LoadedRow[] } };

		const byId = new Map(page.taskLists.myTasks.map((row) => [row.id, row]));
		expect(byId.get(running.id)).toMatchObject({
			phoneFocusStartedAt: startedAt.toISOString(),
			phoneFocusSessionId: open.id,
			phoneFocusMinutes: 0
		});
		expect(byId.get(logged.id)).toMatchObject({
			phoneFocusStartedAt: null,
			phoneFocusSessionId: null,
			phoneFocusMinutes: 30
		});
	});
});
