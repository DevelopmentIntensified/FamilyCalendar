/**
 * calendar feeds service: subscribing reads the feed first, a sync adds,
 * updates in place and removes, an Event deleted here stays out, a failed read
 * keeps what is there, and document links on events are access-checked. The
 * feed is scripted on the kernel `Http` port.
 *
 * Doc: ./README.md#ics-feeds-and-document-links
 */
import { describe, expect } from 'vitest';
import { eq } from 'drizzle-orm';
import { actorFromUser } from '$lib/kernel/ctx/actor';
import type { Db } from '$lib/kernel/db/database.server';
import { events } from '$lib/kernel/db/tables.server';
import { createMemoryHttp } from '$lib/kernel/http/outboundHttp';
import { seedUser } from '$lib/kernel/testing/seedRows.server';
import { testCtx } from '$lib/kernel/testing/testCtx.server';
import { rollbackTest } from '$lib/kernel/testing/testDb.server';
import { seedCalendarRow, seedEventRow } from './calendar.fixtures.server';
import {
	addEventLink,
	addFeed,
	FEED_COPY,
	getFeeds,
	listEventLinks,
	removeEventLink,
	refreshAllFeeds,
	removeFeed,
	syncFeed
} from './calendar.feeds.service.server';

const URL_ = 'https://leases.example.com/feed.ics?token=s3cret';

function ics(entries: readonly { uid: string; title: string; day: string }[]): string {
	const body = entries.flatMap((entry) => [
		'BEGIN:VEVENT',
		`UID:${entry.uid}`,
		`SUMMARY:${entry.title}`,
		`DTSTART;VALUE=DATE:${entry.day}`,
		'END:VEVENT'
	]);
	return ['BEGIN:VCALENDAR', 'VERSION:2.0', ...body, 'END:VCALENDAR'].join('\r\n');
}

async function setup(db: Db) {
	const http = createMemoryHttp();
	const ctx = { ...testCtx({ db, now: '2027-01-01T12:00:00.000Z' }), http };
	const user = await seedUser(db);
	await seedCalendarRow('cal-feed', { ownerId: user.id }, db);
	return { http, ctx, user, actor: actorFromUser(user, 'session') };
}

async function titles(db: Db) {
	const rows = await db.select().from(events).where(eq(events.calendarId, 'cal-feed'));
	return rows.map((row) => row.title).sort();
}

