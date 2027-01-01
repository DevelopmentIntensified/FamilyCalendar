/**
 * Golden contract tests for `/api/links`: statuses and bodies of list, create
 * (201 then 200) and delete. Doc: ./README.md#how-to-test
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { events } from '$lib/kernel/db/tables.server';
import { invoke } from '$lib/kernel/testing/invokeHandlers.server';
import { seedUser } from '$lib/kernel/testing/seedRows.server';
import { goldenCtx } from '$lib/app/testing/goldenCtx.server';
import { testDb, truncateAll } from '$lib/kernel/testing/testDb.server';
import { seedTask } from '$lib/domains/tasks/tasks.fixtures.server';
import { GET, POST } from '../../../routes/api/links/+server';
import { DELETE } from '../../../routes/api/links/[id]/+server';

const ctx = () => goldenCtx({ db: testDb() });

describe('/api/links', () => {
	beforeEach(truncateAll);

	it('creates (201), repeats (200), lists and deletes', async () => {
		const db = testDb();
		const mia = await seedUser(db, { firstName: 'Mia' });
		const task = await seedTask(db, { title: 'Bring cake', userId: mia.id });
		const [event] = await db
			.insert(events)
			.values({ ownerId: mia.id, title: 'Party', start: '2026-03-01T09:00:00Z' })
			.returning();
		const user = { id: mia.id, email: mia.email, roles: [], firstName: 'Mia', lastName: '' };
		const body = { aKind: 'task', aId: task.id, bKind: 'event', bId: event.id } as const;

		const made = await invoke(POST, { ctx: ctx(), method: 'POST', body, user });
		expect(made.status).toBe(201);
		const again = await invoke(POST, { ctx: ctx(), method: 'POST', body, user });
		expect(again.status).toBe(200);

		const list = await invoke(GET, { ctx: ctx(), query: { kind: 'event', id: event.id }, user });
		expect(list.status).toBe(200);
		expect(JSON.stringify(list.body)).toContain('Bring cake');

		const linkId = (made.body as { link: { id: string } }).link.id;
		const gone = await invoke(DELETE, {
			ctx: ctx(),
			method: 'DELETE',
			params: { id: linkId },
			user
		});
		expect(gone.status).toBe(200);
		const after = await invoke(GET, { ctx: ctx(), query: { kind: 'event', id: event.id }, user });
		expect((after.body as { links: unknown[] }).links).toEqual([]);
	});

	it('answers 400 for a bad kind, 401 signed out, 400 for two Tasks', async () => {
		const db = testDb();
		const mia = await seedUser(db);
		const a = await seedTask(db, { title: 'A', userId: mia.id });
		const b = await seedTask(db, { title: 'B', userId: mia.id });
		const user = { id: mia.id, email: mia.email, roles: [], firstName: 'Mia', lastName: '' };
		expect((await invoke(GET, { ctx: ctx(), query: { kind: 'nope', id: 'x' }, user })).status).toBe(
			400
		);
		expect((await invoke(GET, { ctx: ctx(), query: { kind: 'task', id: a.id } })).status).toBe(401);
		const two = await invoke(POST, {
			ctx: ctx(),
			method: 'POST',
			body: { aKind: 'task', aId: a.id, bKind: 'task', bId: b.id },
			user
		});
		expect(two.status).toBe(400);
	});
});
