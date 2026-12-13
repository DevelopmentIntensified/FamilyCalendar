/**
 * calendar lodestone service: link (token tried first, stored sealed), sync
 * both ways (pull dates in once and refresh them, push birthdays to the
 * matching person once), and the refusals. Lodestone is scripted on the
 * kernel `Http` port, so nothing here touches the network.
 *
 * Doc: ./README.md#lodestone-link
 */
import { describe, expect } from 'vitest';
import { eq } from 'drizzle-orm';
import { actorFromUser } from '$lib/kernel/ctx/actor';
import type { Db } from '$lib/kernel/db/database.server';
import { events, lodestoneLinks } from '$lib/kernel/db/tables.server';
import { createMemoryHttp, type MemoryHttp } from '$lib/kernel/http/outboundHttp';
import { seedUser } from '$lib/kernel/testing/seedRows.server';
import { testCtx } from '$lib/kernel/testing/testCtx.server';
import { rollbackTest } from '$lib/kernel/testing/testDb.server';
import { seedCalendarRow, seedEventRow } from './calendar.fixtures.server';
import {
	getLodestoneLink,
	LODESTONE_COPY,
	removeLodestoneLink,
	saveLodestoneLink,
	syncLodestone
} from './calendar.lodestone.service.server';

const NOW = '2026-12-13T21:00:00.000Z';
const BASE = 'https://crm.example.com';
const TOKEN = 'lds_test_token';
const PROBE = `${BASE}/api/agent/events?limit=1`;
const EVENTS = `${BASE}/api/agent/events?limit=500`;
const CONTACTS = `${BASE}/api/agent/contacts?limit=500&fields=id,name,aliases`;
const TX = `${BASE}/api/agent/tx`;

const sarah = { id: 'p_sarah', name: 'Sarah Chen', aliases: ['Sarah'] };
const mom = { id: 'p_mom', name: 'Mom', aliases: ['Ellen'] };
const dad = { id: 'p_dad', name: 'Dad', aliases: [] };

function lodestoneDates(list: unknown[]) {
	return JSON.stringify({ events: list, count: list.length, nextCursor: null });
}

async function setup(db: Db) {
	const http = createMemoryHttp();
	const ctx = { ...testCtx({ db, now: NOW }), http };
	const user = await seedUser(db);
	await seedCalendarRow('cal-lodestone', { ownerId: user.id }, db);
	return { http, ctx, user, actor: actorFromUser(user, 'session') };
}

function scriptLodestone(
	http: MemoryHttp,
	dates: unknown[],
	people: unknown[] = [sarah, mom, dad]
) {
	http.reply(PROBE, { body: lodestoneDates([]) });
	http.reply(EVENTS, { body: lodestoneDates(dates) });
	http.reply(CONTACTS, {
		body: JSON.stringify({ contacts: people, count: people.length, nextCursor: null })
	});
}

