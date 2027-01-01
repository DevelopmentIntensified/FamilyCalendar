/**
 * tasks docLinks http: `/api/tasks/[id]/links` — the owner adds and lists,
 * a stranger is refused, only the adder or the owner removes.
 *
 * Doc: ./README.md#document-links
 */
import { describe, expect } from 'vitest';
import { actorFromUser } from '$lib/kernel/ctx/actor';
import { invoke } from '$lib/kernel/testing/invokeHandlers.server';
import { seedUser } from '$lib/kernel/testing/seedRows.server';
import { testCtx } from '$lib/kernel/testing/testCtx.server';
import { rollbackTest } from '$lib/kernel/testing/testDb.server';
import { seedTask } from './tasks.fixtures.server';
import { GET, POST } from '../../../routes/api/tasks/[id]/links/+server';
import { DELETE } from '../../../routes/api/tasks/[id]/links/[linkId]/+server';

describe('/api/tasks/[id]/links', () => {
	rollbackTest('needs sign-in; owner adds, lists, removes; a stranger is refused', async (db) => {
		const ctx = testCtx({ db });
		const owner = await seedUser(db);
		const task = await seedTask(db, { title: 'Sign lease', userId: owner.id });
		const actor = actorFromUser(owner, 'session');
		const stranger = actorFromUser(await seedUser(db), 'session');
		const params = { id: task.id };

		expect((await invoke(GET, { ctx, actor: null, params })).status).toBe(401);
		const add = await invoke(POST, {
			ctx,
			actor,
			method: 'POST',
			params,
			body: { url: 'https://files.example.com/lease.pdf', title: '' }
		});
		expect(add.status).toBe(200);
		// SAFETY: a 200 add answers the link wire.
		const linkId = (add.body as { id: string }).id;
		expect((await invoke(GET, { ctx, actor, params })).body).toMatchObject({
			links: [{ id: linkId, title: 'lease.pdf' }]
		});

		expect((await invoke(GET, { ctx, actor: stranger, params })).status).toBe(403);
		expect(
			(
				await invoke(POST, {
					ctx,
					actor: stranger,
					method: 'POST',
					params,
					body: { url: 'https://a.example.com/x', title: '' }
				})
			).status
		).toBe(403);
		expect(
			(await invoke(DELETE, { ctx, actor, method: 'DELETE', params: { ...params, linkId } })).body
		).toEqual({ removed: true });
		expect((await invoke(GET, { ctx, actor, params: { id: 'nope' } })).status).toBe(404);
	});
});
