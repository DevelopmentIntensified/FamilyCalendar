/**
 * calendar reminder read: the Event reminders one person has due in a window,
 * for the reminder sweep (`app`'s `/api/cron/reminders`). The same scope as the
 * ranged read — every calendar the person can see (#098) — expanded through
 * the same occurrence rules, so a moved or cancelled occurrence reminds (or
 * not) exactly as the calendar shows it. When it fires and what it says are
 * `calendar.reminders.rules.ts`'.
 *
 * Doc: ./README.md#invariants
 */
import type { Ctx } from '$lib/kernel/ctx/ctx.server';
import { getTimeZone } from '$lib/domains/identity/index.server';
import { listAccessibleCalendarIds } from './calendar.calendars.service.server';
import { expandEventOccurrences } from './calendar.occurrence.rules';
import {
	dueReminders,
	MAX_REMINDER_MINUTES,
	mirroredMasterIds,
	type DueReminder
} from './calendar.reminders.rules';
import { findExceptions, findWindowEventRows, listRsvpStatuses } from './calendar.repo.server';

const DAY_MS = 86_400_000;

/**
 * Reminders whose fire time is in `(from, to]` for `userId`, earliest first.
 * Declined Events and a mirror whose original is also visible are skipped.
 */
export async function listDueEventReminders(
	ctx: Ctx,
	userId: string,
	span: { readonly from: Date; readonly to: Date }
): Promise<DueReminder[]> {
	// A reminder fires up to MAX_REMINDER_MINUTES before the start; an all-day
	// start moves by up to a day with the zone, so pad both ends by a day.
	const start = new Date(span.from.getTime() - DAY_MS);
	const end = new Date(span.to.getTime() + MAX_REMINDER_MINUTES * 60_000 + DAY_MS);
	const accessibleCalendarIds = await listAccessibleCalendarIds(ctx, userId);
	const rows = (
		await findWindowEventRows(ctx.db, {
			userId,
			accessibleCalendarIds,
			startIso: start.toISOString(),
			endIso: end.toISOString()
		})
	).filter((row) => row.reminderMinutes != null && row.reminderMinutes >= 0);
	if (rows.length === 0) return [];

	const zone = (await getTimeZone(ctx, userId)) ?? 'utc';
	const exceptions = await findExceptions(
		ctx.db,
		rows.map((row) => row.id)
	);
	const occurrences = expandEventOccurrences(rows, exceptions, { start, end }, zone);
	const rsvps = await listRsvpStatuses(
		ctx.db,
		userId,
		rows.map((row) => row.id)
	);
	const skip = mirroredMasterIds(rows);
	for (const rsvp of rsvps) if (rsvp.status === 'declined') skip.add(rsvp.eventId);
	return dueReminders(occurrences, span, zone, skip);
}
