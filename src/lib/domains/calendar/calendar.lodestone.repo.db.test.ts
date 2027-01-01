/**
 * calendar lodestone repo: link upsert/find/delete, the date links (event
 * deleted → link kept with a null event) and the yearly all-day read.
 *
 * Doc: ./README.md#lodestone-link
 */
import { describe, expect } from 'vitest';
import { eq } from 'drizzle-orm';
import { events } from '$lib/kernel/db/tables.server';
import { seedUser } from '$lib/kernel/testing/seedRows.server';
import { rollbackTest } from '$lib/kernel/testing/testDb.server';
import { seedCalendarRow, seedEventRow } from './calendar.fixtures.server';
import {
	deleteLodestoneLink,
	findLodestoneLink,
	listLodestoneEventLinks,
	listYearlyAllDayEvents,
	markLodestoneSynced,
	saveLodestoneEventLink,
	upsertLodestoneLink
} from './calendar.lodestone.repo.server';

describe('lodestone links', () => {
	rollbackTest('upserts one link per person, stamps a sync and deletes', async (db) => {
		const user = await seedUser(db);
		await seedCalendarRow('cal-lr', { ownerId: user.id }, db);
		await upsertLodestoneLink(db, {
			userId: user.id,
			baseUrl: 'https://a',
			tokenCiphertext: 'v1.x',
			calendarId: 'cal-lr'
		});
		await upsertLodestoneLink(db, {
			userId: user.id,
			baseUrl: 'https://b',
			tokenCiphertext: 'v1.y',
			calendarId: 'cal-lr'
		});
		await markLodestoneSynced(db, user.id, '2026-12-13T21:00:00.000Z');
		const link = await findLodestoneLink(db, user.id);
		expect(link).toMatchObject({ baseUrl: 'https://b', tokenCiphertext: 'v1.y' });
		expect(link?.lastSyncedAt).not.toBeNull();
		expect(await deleteLodestoneLink(db, user.id)).toBe(1);
		expect(await findLodestoneLink(db, user.id)).toBeNull();
	});

	rollbackTest('a date link survives its event being deleted, with a null event', async (db) => {
		const user = await seedUser(db);
		await seedCalendarRow('cal-lr2', { ownerId: user.id }, db);
		const event = await seedEventRow(
			{ calendarId: 'cal-lr2', ownerId: user.id, title: 'x', start: '2027-01-01T00:00:00.000Z' },
			db
		);
		await saveLodestoneEventLink(db, {
			userId: user.id,
			lodestoneEventId: 'e1',
			eventId: event?.id ?? '',
			direction: 'in'
		});
		await db.delete(events).where(eq(events.id, event?.id ?? ''));
		expect(await listLodestoneEventLinks(db, user.id)).toEqual([
			{ lodestoneEventId: 'e1', eventId: null, direction: 'in', fingerprint: null }
		]);
	});

	rollbackTest('lists a calendar’s yearly all-day masters only', async (db) => {
		const user = await seedUser(db);
		await seedCalendarRow('cal-lr3', { ownerId: user.id }, db);
		const base = { calendarId: 'cal-lr3', ownerId: user.id, start: '2000-03-14T00:00:00.000Z' };
		await seedEventRow(
			{
				...base,
				title: "Sam's birthday",
				allDay: true,
				recurrenceFrequency: 'yearly',
				recurrenceInterval: 1
			},
			db
		);
		await seedEventRow(
			{ ...base, title: 'Weekly', allDay: true, recurrenceFrequency: 'weekly' },
			db
		);
		await seedEventRow(
			{ ...base, title: 'Timed', allDay: false, recurrenceFrequency: 'yearly' },
			db
		);
		expect((await listYearlyAllDayEvents(db, 'cal-lr3')).map((row) => row.title)).toEqual([
			"Sam's birthday"
		]);
	});
});
