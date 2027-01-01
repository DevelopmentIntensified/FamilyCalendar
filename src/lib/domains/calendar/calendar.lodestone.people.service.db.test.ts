/**
 * calendar lodestone people: tagging people on an Event sends it to Lodestone,
 * and edits and deletes follow on either side (#366). Lodestone is scripted on
 * the kernel `Http` port (by URL), so nothing here touches the network.
 *
 * Doc: ./README.md#lodestone-people
 */
import { describe, expect } from 'vitest';
import { eq } from 'drizzle-orm';
import { actorFromUser } from '$lib/kernel/ctx/actor';
import type { Db } from '$lib/kernel/db/database.server';
import { eventPeople, events, lodestoneEventLinks } from '$lib/kernel/db/tables.server';
import { createMemoryHttp, type MemoryHttp } from '$lib/kernel/http/outboundHttp';
import { seedUser } from '$lib/kernel/testing/seedRows.server';
import { testCtx } from '$lib/kernel/testing/testCtx.server';
import { rollbackTest } from '$lib/kernel/testing/testDb.server';
import { seedCalendarRow, seedEventRow } from './calendar.fixtures.server';
import { upsertLodestoneLink } from './calendar.lodestone.repo.server';
import { sealTokenForTest } from './calendar.lodestone.people.fixtures.server';
import { setEventPeople } from './calendar.lodestone.person.service.server';
import { syncLodestone } from './calendar.lodestone.service.server';

const NOW = '2027-01-01T21:00:00.000Z';
const BASE = 'https://crm.example.com';
const API = `${BASE}/api/agent`;
const EVENTS = `${API}/events?limit=500`;
const CONTACTS = `${API}/contacts?limit=500&fields=id,name,aliases`;
const CHANGES = `${API}/events/changes?limit=1`;
const TX = `${API}/tx`;

const sam = { id: 'p_sam', name: 'Sam Lee', aliases: [] };
const pat = { id: 'p_pat', name: 'Pat Kim', aliases: [] };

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

function script(http: MemoryHttp, dates: unknown[], options: { edits?: boolean } = {}): void {
	http.reply(EVENTS, { body: JSON.stringify({ events: dates, nextCursor: null }) });
	http.reply(CONTACTS, {
		body: JSON.stringify({ contacts: [sam, pat], nextCursor: null })
	});
	http.reply(CHANGES, options.edits === false ? { status: 404 } : { body: '{}' });
	http.reply(TX, { body: JSON.stringify({ results: [{ id: 'L1' }] }) });
}

function remoteDate(over: Record<string, unknown> = {}) {
	return {
		id: 'L1',
		title: 'Dinner with Sam',
		kind: 'oneoff',
		date: '2027-02-01T12:00:00.000Z',
		recurring: false,
		contacts: [sam],
		source: 'familyplanz',
		externalId: 'EVENT',
		...over
	};
}

function callsTo(http: MemoryHttp, method: string, urlPart: string) {
	return http.calls.filter(
		(call) => (call.method ?? 'GET') === method && call.url.includes(urlPart)
	);
}

