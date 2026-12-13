/**
 * `listDueEventReminders` against real Postgres: the ranged read's scope
 * (own + every family calendar, #098), occurrence expansion with Exception
 * Overrides, and the declined / mirror skips.
 *
 * Doc: ./README.md#how-to-test
 */
import { describe, expect } from 'vitest';
import { seedUser } from '$lib/kernel/testing/seedRows.server';
import { testCtx } from '$lib/kernel/testing/testCtx.server';
import { rollbackTest } from '$lib/kernel/testing/testDb.server';
import { seedFamily, seedMembership } from '$lib/domains/family/family.fixtures.server';
import {
	seedAttendanceRow,
	seedCalendarRow,
	seedEventRow,
	seedExceptionRow,
	seedRecurringEventRow
} from './calendar.fixtures.server';
import { listDueEventReminders } from './calendar.reminders.service.server';

const NOW = '2026-12-15T15:30:00.000Z';
const SPAN = { from: new Date('2026-12-15T15:00:00.000Z'), to: new Date(NOW) };
const AT_FOUR = '2026-12-15T16:00:00.000Z';

describe('listDueEventReminders', () => {
	rollbackTest('reads own and family calendars, never a stranger’s', async (db) => {
		const viewer = await seedUser(db);
		const partner = await seedUser(db);
		const stranger = await seedUser(db);
		await seedFamily('famremind001', {}, db);
		await seedMembership('famremind001', viewer.id, 'creator', 'parent', db);
		await seedMembership('famremind001', partner.id, 'member', 'member', db);
		await seedCalendarRow('calremown001', { ownerId: viewer.id }, db);
		await seedCalendarRow('calremfam001', { familyId: 'famremind001' }, db);
		await seedCalendarRow('calremoth001', { ownerId: stranger.id }, db);
		const base = { start: AT_FOUR, reminderMinutes: 30 };
		await seedEventRow(
			{ id: 'own', ownerId: viewer.id, calendarId: 'calremown001', title: 'Own', ...base },
			db
		);
		await seedEventRow(
			{ id: 'fam', ownerId: partner.id, calendarId: 'calremfam001', title: 'Family', ...base },
			db
		);
		await seedEventRow(
			{ id: 'oth', ownerId: stranger.id, calendarId: 'calremoth001', title: 'Other', ...base },
			db
		);

		const due = await listDueEventReminders(testCtx({ db, now: NOW }), viewer.id, SPAN);
		expect(due.map((reminder) => reminder.title).sort()).toEqual(['Family', 'Own']);
	});

	rollbackTest(
		'applies Exception Overrides: a cancelled slot is silent, a moved one fires at its new time',
		async (db) => {
			const viewer = await seedUser(db);
			await seedCalendarRow('calremown002', { ownerId: viewer.id }, db);
			await seedRecurringEventRow(
				{
					id: 'weekly',
					ownerId: viewer.id,
					calendarId: 'calremown002',
					title: 'Piano',
					start: '2026-12-01T16:00:00.000Z',
					reminderMinutes: 30
				},
				db
			);
			await seedRecurringEventRow(
				{
					id: 'moved',
					ownerId: viewer.id,
					calendarId: 'calremown002',
					title: 'Swim',
					start: '2026-12-01T18:00:00.000Z',
					reminderMinutes: 30
				},
				db
			);
			await seedExceptionRow({ eventId: 'weekly', originalDate: AT_FOUR, isCancelled: true }, db);
			await seedExceptionRow(
				{
					eventId: 'moved',
					originalDate: '2026-12-15T18:00:00.000Z',
					start: AT_FOUR,
					end: '2026-12-15T17:00:00.000Z'
				},
				db
			);

			const due = await listDueEventReminders(testCtx({ db, now: NOW }), viewer.id, SPAN);
			expect(due.map((reminder) => [reminder.title, reminder.occurrenceId])).toEqual([
				['Swim', 'moved~2026-12-15T18:00:00.000Z']
			]);
		}
	);

	rollbackTest('skips a declined Event and a mirror whose original is visible', async (db) => {
		const viewer = await seedUser(db);
		await seedFamily('famremind003', {}, db);
		await seedMembership('famremind003', viewer.id, 'creator', 'parent', db);
		await seedCalendarRow('calremown003', { ownerId: viewer.id }, db);
		await seedCalendarRow('calremfam003', { familyId: 'famremind003' }, db);
		const base = { ownerId: viewer.id, start: AT_FOUR, reminderMinutes: 30 };
		await seedEventRow({ id: 'orig', calendarId: 'calremown003', title: 'Orig', ...base }, db);
		await seedEventRow(
			{ id: 'copy', calendarId: 'calremfam003', title: 'Orig', mirrorOf: 'orig', ...base },
			db
		);
		await seedEventRow({ id: 'nope', calendarId: 'calremown003', title: 'Nope', ...base }, db);
		await seedAttendanceRow({ eventId: 'nope', userId: viewer.id, status: 'declined' }, db);

		const due = await listDueEventReminders(testCtx({ db, now: NOW }), viewer.id, SPAN);
		expect(due.map((reminder) => reminder.occurrenceId)).toEqual(['orig~2026-12-15T16:00:00.000Z']);
	});
});