describe('saveLodestoneLink', () => {
	rollbackTest('tries the token, stores it sealed and never returns it', async (db) => {
		const { http, ctx, user, actor } = await setup(db);
		scriptLodestone(http, []);

		const view = await saveLodestoneLink(ctx, actor, {
			baseUrl: `${BASE}/`,
			token: TOKEN,
			calendarId: 'cal-lodestone'
		});

		expect(view).toMatchObject({
			linked: true,
			baseUrl: BASE,
			calendarId: 'cal-lodestone',
			needsNewToken: false
		});
		expect(JSON.stringify(view)).not.toContain(TOKEN);
		expect(http.calls[0]?.headers?.Authorization).toBe(`Bearer ${TOKEN}`);
		const [row] = await db.select().from(lodestoneLinks).where(eq(lodestoneLinks.userId, user.id));
		expect(row?.tokenCiphertext).not.toContain(TOKEN);
		expect(row?.tokenCiphertext.startsWith('v1.')).toBe(true);
	});

	rollbackTest(
		'refuses a rejected token, a bad address and a calendar that is not yours',
		async (db) => {
			const { http, ctx, actor } = await setup(db);
			http.reply(PROBE, { status: 401, body: '{"error":"bad token"}' });
			await expect(
				saveLodestoneLink(ctx, actor, { baseUrl: BASE, token: 'nope', calendarId: 'cal-lodestone' })
			).rejects.toMatchObject({ message: LODESTONE_COPY.tokenRefused });
			await expect(
				saveLodestoneLink(ctx, actor, {
					baseUrl: 'ftp://x',
					token: TOKEN,
					calendarId: 'cal-lodestone'
				})
			).rejects.toMatchObject({ message: LODESTONE_COPY.needsAddress });
			const other = await seedUser(db);
			await seedCalendarRow('cal-other', { ownerId: other.id }, db);
			await expect(
				saveLodestoneLink(ctx, actor, { baseUrl: BASE, token: TOKEN, calendarId: 'cal-other' })
			).rejects.toMatchObject({ status: 403 });
			expect((await getLodestoneLink(ctx, actor)).linked).toBe(false);
		}
	);

	rollbackTest(
		'relinking without a token keeps the stored one; unlinking removes the link',
		async (db) => {
			const { http, ctx, actor } = await setup(db);
			scriptLodestone(http, []);
			await saveLodestoneLink(ctx, actor, {
				baseUrl: BASE,
				token: TOKEN,
				calendarId: 'cal-lodestone'
			});
			await saveLodestoneLink(ctx, actor, {
				baseUrl: BASE,
				token: '',
				calendarId: 'cal-lodestone'
			});
			expect(http.calls.at(-1)?.headers?.Authorization).toBe(`Bearer ${TOKEN}`);
			expect(await removeLodestoneLink(ctx, actor)).toEqual({ removed: true });
			expect((await getLodestoneLink(ctx, actor)).linked).toBe(false);
		}
	);
});

