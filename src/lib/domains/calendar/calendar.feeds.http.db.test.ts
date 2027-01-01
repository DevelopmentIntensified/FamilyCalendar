/**
 * calendar feeds http: `/api/feeds` and `/api/events/[id]/links` need a
 * signed-in person, parse the body at the edge, and answer worded refusals.
 *
 * Doc: ./README.md#ics-feeds-and-document-links
 */
import { describe, expect } from 'vitest';
import { actorFromUser } from '$lib/kernel/ctx/actor';
import { createMemoryHttp } from '$lib/kernel/http/outboundHttp';
import { invoke } from '$lib/kernel/testing/invokeHandlers.server';
import { seedUser } from '$lib/kernel/testing/seedRows.server';
import { testCtx } from '$lib/kernel/testing/testCtx.server';
import { rollbackTest } from '$lib/kernel/testing/testDb.server';
import { seedCalendarRow, seedEventRow } from './calendar.fixtures.server';
import { GET, POST } from '../../../routes/api/feeds/+server';
import { DELETE as REMOVE } from '../../../routes/api/feeds/[id]/+server';
import { POST as SYNC } from '../../../routes/api/feeds/[id]/sync/+server';
import { GET as LIST_LINKS, POST as ADD_LINK } from '../../../routes/api/events/[id]/links/+server';
import { DELETE as REMOVE_LINK } from '../../../routes/api/events/[id]/links/[linkId]/+server';

const URL_ = 'https://leases.example.com/feed.ics';
const ICS = [
	'BEGIN:VCALENDAR',
	'BEGIN:VEVENT',
	'UID:a',
	'SUMMARY:Lease ends',
	'DTSTART;VALUE=DATE:20270831',
	'END:VEVENT',
	'END:VCALENDAR'
].join('\r\n');

describe('/api/feeds', () => {
	rollbackTest('needs a signed-in person', async (db) => {
		const ctx = testCtx({ db });
		expect((await invoke(GET, { ctx, actor: null })).status).toBe(401);
		expect((await invoke(POST, { ctx, method: 'POST', actor: null, body: {} })).status).toBe(401);
		expect((await invoke(LIST_LINKS, { ctx, actor: null, params: { id: 'x' } })).status).toBe(401);
	});

	rollbackTest('subscribe, read back, sync and unsubscribe', async (db) => {
		const http = createMemoryHttp();
		const ctx = { ...testCtx({ db, now: '2027-01-01T12:00:00.000Z' }), http };
		const user = await seedUser(db);
		await seedCalendarRow('cal-feed-http', { ownerId: user.id }, db);
		const actor = actorFromUser(user, 'session');
		http.reply(URL_, { body: ICS });

		const post = await invoke(POST, {
			ctx,
			actor,
			method: 'POST',
			body: { url: URL_, name: 'Leases', calendarId: 'cal-feed-http' }
		});
		expect(post.status).toBe(200);
		expect(post.body).toMatchObject({
			added: 1,
			feed: { name: 'Leases', calendarName: 'Personal Calendar' }
		});
		// SAFETY: the body was asserted to match the feed wire above.
		const id = (post.body as { feed: { id: string } }).feed.id;

		expect((await invoke(GET, { ctx, actor })).body).toMatchObject({ feeds: [{ id }] });
		expect((await invoke(SYNC, { ctx, actor, method: 'POST', params: { id } })).body).toMatchObject(
			{
				added: 0,
				updated: 0,
				removed: 0
			}
		);
		expect((await invoke(REMOVE, { ctx, actor, method: 'DELETE', params: { id } })).body).toEqual({
			removed: true
		});
	});

	rollbackTest('a bad address is a 400 in words', async (db) => {
		const ctx = testCtx({ db });
		const actor = actorFromUser(await seedUser(db), 'session');
		const res = await invoke(POST, { ctx, actor, method: 'POST', body: { url: 'nope' } });
		expect(res.status).toBe(400);
		expect(res.text).toContain('feed address');
	});
});

describe('/api/events/[id]/links', () => {
	rollbackTest('add, list and remove', async (db) => {
		const ctx = testCtx({ db });
		const user = await seedUser(db);
		await seedCalendarRow('cal-link-http', { ownerId: user.id }, db);
		await seedEventRow(
			{
				id: 'ev-link-http',
				ownerId: user.id,
				calendarId: 'cal-link-http',
				title: 'T',
				start: '2027-03-01T15:00:00.000Z'
			},
			db
		);
		const actor = actorFromUser(user, 'session');
		const params = { id: 'ev-link-http' };
		const add = await invoke(ADD_LINK, {
			ctx,
			actor,
			method: 'POST',
			params,
			body: { url: 'https://files.example.com/a.pdf', title: 'Lease' }
		});
		expect(add.status).toBe(200);
		// SAFETY: a 200 add answers the link wire.
		const linkId = (add.body as { id: string }).id;
		expect((await invoke(LIST_LINKS, { ctx, actor, params })).body).toMatchObject({
			links: [{ id: linkId, title: 'Lease' }]
		});
		expect(
			(await invoke(REMOVE_LINK, { ctx, actor, method: 'DELETE', params: { ...params, linkId } }))
				.body
		).toEqual({ removed: true });
	});
});