describe('people on events', () => {
	rollbackTest('sends a tagged event once, with its source and external id', async (db) => {
		const { http, ctx, actor, event } = await setup(db);
		script(http, []);

		const result = await setEventPeople(ctx, actor, event.id, {
			people: [{ contactId: sam.id, name: sam.name }]
		});
		expect(result.synced).toBe(true);

		const sent = callsTo(http, 'POST', '/tx');
		expect(sent).toHaveLength(1);
		const params = JSON.parse(sent[0]?.body ?? '{}').ops[0].params;
		expect(params).toMatchObject({
			contactIds: [sam.id],
			title: 'Dinner with Sam',
			kind: 'oneoff',
			date: '2027-02-01',
			source: 'familyplanz',
			externalId: event.id
		});
		const [link] = await db.select().from(lodestoneEventLinks);
		expect(link).toMatchObject({ lodestoneEventId: 'L1', eventId: event.id, direction: 'out' });
		expect(link?.fingerprint).toBeTruthy();

		// Nothing changed: the next sync is quiet.
		script(http, [remoteDate({ externalId: event.id })]);
		const before = http.calls.length;
		const report = await syncLodestone(ctx, actor);
		expect(report).toMatchObject({ peopleSent: 0, peopleEdited: 0, removed: 0, errors: [] });
		expect(http.calls.slice(before).filter((c) => c.method && c.method !== 'GET')).toEqual([]);
	});

	rollbackTest(
		'an older Lodestone gets the date without a source and is never edited',
		async (db) => {
			const { http, ctx, actor, event } = await setup(db);
			script(http, [], { edits: false });
			await setEventPeople(ctx, actor, event.id, {
				people: [{ contactId: sam.id, name: sam.name }]
			});
			const params = JSON.parse(callsTo(http, 'POST', '/tx')[0]?.body ?? '{}').ops[0].params;
			expect(params).not.toHaveProperty('source');

			await db.update(events).set({ title: 'Lunch with Sam' }).where(eq(events.id, event.id));
			script(http, [remoteDate({ source: undefined, externalId: undefined })], { edits: false });
			await syncLodestone(ctx, actor);
			expect(callsTo(http, 'PATCH', '/events/')).toHaveLength(0);
		}
	);

	rollbackTest('pushes a local edit whole, including removed people', async (db) => {
		const { http, ctx, actor, event } = await setup(db);
		script(http, []);
		await setEventPeople(ctx, actor, event.id, { people: [{ contactId: sam.id, name: sam.name }] });

		await db
			.update(events)
			.set({ title: 'Lunch with Sam', description: 'bring wine' })
			.where(eq(events.id, event.id));
		script(http, [remoteDate({ externalId: event.id })]);
		http.reply(`${API}/events/L1`, { body: '{}' });
		const report = await syncLodestone(ctx, actor);

		expect(report.peopleEdited).toBe(1);
		const patches = callsTo(http, 'PATCH', '/events/L1');
		expect(JSON.parse(patches[0]?.body ?? '{}')).toEqual({
			title: 'Lunch with Sam',
			date: '2027-02-01',
			recurring: false,
			notes: 'bring wine',
			contactIds: [sam.id]
		});
	});

	rollbackTest('pulls a Lodestone edit into the event, its day and its people', async (db) => {
		const { http, ctx, actor, event } = await setup(db);
		script(http, []);
		await setEventPeople(ctx, actor, event.id, { people: [{ contactId: sam.id, name: sam.name }] });

		script(http, [
			remoteDate({
				externalId: event.id,
				title: 'Dinner with Sam and Pat',
				date: '2027-02-03T12:00:00.000Z',
				notes: 'at Lou’s',
				contacts: [sam, pat]
			})
		]);
		const report = await syncLodestone(ctx, actor);

		expect(report.peopleEdited).toBe(1);
		expect(callsTo(http, 'PATCH', '/events/')).toHaveLength(0);
		const [row] = await db.select().from(events).where(eq(events.id, event.id));
		expect(row).toMatchObject({ title: 'Dinner with Sam and Pat', description: 'at Lou’s' });
		expect(new Date(row?.start ?? '').toISOString()).toBe('2027-02-03T18:00:00.000Z');
		expect(new Date(row?.end ?? '').toISOString()).toBe('2027-02-03T20:00:00.000Z');
		const people = await db.select().from(eventPeople).where(eq(eventPeople.eventId, event.id));
		expect(people.map((p) => p.contactId).sort()).toEqual([pat.id, sam.id]);
	});

	rollbackTest('lets Lodestone win when both sides edited', async (db) => {
		const { http, ctx, actor, event } = await setup(db);
		script(http, []);
		await setEventPeople(ctx, actor, event.id, { people: [{ contactId: sam.id, name: sam.name }] });

		await db.update(events).set({ title: 'Local title' }).where(eq(events.id, event.id));
		script(http, [remoteDate({ externalId: event.id, title: 'Lodestone title' })]);
		await syncLodestone(ctx, actor);

		const [row] = await db.select().from(events).where(eq(events.id, event.id));
		expect(row?.title).toBe('Lodestone title');
		expect(callsTo(http, 'PATCH', '/events/')).toHaveLength(0);
	});

	rollbackTest('deleting the event deletes the Lodestone date, once', async (db) => {
		const { http, ctx, actor, event } = await setup(db);
		script(http, []);
		await setEventPeople(ctx, actor, event.id, { people: [{ contactId: sam.id, name: sam.name }] });

		await db.delete(events).where(eq(events.id, event.id));
		script(http, [remoteDate({ externalId: event.id })]);
		http.reply(`${API}/events/L1`, { body: '{}' });
		const report = await syncLodestone(ctx, actor);

		expect(report.removed).toBe(1);
		expect(callsTo(http, 'DELETE', '/events/L1')).toHaveLength(1);
		expect(await db.select().from(lodestoneEventLinks)).toEqual([]);
	});

	rollbackTest('a date deleted in Lodestone removes the event here', async (db) => {
		const { http, ctx, actor, event } = await setup(db);
		script(http, []);
		await setEventPeople(ctx, actor, event.id, { people: [{ contactId: sam.id, name: sam.name }] });

		script(http, []);
		http.reply(`${API}/events/L1`, { status: 404 });
		const report = await syncLodestone(ctx, actor);

		expect(report.removed).toBe(1);
		expect(await db.select().from(events).where(eq(events.id, event.id))).toEqual([]);
		expect(await db.select().from(lodestoneEventLinks)).toEqual([]);
	});

	rollbackTest('a date missing from an older Lodestone is never taken as deleted', async (db) => {
		const { http, ctx, actor, event } = await setup(db);
		script(http, []);
		await setEventPeople(ctx, actor, event.id, { people: [{ contactId: sam.id, name: sam.name }] });

		script(http, [], { edits: false });
		http.reply(`${API}/events/L1`, { status: 404 });
		await syncLodestone(ctx, actor);

		expect(await db.select().from(events).where(eq(events.id, event.id))).toHaveLength(1);
	});

	rollbackTest('leaves a birthday sent before these edits alone', async (db) => {
		const { http, ctx, actor, event } = await setup(db);
		await db.insert(lodestoneEventLinks).values({
			userId: actor.id,
			lodestoneEventId: 'B1',
			eventId: event.id,
			direction: 'out'
		});
		await db.update(events).set({ title: 'Sam’s birthday' }).where(eq(events.id, event.id));
		script(http, []);
		const report = await syncLodestone(ctx, actor);
		expect(report).toMatchObject({ peopleEdited: 0, removed: 0 });
		expect(callsTo(http, 'DELETE', '/events/')).toHaveLength(0);
		expect(await db.select().from(events).where(eq(events.id, event.id))).toHaveLength(1);
	});
});