describe('feeds', () => {
	rollbackTest('subscribing adds the feed`s events as all-day entries', async (db) => {
		const { http, ctx, actor } = await setup(db);
		http.reply(URL_, {
			body: ics([
				{ uid: 'a', title: 'Lease starts', day: '20270301' },
				{ uid: 'b', title: 'Rent due', day: '20270401' }
			])
		});
		const result = await addFeed(ctx, actor, { url: URL_, name: '', calendarId: 'cal-feed' });
		expect(result).toMatchObject({ added: 2, updated: 0, removed: 0 });
		expect(result.feed.name).toBe('leases.example.com');
		expect(await titles(db)).toEqual(['Lease starts', 'Rent due']);
		const [row] = await db.select().from(events).where(eq(events.title, 'Lease starts'));
		expect(row?.allDay).toBe(true);
		expect((await getFeeds(ctx, actor)).feeds[0]?.lastSyncedAt).not.toBeNull();
	});

	rollbackTest(
		'a sync updates in place, removes dropped entries and keeps a deleted one out',
		async (db) => {
			const { http, ctx, actor } = await setup(db);
			http.reply(URL_, {
				body: ics([
					{ uid: 'a', title: 'Lease starts', day: '20270301' },
					{ uid: 'b', title: 'Rent due', day: '20270401' },
					{ uid: 'c', title: 'Inspection', day: '20270501' }
				])
			});
			const { feed } = await addFeed(ctx, actor, {
				url: URL_,
				name: 'Leases',
				calendarId: 'cal-feed'
			});
			await db.delete(events).where(eq(events.title, 'Inspection'));

			http.reply(URL_, {
				body: ics([
					{ uid: 'a', title: 'Lease begins', day: '20270302' },
					{ uid: 'c', title: 'Inspection', day: '20270501' },
					{ uid: 'd', title: 'Renewal notice', day: '20270601' }
				])
			});
			const result = await syncFeed(ctx, actor, feed.id);
			expect(result).toMatchObject({ added: 1, updated: 1, removed: 1 });
			expect(await titles(db)).toEqual(['Lease begins', 'Renewal notice']);

			const again = await syncFeed(ctx, actor, feed.id);
			expect(again).toMatchObject({ added: 0, updated: 0, removed: 0 });
		}
	);

	rollbackTest(
		'refuses a bad address, a non-calendar reply, an unreachable feed and a calendar not yours',
		async (db) => {
			const { http, ctx, actor } = await setup(db);
			const other = await seedUser(db);
			await seedCalendarRow('cal-theirs', { ownerId: other.id }, db);
			await expect(
				addFeed(ctx, actor, { url: 'http://localhost/x.ics', name: '', calendarId: 'cal-feed' })
			).rejects.toMatchObject({ status: 400 });
			http.reply(URL_, { body: '<html>hi</html>' });
			await expect(
				addFeed(ctx, actor, { url: URL_, name: '', calendarId: 'cal-feed' })
			).rejects.toMatchObject({ message: FEED_COPY.notCalendar });
			http.reply(URL_, { status: 403, body: '' });
			await expect(
				addFeed(ctx, actor, { url: URL_, name: '', calendarId: 'cal-feed' })
			).rejects.toMatchObject({ message: FEED_COPY.refused });
			http.reply(URL_, { body: ics([]) });
			await expect(
				addFeed(ctx, actor, { url: URL_, name: '', calendarId: 'cal-theirs' })
			).rejects.toMatchObject({ status: 403 });
			expect((await getFeeds(ctx, actor)).feeds).toEqual([]);
		}
	);

	rollbackTest(
		'a failed read keeps the events and records why; unsubscribing keeps them too',
		async (db) => {
			const { http, ctx, actor } = await setup(db);
			http.reply(URL_, { body: ics([{ uid: 'a', title: 'Lease starts', day: '20270301' }]) });
			const { feed } = await addFeed(ctx, actor, { url: URL_, name: 'L', calendarId: 'cal-feed' });
			http.reply(URL_, { status: 500, body: '' });
			await expect(syncFeed(ctx, actor, feed.id)).rejects.toMatchObject({ status: 400 });
			expect((await getFeeds(ctx, actor)).feeds[0]?.lastError).toBe(FEED_COPY.unreachable);
			expect(await titles(db)).toEqual(['Lease starts']);
			expect(await removeFeed(ctx, actor, feed.id)).toEqual({ removed: true });
			expect(await titles(db)).toEqual(['Lease starts']);
		}
	);

	rollbackTest('another person cannot sync or remove your feed', async (db) => {
		const { http, ctx, actor } = await setup(db);
		http.reply(URL_, { body: ics([]) });
		const { feed } = await addFeed(ctx, actor, { url: URL_, name: 'L', calendarId: 'cal-feed' });
		const stranger = actorFromUser(await seedUser(db), 'session');
		await expect(syncFeed(ctx, stranger, feed.id)).rejects.toMatchObject({ status: 404 });
		expect(await removeFeed(ctx, stranger, feed.id)).toEqual({ removed: false });
	});
});

