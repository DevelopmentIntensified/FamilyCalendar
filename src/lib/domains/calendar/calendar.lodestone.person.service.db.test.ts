/**
 * calendar lodestone person service: who may tag people on an Event, the
 * pending answer when Lodestone is down, and documents on a person (#366). Lodestone is scripted on
 * the kernel `Http` port (by URL), so nothing here touches the network.
 *
 * Doc: ./README.md#lodestone-people
 */
import { describe, expect } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { actorFromUser } from '$lib/kernel/ctx/actor';
import type { Db } from '$lib/kernel/db/database.server';
import { eventPeople } from '$lib/kernel/db/tables.server';
import { createMemoryHttp, type MemoryHttp } from '$lib/kernel/http/outboundHttp';
import { seedUser } from '$lib/kernel/testing/seedRows.server';
import { testCtx } from '$lib/kernel/testing/testCtx.server';
import { rollbackTest } from '$lib/kernel/testing/testDb.server';
import { seedCalendarRow, seedEventRow } from './calendar.fixtures.server';
import { upsertLodestoneLink } from './calendar.lodestone.repo.server';
import { sealTokenForTest } from './calendar.lodestone.people.fixtures.server';
import {
	addPersonDocument,
	getEventPeople,
	listPersonDocuments,
	removePersonDocument,
	setEventPeople
} from './calendar.lodestone.person.service.server';
import { LODESTONE_COPY } from './calendar.lodestoneClient.service.server';

const NOW = '2027-01-01T21:00:00.000Z';
const BASE = 'https://crm.example.com';
const API = `${BASE}/api/agent`;

const sam = { id: 'p_sam', name: 'Sam Lee', aliases: [] };

async function setup(db: Db) {
	const http = createMemoryHttp();
	const ctx = { ...testCtx({ db, now: NOW }), http };
	const user = await seedUser(db);
	await seedCalendarRow('cal-p', { ownerId: user.id }, db);
	await upsertLodestoneLink(db, {
		userId: user.id,
		baseUrl: BASE,
		tokenCiphertext: sealTokenForTest(ctx, 'tok'),
		calendarId: 'cal-p'
	});
	const event = await seedEventRow(
		{
			calendarId: 'cal-p',
			ownerId: user.id,
			title: 'Dinner with Sam',
			start: '2027-02-01T18:00:00.000Z',
			end: '2027-02-01T20:00:00.000Z',
			allDay: false
		},
		db
	);
	if (!event) throw new Error('seed failed');
	return { http, ctx, user, event, actor: actorFromUser(user, 'session') };
}

function callsTo(http: MemoryHttp, method: string, urlPart: string) {
	return http.calls.filter(
		(call) => (call.method ?? 'GET') === method && call.url.includes(urlPart)
	);
}

describe('tagging people', () => {
	rollbackTest('only the maker can tag people; others see none', async (db) => {
		const { ctx, event } = await setup(db);
		const other = actorFromUser(await seedUser(db), 'session');
		await expect(
			setEventPeople(ctx, other, event.id, { people: [{ contactId: sam.id, name: sam.name }] })
		).rejects.toMatchObject({ message: LODESTONE_COPY.notYourEvent });
		expect(await getEventPeople(ctx, other, event.id)).toEqual({ people: [], linked: false });
	});

	rollbackTest('keeps the tags when Lodestone is down and says it is pending', async (db) => {
		const { ctx, actor, event } = await setup(db); // nothing scripted: every call rejects
		const result = await setEventPeople(ctx, actor, event.id, {
			people: [{ contactId: sam.id, name: sam.name }]
		});
		expect(result.synced).toBe(false);
		expect((await getEventPeople(ctx, actor, event.id)).people).toEqual([
			{ contactId: sam.id, name: sam.name }
		]);
		const [tagged] = await db
			.select()
			.from(eventPeople)
			.where(and(eq(eventPeople.eventId, event.id), eq(eventPeople.contactId, sam.id)));
		expect(tagged).toBeTruthy();
	});
});

describe('documents on a person', () => {
	const DOCS = `${API}/contacts/${sam.id}/documents`;

	rollbackTest('lists, adds (http and https only) and removes', async (db) => {
		const { http, ctx, actor } = await setup(db);
		http.reply(DOCS, {
			body: JSON.stringify({
				documents: [{ id: 'd1', title: 'Lease', url: 'https://nc.example/l' }]
			})
		});
		expect((await listPersonDocuments(ctx, actor, sam.id)).documents).toEqual([
			{ id: 'd1', title: 'Lease', url: 'https://nc.example/l' }
		]);

		await expect(
			addPersonDocument(ctx, actor, sam.id, { title: 'x', url: 'javascript:alert(1)' })
		).rejects.toMatchObject({ message: LODESTONE_COPY.badDocumentUrl });

		await addPersonDocument(ctx, actor, sam.id, { title: 'Scan', url: 'https://paper.example/1' });
		const posted = callsTo(http, 'POST', '/documents');
		expect(JSON.parse(posted[0]?.body ?? '{}')).toEqual({
			title: 'Scan',
			url: 'https://paper.example/1',
			source: 'familyplanz'
		});

		http.reply(`${DOCS}/d1`, { status: 204 });
		await removePersonDocument(ctx, actor, sam.id, 'd1');
		expect(callsTo(http, 'DELETE', '/documents/d1')).toHaveLength(1);
	});

	rollbackTest('an older Lodestone answers in words', async (db) => {
		const { http, ctx, actor } = await setup(db);
		http.reply(DOCS, { status: 404 });
		await expect(listPersonDocuments(ctx, actor, sam.id)).rejects.toMatchObject({
			message: expect.stringContaining('needs the events and documents changes')
		});
	});
});
