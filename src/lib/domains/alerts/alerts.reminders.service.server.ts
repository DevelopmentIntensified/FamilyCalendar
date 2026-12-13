/**
 * alerts reminder push: the browser leg of Event reminders. `calendar` decides
 * which reminders are due (`listDueEventReminders`); `app`'s reminder sweep
 * hands each one here, and this file claims it, sends it to every browser
 * subscription the person has, and prunes the delivery log.
 *
 * Web only, on purpose: the Android app sets its own local alarms from its
 * cache (issue #271), so an FCM copy would ring twice. Its alarms follow
 * server edits through the `events_changed` nudge instead.
 *
 * Claim-then-send: the `reminderDeliveries` row is inserted first, so two
 * overlapping sweeps never send the same reminder twice. When no subscription
 * took the push (every send failed or was skipped), the claim is given back
 * and the next sweep retries it.
 *
 * Doc: ./README.md#invariants
 */
import type { Ctx } from '$lib/kernel/ctx/ctx.server';
import {
	claimReminderDelivery,
	deletePushSubscription,
	deleteReminderDeliveriesBefore,
	listPushSubscriptions,
	listWebPushUserIds,
	releaseReminderDelivery
} from './alerts.repo.server';

/** One due reminder, as `calendar` words it. */
export interface ReminderPush {
	readonly occurrenceId: string;
	readonly fireAt: Date;
	readonly title: string;
	readonly body: string;
	readonly link: string;
}

/** What one reminder send did. */
export type ReminderPushOutcome = 'sent' | 'already-sent' | 'not-delivered';

/** Whether browser push is configured at all (both VAPID halves). */
export function webPushConfigured(ctx: Ctx): boolean {
	return Boolean(ctx.config.vapidPublicKey && ctx.config.vapidPrivateKey);
}

/** Everyone with a browser subscription; empty when web push is unconfigured. */
export async function listReminderRecipientIds(ctx: Ctx): Promise<string[]> {
	if (!webPushConfigured(ctx)) return [];
	return await listWebPushUserIds(ctx.db);
}

/** Claim and send one reminder to every browser the person subscribed. Never rejects. */
export async function sendReminderPush(
	ctx: Ctx,
	userId: string,
	reminder: ReminderPush
): Promise<ReminderPushOutcome> {
	if (!webPushConfigured(ctx)) return 'not-delivered';
	const key = { userId, occurrenceId: reminder.occurrenceId, fireAt: reminder.fireAt };
	try {
		if (!(await claimReminderDelivery(ctx.db, key, ctx.clock.now()))) return 'already-sent';
		const subscriptions = await listPushSubscriptions(ctx.db, userId);
		const deliveries = await Promise.all(
			subscriptions.map(async (subscription) => {
				const delivery = await ctx.push.send({
					channel: 'web',
					subscription: {
						endpoint: subscription.endpoint,
						p256dh: subscription.p256dh,
						auth: subscription.auth
					},
					notice: {
						title: reminder.title,
						body: reminder.body,
						link: reminder.link,
						tag: `reminder:${reminder.occurrenceId}`
					}
				});
				if (delivery === 'dead') {
					await deletePushSubscription(ctx.db, userId, subscription.endpoint);
				}
				return delivery;
			})
		);
		if (deliveries.includes('sent')) return 'sent';
		await releaseReminderDelivery(ctx.db, key);
		return 'not-delivered';
	} catch (error) {
		ctx.log.error('reminder_push_failed', {
			// oxlint-disable-next-line anti-slop/no-unknown-parameters -- boundary: what a thrown value carries.
			message: error instanceof Error ? error.message : String(error)
		});
		return 'not-delivered';
	}
}

/** Drop delivery rows whose fire time is before `cutoff`; returns the count. */
export async function pruneReminderDeliveries(ctx: Ctx, cutoff: Date): Promise<number> {
	return await deleteReminderDeliveriesBefore(ctx.db, cutoff);
}
