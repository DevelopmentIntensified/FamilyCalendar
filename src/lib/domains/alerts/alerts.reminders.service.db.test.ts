/**
 * alerts reminder push against real Postgres: claim-then-send, the once-only
 * log, the give-back when nothing was delivered, the dead-subscription prune,
 * the recipient list and the log prune. Push is the memory port.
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
import { seedPushSubscription } from './alerts.fixtures.server';
import {
	listReminderRecipientIds,
	pruneReminderDeliveries,
	sendReminderPush
} from './alerts.reminders.service.server';

const NOW = '2026-12-15T15:30:00.000Z';
const REMINDER = {
	occurrenceId: 'ev~2026-12-15T16:00:00.000Z',
	fireAt: new Date('2026-12-15T15:30:00.000Z'),
	title: 'Dentist',
	body: '4:00 PM · Tue, Dec 15',
	link: '/calendar?date=2026-12-15'
};

function vapidCtx(db: Db, push: MemoryPush, vapid = true): TestCtx {
	const base = testCtx({ db, now: NOW });
	return {
		...base,
		push,
		config: vapid
			? { ...base.config, vapidPublicKey: 'BKey', vapidPrivateKey: 'private' }
			: base.config
	};
}

describe('sendReminderPush', () => {
	rollbackTest('sends to every browser once, then answers already-sent', async (db) => {
		const user = await seedUser(db);
		await seedPushSubscription(user.id, 'https://push.test/a', {}, db);
		await seedPushSubscription(user.id, 'https://push.test/b', {}, db);
		const push = createMemoryPush();
		const ctx = vapidCtx(db, push);

		expect(await sendReminderPush(ctx, user.id, REMINDER)).toBe('sent');
		expect(push.sent).toHaveLength(2);
		expect(push.sent[0]).toMatchObject({
			channel: 'web',
			notice: { title: 'Dentist', tag: 'reminder:ev~2026-12-15T16:00:00.000Z' }
		});
		expect(await sendReminderPush(ctx, user.id, REMINDER)).toBe('already-sent');
		expect(push.sent).toHaveLength(2);
	});

	rollbackTest(
		'gives the claim back when nothing was delivered, pruning a dead browser',
		async (db) => {
			const user = await seedUser(db);
			await seedPushSubscription(user.id, 'https://push.test/dead', {}, db);
			const push = createMemoryPush();
			push.willDeliver('dead');

			expect(await sendReminderPush(vapidCtx(db, push), user.id, REMINDER)).toBe('not-delivered');
			expect(await db.select().from(reminderDeliveries)).toEqual([]);
			expect(await db.select().from(pushSubscriptions)).toEqual([]);
		}
	);

	rollbackTest('does nothing without VAPID', async (db) => {
		const user = await seedUser(db);
		await seedPushSubscription(user.id, 'https://push.test/a', {}, db);
		const push = createMemoryPush();
		const ctx = vapidCtx(db, push, false);
		expect(await sendReminderPush(ctx, user.id, REMINDER)).toBe('not-delivered');
		expect(await listReminderRecipientIds(ctx)).toEqual([]);
		expect(push.sent).toEqual([]);
	});
});

describe('listReminderRecipientIds and pruneReminderDeliveries', () => {
	rollbackTest('lists each subscribed person once and prunes old log rows', async (db) => {
		const user = await seedUser(db);
		await seedUser(db);
		await seedPushSubscription(user.id, 'https://push.test/a', {}, db);
		await seedPushSubscription(user.id, 'https://push.test/b', {}, db);
		const ctx = vapidCtx(db, createMemoryPush());
		expect(await listReminderRecipientIds(ctx)).toEqual([user.id]);

		await sendReminderPush(ctx, user.id, REMINDER);
		expect(await pruneReminderDeliveries(ctx, new Date('2026-12-15T15:00:00.000Z'))).toBe(0);
		expect(await pruneReminderDeliveries(ctx, new Date('2026-12-16T00:00:00.000Z'))).toBe(1);
	});
});
