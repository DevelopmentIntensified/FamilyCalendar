/**
 * The reminder sweep against real Postgres: what is due, the once-only
 * delivery log, the skips (declined, no subscription, unconfigured), the
 * retry when nothing was delivered and the log prune. Push is the memory port.
 *
 * Doc: ./README.md#how-to-test
 */
import { describe, expect } from 'vitest';
import type { Db } from '$lib/kernel/db/database.server';
import { pushSubscriptions, reminderDeliveries } from '$lib/kernel/db/tables.server';
import { createMemoryPush, type MemoryPush } from '$lib/kernel/push/push';
import { seedUser } from '$lib/kernel/testing/seedRows.server';
import { testCtx, type TestCtx } from '$lib/kernel/testing/testCtx.server';
import { rollbackTest } from '$lib/kernel/testing/testDb.server';
import { seedPushSubscription } from '$lib/domains/alerts/alerts.fixtures.server';
import {
	seedAttendanceRow,
	seedCalendarRow,
	seedEventRow,
	seedRecurringEventRow
} from '$lib/domains/calendar/calendar.fixtures.server';
import { runReminderSweep } from './reminders.server';

const NOW = '2026-12-15T15:30:00.000Z';

function sweepCtx(db: Db, push: MemoryPush, now = NOW, vapid = true): TestCtx {
	const base = testCtx({ db, now });
	return {
		...base,
		push,
		config: vapid
			? { ...base.config, vapidPublicKey: 'BPublicKeyForTests', vapidPrivateKey: 'private' }
			: base.config
	};
}

async function personWithCalendar(db: Db, subscribed = true) {
	const user = await seedUser(db);
	const calendarId = `cal-${user.id}`;
	await seedCalendarRow(calendarId, { ownerId: user.id }, db);
	if (subscribed) await seedPushSubscription(user.id, `https://push.test/${user.id}`, {}, db);
	return { user, calendarId };
}

function eventAt(
	ownerId: string,
	calendarId: string,
	start: string,
	reminderMinutes: number | null
) {
	return { ownerId, calendarId, title: 'Dentist', start, reminderMinutes };
}

describe('runReminderSweep', () => {
	rollbackTest('sends a due reminder once, tagged per occurrence', async (db) => {
		const { user, calendarId } = await personWithCalendar(db);
		const event = await seedEventRow(
			{ id: 'ev-due', ...eventAt(user.id, calendarId, '2026-12-15T16:00:00.000Z', 30) },
			db
		);
		await seedEventRow(
			{ id: 'ev-later', ...eventAt(user.id, calendarId, '2026-12-15T18:00:00.000Z', 30) },
			db
		);
		await seedEventRow(
			{ id: 'ev-none', ...eventAt(user.id, calendarId, '2026-12-15T15:45:00.000Z', null) },
			db
		);
		const push = createMemoryPush();

		const first = await runReminderSweep(sweepCtx(db, push));
		expect(first).toMatchObject({ configured: true, due: 1, sent: 1, alreadySent: 0 });
		expect(push.sent).toEqual([
			{
				channel: 'web',
				subscription: {
					endpoint: `https://push.test/${user.id}`,
					p256dh: 'p256dh-key',
					auth: 'auth-key'
				},
				notice: {
					title: 'Dentist',
					body: '4:00 PM · Tue, Dec 15',
					link: '/calendar?date=2026-12-15',
					tag: `reminder:${event!.id}~2026-12-15T16:00:00.000Z`
				}
			}
		]);

		const second = await runReminderSweep(sweepCtx(db, push, '2026-12-15T15:35:00.000Z'));
		expect(second).toMatchObject({ due: 1, sent: 0, alreadySent: 1 });
		expect(push.sent).toHaveLength(1);
	});

	rollbackTest('reminds each occurrence of a series', async (db) => {
		const { user, calendarId } = await personWithCalendar(db);
		await seedRecurringEventRow(
			{ id: 'series', ...eventAt(user.id, calendarId, '2026-12-01T16:00:00.000Z', 30) },
			db
		);
		const push = createMemoryPush();
		const report = await runReminderSweep(sweepCtx(db, push));
		expect(report.sent).toBe(1);
		const message = push.sent[0];
		expect(message?.channel === 'web' && message.notice.tag).toBe(
			'reminder:series~2026-12-15T16:00:00.000Z'
		);
	});

	rollbackTest('skips a declined Event and a person with no browser subscription', async (db) => {
		const { user, calendarId } = await personWithCalendar(db);
		await seedEventRow(
			{ id: 'declined', ...eventAt(user.id, calendarId, '2026-12-15T16:00:00.000Z', 30) },
			db
		);
		await seedAttendanceRow({ eventId: 'declined', userId: user.id, status: 'declined' }, db);
		const lone = await personWithCalendar(db, false);
		await seedEventRow(
			{ id: 'lone', ...eventAt(lone.user.id, lone.calendarId, '2026-12-15T16:00:00.000Z', 30) },
			db
		);
		const push = createMemoryPush();
		const report = await runReminderSweep(sweepCtx(db, push));
		expect(report).toMatchObject({ people: 1, due: 0, sent: 0 });
		expect(push.sent).toEqual([]);
	});

	rollbackTest('does nothing when browser push is not configured', async (db) => {
		const { user, calendarId } = await personWithCalendar(db);
		await seedEventRow(
			{ id: 'ev', ...eventAt(user.id, calendarId, '2026-12-15T16:00:00.000Z', 30) },
			db
		);
		const push = createMemoryPush();
		const report = await runReminderSweep(sweepCtx(db, push, NOW, false));
		expect(report).toMatchObject({ configured: false, people: 0, sent: 0 });
		expect(push.sent).toEqual([]);
	});

	rollbackTest(
		'retries next run when nothing was delivered, and prunes a dead subscription',
		async (db) => {
			const { user, calendarId } = await personWithCalendar(db);
			await seedEventRow(
				{ id: 'ev', ...eventAt(user.id, calendarId, '2026-12-15T16:00:00.000Z', 30) },
				db
			);
			const push = createMemoryPush();
			push.willDeliver('failed');
			expect(await runReminderSweep(sweepCtx(db, push))).toMatchObject({
				sent: 0,
				notDelivered: 1
			});
			expect(await db.select().from(reminderDeliveries)).toEqual([]);

			expect(await runReminderSweep(sweepCtx(db, push, '2026-12-15T15:40:00.000Z'))).toMatchObject({
				sent: 1
			});

			await seedEventRow(
				{ id: 'ev2', ...eventAt(user.id, calendarId, '2026-12-15T16:30:00.000Z', 30) },
				db
			);
			push.willDeliver('dead');
			await runReminderSweep(sweepCtx(db, push, '2026-12-15T16:00:00.000Z'));
			expect(await db.select().from(pushSubscriptions)).toEqual([]);
		}
	);

	rollbackTest(
		'drops a reminder more than the lookback late and prunes old log rows',
		async (db) => {
			const { user, calendarId } = await personWithCalendar(db);
			await seedEventRow(
				{ id: 'stale', ...eventAt(user.id, calendarId, '2026-12-15T15:00:00.000Z', 30) },
				db
			);
			await db.insert(reminderDeliveries).values({
				userId: user.id,
				occurrenceId: 'old',
				fireAt: new Date('2026-12-10T00:00:00.000Z'),
				sentAt: new Date('2026-12-10T00:00:00.000Z')
			});
			const push = createMemoryPush();
			const report = await runReminderSweep(sweepCtx(db, push));
			expect(report).toMatchObject({ due: 0, sent: 0, pruned: 1 });
		}
	);
});
