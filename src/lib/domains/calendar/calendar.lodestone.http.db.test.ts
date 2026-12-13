/**
 * calendar lodestone http: the `/api/lodestone` routes — signed-in only, the
 * body parsed at the edge, the token never echoed, sync answering its report.
 *
 * Doc: ./README.md#lodestone-link
 */
import { describe, expect } from 'vitest';
import { actorFromUser } from '$lib/kernel/ctx/actor';
import { createMemoryHttp } from '$lib/kernel/http/outboundHttp';
import { invoke } from '$lib/kernel/testing/invokeHandlers.server';
import { seedUser } from '$lib/kernel/testing/seedRows.server';
import { testCtx } from '$lib/kernel/testing/testCtx.server';
import { rollbackTest } from '$lib/kernel/testing/testDb.server';
import { seedCalendarRow } from './calendar.fixtures.server';
import { DELETE, GET, PUT } from '../../../routes/api/lodestone/+server';
import { POST as SYNC } from '../../../routes/api/lodestone/sync/+server';

const BASE = 'https://crm.example.com';
const EMPTY = JSON.stringify({ events: [], count: 0, nextCursor: null });

describe('/api/lodestone', () => {
	rollbackTest('needs a signed-in person', async (db) => {
		const ctx = testCtx({ db });
		expect((await invoke(GET, { ctx, actor: null })).status).toBe(401);
		expect((await invoke(SYNC, { ctx, method: 'POST', actor: null })).status).toBe(401);
	});

	rollbackTest('links, reads back without the token, syncs and unlinks', async (db) => {
		const http = createMemoryHttp();
		const ctx = { ...testCtx({ db, now: '2026-12-13T21:00:00.000Z' }), http };
		const user = await seedUser(db);
		await seedCalendarRow('cal-lodestone-http', { ownerId: user.id }, db);
		const actor = actorFromUser(user, 'session');
		http.reply(`${BASE}/api/agent/events?limit=1`, { body: EMPTY });
		http.reply(`${BASE}/api/agent/events?limit=500`, { body: EMPTY });
		http.reply(`${BASE}/api/agent/contacts?limit=500&fields=id,name,aliases`, {
			body: JSON.stringify({ contacts: [], count: 0, nextCursor: null })
		});

		const put = await invoke(PUT, {
			ctx,
			actor,
			method: 'PUT',
			body: { baseUrl: BASE, token: 'lds_secret', calendarId: 'cal-lodestone-http' }
		});
		expect(put.status).toBe(200);
		expect(put.text).not.toContain('lds_secret');
		expect(put.body).toMatchObject({
			linked: true,
			baseUrl: BASE,
			calendarName: 'Personal Calendar'
		});

		const read = await invoke(GET, { ctx, actor });
		expect(read.body).toMatchObject({
			linked: true,
			calendars: [{ id: 'cal-lodestone-http', name: 'Personal Calendar' }]
		});

		const sync = await invoke(SYNC, { ctx, actor, method: 'POST' });
		expect(sync.status).toBe(200);
		expect(sync.body).toMatchObject({ added: 0, updated: 0, sent: 0, unmatched: [], errors: [] });

		expect((await invoke(DELETE, { ctx, actor, method: 'DELETE' })).body).toEqual({
			removed: true
		});
	});

	rollbackTest('a bad address is a 400 with the fix in words', async (db) => {
		const ctx = testCtx({ db });
		const user = await seedUser(db);
		await seedCalendarRow('cal-lodestone-http2', { ownerId: user.id }, db);
		const res = await invoke(PUT, {
			ctx,
			actor: actorFromUser(user, 'session'),
			method: 'PUT',
			body: { baseUrl: 'not a url', token: 'x', calendarId: 'cal-lodestone-http2' }
		});
		expect(res.status).toBe(400);
		expect(res.body).toMatchObject({ error: expect.stringContaining('Lodestone address') });
	});
});
