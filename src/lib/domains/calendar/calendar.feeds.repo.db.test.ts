/**
 * calendar feeds repo: feed rows, entry links (an Event deleted keeps its
 * link with a null event) and document links.
 *
 * Doc: ./README.md#ics-feeds-and-document-links
 */
import { describe, expect } from 'vitest';
import { eq } from 'drizzle-orm';
import { events } from '$lib/kernel/db/tables.server';
import { seedUser } from '$lib/kernel/testing/seedRows.server';
import { rollbackTest } from '$lib/kernel/testing/testDb.server';
import { seedCalendarRow, seedEventRow } from './calendar.fixtures.server';
import {
	deleteDocumentLink,
	deleteFeed,
	deleteFeedLinks,
	findDocumentLink,
	findFeed,
	insertDocumentLink,
	insertFeed,
	listDocumentLinks,
	listFeedLinks,
	listFeeds,
	markFeedResult,
	saveFeedLink
} from './calendar.feeds.repo.server';

describe('feeds', () => {
	rollbackTest('insert, scope to the owner, stamp, delete', async (db) => {
		const mine = await seedUser(db);
		const other = await seedUser(db);
		await seedCalendarRow('cal-fr', { ownerId: mine.id }, db);
		const feed = await insertFeed(db, {
			userId: mine.id,
			calendarId: 'cal-fr',
			name: 'Leases',
			url: 'https://l.example.com/a.ics'
		});
		expect((await listFeeds(db, mine.id)).map((row) => row.id)).toEqual([feed.id]);
		expect(await findFeed(db, other.id, feed.id)).toBeNull();
		await markFeedResult(db, feed.id, { syncedAt: '2027-01-01T00:00:00.000Z', error: null });
		await markFeedResult(db, feed.id, { syncedAt: null, error: 'down' });
		const stamped = await findFeed(db, mine.id, feed.id);
		expect(stamped?.lastError).toBe('down');
		expect(stamped?.lastSyncedAt).not.toBeNull();
		expect(await deleteFeed(db, other.id, feed.id)).toBe(0);
		expect(await deleteFeed(db, mine.id, feed.id)).toBe(1);
	});

	rollbackTest('a link outlives its deleted Event with a null event id', async (db) => {
		const user = await seedUser(db);
		await seedCalendarRow('cal-fr2', { ownerId: user.id }, db);
		const feed = await insertFeed(db, {
			userId: user.id,
			calendarId: 'cal-fr2',
			name: 'x',
			url: 'https://l.example.com/a.ics'
		});
		await seedEventRow(
			{
				id: 'ev-fr2',
				ownerId: user.id,
				calendarId: 'cal-fr2',
				title: 'Rent',
				start: '2027-02-01T00:00:00.000Z'
			},
			db
		);
		await saveFeedLink(db, { feedId: feed.id, uid: 'u1', eventId: 'ev-fr2' });
		await db.delete(events).where(eq(events.id, 'ev-fr2'));
		expect(await listFeedLinks(db, feed.id)).toEqual([{ uid: 'u1', eventId: null }]);
		await deleteFeedLinks(db, feed.id, ['u1']);
		expect(await listFeedLinks(db, feed.id)).toEqual([]);
	});
});

describe('document links', () => {
	rollbackTest('insert, list by target in order, find and delete', async (db) => {
		const user = await seedUser(db);
		const a = await insertDocumentLink(db, {
			userId: user.id,
			targetKind: 'event',
			targetId: 'e1',
			url: 'https://d.example.com/a',
			title: 'A'
		});
		await insertDocumentLink(db, {
			userId: user.id,
			targetKind: 'task',
			targetId: 'e1',
			url: 'https://d.example.com/b',
			title: 'B'
		});
		expect((await listDocumentLinks(db, 'event', 'e1')).map((row) => row.title)).toEqual(['A']);
		expect((await findDocumentLink(db, a.id))?.url).toBe('https://d.example.com/a');
		expect(await deleteDocumentLink(db, a.id)).toBe(1);
		expect(await findDocumentLink(db, a.id)).toBeNull();
	});
});