describe('leases feed format', () => {
	rollbackTest(
		'a 404 says the link is gone, a 503 keeps the events, an ongoing stay moves in place',
		async (db) => {
			const { http, ctx, actor } = await setup(db);
			const feedText = (end: string) =>
				[
					'BEGIN:VCALENDAR',
					'BEGIN:VEVENT',
					'UID:stay-7@lease-signing',
					'SUMMARY:Stay: Room 2',
					'CATEGORIES:Stay',
					'X-LEASE-SIGNING-ONGOING:TRUE',
					'DTSTART;VALUE=DATE:20270101',
					`DTEND;VALUE=DATE:${end}`,
					'END:VEVENT',
					'BEGIN:VEVENT',
					'UID:lease-3@lease-signing',
					'SUMMARY:Lease: Room 2',
					'CATEGORIES:Lease',
					'DTSTART;VALUE=DATE:20270101',
					'DTEND;VALUE=DATE:20270201',
					'END:VEVENT',
					'END:VCALENDAR'
				].join('\r\n');
			http.reply(URL_, { body: feedText('20280101') });
			const { feed } = await addFeed(ctx, actor, {
				url: URL_,
				name: 'Leases',
				calendarId: 'cal-feed'
			});
			expect(await titles(db)).toEqual(['Lease: Room 2', 'Stay: Room 2']);
			const [stay] = await db.select().from(events).where(eq(events.title, 'Stay: Room 2'));
			expect(new Date(stay!.end!).toISOString().slice(0, 10)).toBe('2027-12-31');

			http.reply(URL_, { status: 503, body: '' });
			await expect(syncFeed(ctx, actor, feed.id)).rejects.toMatchObject({
				message: FEED_COPY.unreachable
			});
			expect(await titles(db)).toHaveLength(2);

			http.reply(URL_, { body: feedText('20280201') });
			expect(await syncFeed(ctx, actor, feed.id)).toMatchObject({
				added: 0,
				updated: 1,
				removed: 0
			});

			http.reply(URL_, { status: 404, body: '' });
			await expect(syncFeed(ctx, actor, feed.id)).rejects.toMatchObject({
				message: FEED_COPY.gone
			});
			expect(await titles(db)).toHaveLength(2);
		}
	);
});

describe('refreshAllFeeds', () => {
	rollbackTest(
		'reads every feed as its owner; one failing feed does not stop the rest',
		async (db) => {
			const { http, ctx, actor } = await setup(db);
			http.reply(URL_, { body: ics([{ uid: 'a', title: 'Lease starts', day: '20270301' }]) });
			await addFeed(ctx, actor, { url: URL_, name: 'Good', calendarId: 'cal-feed' });
			const other = await seedUser(db);
			await seedCalendarRow('cal-other', { ownerId: other.id }, db);
			const BAD = 'https://down.example.com/feed.ics';
			http.reply(BAD, { body: ics([]) });
			await addFeed(ctx, actorFromUser(other, 'session'), {
				url: BAD,
				name: 'Bad',
				calendarId: 'cal-other'
			});

			http.reply(URL_, {
				body: ics([
					{ uid: 'a', title: 'Lease starts', day: '20270301' },
					{ uid: 'b', title: 'Rent due', day: '20270401' }
				])
			});
			http.reply(BAD, { status: 500, body: '' });
			expect(await refreshAllFeeds(ctx)).toEqual({ feeds: 2, failed: 1 });
			expect(await titles(db)).toEqual(['Lease starts', 'Rent due']);
		}
	);
});

describe('event document links', () => {
	rollbackTest('add, list, and who may remove', async (db) => {
		const { ctx, user, actor } = await setup(db);
		await seedEventRow(
			{
				id: 'ev-doc',
				ownerId: user.id,
				calendarId: 'cal-feed',
				title: 'Closing',
				start: '2027-03-01T15:00:00.000Z'
			},
			db
		);
		const link = await addEventLink(ctx, actor, 'ev-doc~2027-03-01T15:00:00.000Z', {
			url: 'files.example.com/lease.pdf',
			title: ''
		});
		expect(link).toMatchObject({ url: 'https://files.example.com/lease.pdf', title: 'lease.pdf' });
		expect((await listEventLinks(ctx, actor, 'ev-doc')).map((row) => row.id)).toEqual([link.id]);
		await expect(
			addEventLink(ctx, actor, 'ev-doc', { url: 'nope', title: '' })
		).rejects.toMatchObject({
			status: 400
		});

		const stranger = actorFromUser(await seedUser(db), 'session');
		await expect(listEventLinks(ctx, stranger, 'ev-doc')).rejects.toMatchObject({ status: 403 });
		await expect(removeEventLink(ctx, stranger, 'ev-doc', link.id)).rejects.toMatchObject({
			status: 403
		});
		expect(await removeEventLink(ctx, actor, 'ev-doc', link.id)).toEqual({ removed: true });
		await expect(listEventLinks(ctx, actor, 'ghost')).rejects.toMatchObject({ status: 404 });
	});
});