describe('syncLodestone', () => {
	rollbackTest(
		'pulls Lodestone dates in once, refreshes them, and keeps a deleted one out',
		async (db) => {
			const { http, ctx, actor } = await setup(db);
			const dates = [
				{
					id: 'e1',
					title: 'Birthday',
					kind: 'birthday',
					date: '2027-03-14T12:00:00.000Z',
					recurring: true,
					contacts: [sarah]
				},
				{
					id: 'e2',
					title: 'Wedding anniversary',
					kind: 'anniversary',
					date: '2027-06-01T12:00:00.000Z',
					recurring: true,
					contacts: [mom, dad]
				},
				{
					id: 'e3',
					title: 'Surgery',
					kind: 'oneoff',
					date: '2027-01-05T12:00:00.000Z',
					recurring: false,
					contacts: [mom]
				}
			];
			scriptLodestone(http, dates);
			await saveLodestoneLink(ctx, actor, {
				baseUrl: BASE,
				token: TOKEN,
				calendarId: 'cal-lodestone'
			});

			const first = await syncLodestone(ctx, actor);
			expect(first).toMatchObject({ added: 3, updated: 0, sent: 0, errors: [] });
			const rows = await db.select().from(events).where(eq(events.calendarId, 'cal-lodestone'));
			const byTitle = Object.fromEntries(rows.map((row) => [row.title, row]));
			expect(byTitle["Sarah Chen's birthday"]).toMatchObject({
				allDay: true,
				recurrenceFrequency: 'yearly',
				recurrenceInterval: 1
			});
			expect(byTitle["Sarah Chen's birthday"]?.start.slice(0, 10)).toBe('2027-03-14');
			expect(byTitle['Wedding anniversary (Mom & Dad)']).toMatchObject({
				recurrenceFrequency: 'yearly'
			});
			expect(byTitle['Surgery (Mom)']).toMatchObject({ recurrenceFrequency: null, allDay: true });

			// Second run: nothing new. Lodestone renames one date; one Event is deleted here.
			const renamed = dates.map((d) => (d.id === 'e3' ? { ...d, title: "Mom's surgery" } : d));
			http.reply(EVENTS, { body: lodestoneDates(renamed) });
			await db
				.delete(events)
				.where(eq(events.id, byTitle['Wedding anniversary (Mom & Dad)']?.id ?? ''));
			const second = await syncLodestone(ctx, actor);
			expect(second).toMatchObject({ added: 0, updated: 1 });
			const after = await db.select().from(events).where(eq(events.calendarId, 'cal-lodestone'));
			expect(after.map((row) => row.title).sort()).toEqual([
				"Mom's surgery",
				"Sarah Chen's birthday"
			]);
		}
	);

	rollbackTest('sends each FamilyPlanz birthday to the matching person once', async (db) => {
		const { http, ctx, user, actor } = await setup(db);
		scriptLodestone(http, [
			{
				id: 'e1',
				title: 'Birthday',
				kind: 'birthday',
				date: '2027-03-14T12:00:00.000Z',
				recurring: true,
				contacts: [sarah]
			}
		]);
		const birthday = {
			calendarId: 'cal-lodestone',
			ownerId: user.id,
			allDay: true,
			recurrenceFrequency: 'yearly',
			recurrenceInterval: 1
		};
		await seedEventRow(
			{ ...birthday, title: "Ellen's birthday", start: '1960-05-02T00:00:00.000Z' },
			db
		);
		await seedEventRow(
			{ ...birthday, title: "Sarah's birthday", start: '2000-03-14T00:00:00.000Z' },
			db
		);
		await seedEventRow(
			{ ...birthday, title: "Nobody's birthday", start: '2000-01-01T00:00:00.000Z' },
			db
		);
		await saveLodestoneLink(ctx, actor, {
			baseUrl: BASE,
			token: TOKEN,
			calendarId: 'cal-lodestone'
		});
		http.reply(TX, {
			status: 200,
			body: JSON.stringify({ applied: true, results: [{ id: 'e_new' }] })
		});

		const first = await syncLodestone(ctx, actor);

		// Sarah already has one in Lodestone, so her Lodestone birthday is not pulled in again either.
		expect(first).toMatchObject({ added: 0, sent: 1, unmatched: ['Nobody'], errors: [] });
		const tx = http.calls.filter((call) => call.url === TX);
		expect(tx).toHaveLength(1);
		expect(JSON.parse(tx[0]?.body ?? '{}')).toEqual({
			ops: [
				{
					op: 'create_event',
					params: {
						contactIds: ['p_mom'],
						title: 'Birthday',
						kind: 'birthday',
						date: '1960-05-02',
						recurring: true,
						leadDays: 14
					}
				}
			]
		});

		// Next run: Lodestone now lists the new birthday; nothing is sent or pulled twice.
		http.reply(EVENTS, {
			body: lodestoneDates([
				{
					id: 'e1',
					title: 'Birthday',
					kind: 'birthday',
					date: '2027-03-14T12:00:00.000Z',
					recurring: true,
					contacts: [sarah]
				},
				{
					id: 'e_new',
					title: 'Birthday',
					kind: 'birthday',
					date: '1960-05-02T12:00:00.000Z',
					recurring: true,
					contacts: [mom]
				}
			])
		});
		const second = await syncLodestone(ctx, actor);
		expect(second).toMatchObject({ added: 0, sent: 0 });
		expect(http.calls.filter((call) => call.url === TX)).toHaveLength(1);
	});

	rollbackTest(
		'a token without write scope still pulls, and says why nothing was sent',
		async (db) => {
			const { http, ctx, user, actor } = await setup(db);
			scriptLodestone(http, []);
			await seedEventRow(
				{
					calendarId: 'cal-lodestone',
					ownerId: user.id,
					title: "Mom's birthday",
					start: '2000-05-02T00:00:00.000Z',
					allDay: true,
					recurrenceFrequency: 'yearly',
					recurrenceInterval: 1
				},
				db
			);
			await saveLodestoneLink(ctx, actor, {
				baseUrl: BASE,
				token: TOKEN,
				calendarId: 'cal-lodestone'
			});
			http.reply(TX, { status: 403, body: '{"error":"lacks scope"}' });
			const report = await syncLodestone(ctx, actor);
			expect(report).toMatchObject({ sent: 0, errors: [LODESTONE_COPY.pushNeedsWrite] });
		}
	);

	rollbackTest('refuses when not linked, and reports an unreachable Lodestone', async (db) => {
		const { http, ctx, actor } = await setup(db);
		await expect(syncLodestone(ctx, actor)).rejects.toMatchObject({ status: 404 });
		scriptLodestone(http, []);
		await saveLodestoneLink(ctx, actor, {
			baseUrl: BASE,
			token: TOKEN,
			calendarId: 'cal-lodestone'
		});
		const fresh = createMemoryHttp();
		const offline = { ...ctx, http: fresh };
		await expect(syncLodestone(offline, actor)).rejects.toMatchObject({
			message: LODESTONE_COPY.unreachable
		});
	});
});
