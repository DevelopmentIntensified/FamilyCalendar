/**
 * `runReminderSweep(ctx)` — the reminder cron's one function: every person
 * with a browser subscription, their Event reminders due since the last
 * possible run, sent once each. `calendar` decides what is due and words it;
 * `alerts` claims and sends it. Android phones are not sent anything here:
 * they ring from their own local alarms (issue #271).
 *
 * The window looks back `REMINDER_LOOKBACK_MINUTES`, not one tick: an external
 * scheduler can be late or skip a run, and the delivery log (claimed before
 * each send) makes overlapping windows harmless. A reminder more than the
 * lookback late is dropped rather than sent stale — the same call as the
 * Android planner's.
 *
 * People are swept one at a time (the ctx db may be one transaction session);
 * one person's failure is logged and the sweep moves on.
 *
 * Doc: ./README.md#invariants
 */
import type { Ctx } from '$lib/kernel/ctx/ctx.server';
import {
	listReminderRecipientIds,
	pruneReminderDeliveries,
	sendReminderPush,
	webPushConfigured
} from '$lib/domains/alerts/index.server';
import { listDueEventReminders } from '$lib/domains/calendar/index.server';

/** How late a reminder may still go out (covers a skipped or delayed scheduler run). */
export const REMINDER_LOOKBACK_MINUTES = 30;
/** Delivery rows are kept this long after their fire time, then pruned. */
const DELIVERY_RETENTION_MS = 2 * 24 * 60 * 60 * 1000;

/** The reminder cron's body. */
export type ReminderSweepReport = {
	readonly configured: boolean;
	readonly people: number;
	readonly due: number;
	readonly sent: number;
	readonly alreadySent: number;
	readonly notDelivered: number;
	readonly pruned: number;
};

export async function runReminderSweep(ctx: Ctx): Promise<ReminderSweepReport> {
	const now = ctx.clock.now();
	const report = { people: 0, due: 0, sent: 0, alreadySent: 0, notDelivered: 0 };
	if (!webPushConfigured(ctx)) {
		return { configured: false, ...report, pruned: 0 };
	}
	const span = { from: new Date(now.getTime() - REMINDER_LOOKBACK_MINUTES * 60_000), to: now };
	const userIds = await listReminderRecipientIds(ctx);
	report.people = userIds.length;
	for (const userId of userIds) {
		try {
			const due = await listDueEventReminders(ctx, userId, span);
			report.due += due.length;
			for (const reminder of due) {
				const outcome = await sendReminderPush(ctx, userId, reminder);
				if (outcome === 'sent') report.sent += 1;
				else if (outcome === 'already-sent') report.alreadySent += 1;
				else report.notDelivered += 1;
			}
		} catch (error) {
			ctx.log.error('reminder_sweep_person_failed', {
				// oxlint-disable-next-line anti-slop/no-unknown-parameters -- boundary: what a thrown value carries.
				message: error instanceof Error ? error.message : String(error)
			});
		}
	}
	const pruned = await pruneReminderDeliveries(
		ctx,
		new Date(now.getTime() - DELIVERY_RETENTION_MS)
	);
	return { configured: true, ...report, pruned };
}
