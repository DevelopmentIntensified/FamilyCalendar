/**
 * calendar nextcloud http: `/api/nextcloud` and `/api/nextcloud/browse` need a
 * signed-in person, never echo the app password, and answer worded refusals.
 *
 * Doc: ./README.md#nextcloud
 */
import { describe, expect } from 'vitest';
import { actorFromUser } from '$lib/kernel/ctx/actor';
import { createMemoryHttp } from '$lib/kernel/http/outboundHttp';
import { invoke } from '$lib/kernel/testing/invokeHandlers.server';
import { seedUser } from '$lib/kernel/testing/seedRows.server';
import { testCtx } from '$lib/kernel/testing/testCtx.server';
import { rollbackTest } from '$lib/kernel/testing/testDb.server';
import { DELETE, GET, PUT } from '../../../routes/api/nextcloud/+server';
import { GET as BROWSE } from '../../../routes/api/nextcloud/browse/+server';

const ROOT = 'https://cloud.example.com/remote.php/dav/files/sam';
const EMPTY =
	'<d:multistatus xmlns:d="DAV:"><d:response><d:href>/remote.php/dav/files/sam/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat></d:response></d:multistatus>';

describe('/api/nextcloud', () => {
	rollbackTest('needs a signed-in person', async (db) => {
		const ctx = testCtx({ db });
		expect((await invoke(GET, { ctx, actor: null })).status).toBe(401);
		expect((await invoke(BROWSE, { ctx, actor: null })).status).toBe(401);
	});

	rollbackTest('connects, reads back without the password, browses and disconnects', async (db) => {
		const http = createMemoryHttp();
		const ctx = { ...testCtx({ db }), http };
		const actor = actorFromUser(await seedUser(db), 'session');
		http.reply(ROOT, { status: 207, body: EMPTY });

		const put = await invoke(PUT, {
			ctx,
			actor,
			method: 'PUT',
			body: { baseUrl: 'https://cloud.example.com', username: 'sam', appPassword: 'secret-pw' }
		});
		expect(put.status).toBe(200);
		expect(put.text).not.toContain('secret-pw');
		expect((await invoke(GET, { ctx, actor })).body).toMatchObject({
			linked: true,
			username: 'sam'
		});
		const browse = await invoke(BROWSE, { ctx, actor });
		expect(browse.body).toEqual({ path: '', parent: null, entries: [] });
		expect((await invoke(DELETE, { ctx, actor, method: 'DELETE' })).body).toEqual({
			removed: true
		});
	});

	rollbackTest('a bad address is a 400 in words', async (db) => {
		const ctx = testCtx({ db });
		const actor = actorFromUser(await seedUser(db), 'session');
		const res = await invoke(PUT, {
			ctx,
			actor,
			method: 'PUT',
			body: { baseUrl: 'http://localhost', username: 'sam', appPassword: 'x' }
		});
		expect(res.status).toBe(400);
		expect(res.text).toContain('Nextcloud address');
	});
});
