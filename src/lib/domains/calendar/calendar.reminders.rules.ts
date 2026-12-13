/**
 * calendar reminder rules: when an Event's reminder fires and what the push
 * says. Pure — the sweep's read is `calendar.reminders.service.server.ts`.
 *
 * The rules match the Android app's local alarms (apps/android … ReminderPlanner.kt,
 * issue #271) so a phone and a browser remind at the same moment:
 * - `reminderMinutes` null or negative → no reminder; 0 → at the start.
 * - Timed: fire = start − reminder.
 * - All-day: fire = the viewer-zone start of the day (the date part of the
 *   stored start) − reminder, so "1 day before" fires at midnight of the
 *   previous day.
 * - Declined RSVPs never remind; a family mirror whose original is in the
 *   same read is dropped (the person sees one Event, gets one reminder).
 *
 * Doc: ./README.md#invariants
 */
import { DateTime } from 'luxon';

/** The longest reminder the pickers and the MCP tool allow (4 weeks, in minutes). */
export const MAX_REMINDER_MINUTES = 40_320;

/** What a reminder needs off one occurrence. */
export interface ReminderSource {
	readonly id: string;
	readonly masterId: string;
	readonly title: string;
	readonly start: string;
	readonly allDay: boolean;
	readonly reminderMinutes: number | null;
}

/** One reminder that is due: the push's words and where its tap lands. */
export interface DueReminder {
	/** The occurrence id (`{masterId}~{occ}` for a series), the dedupe key with `fireAt`. */
	readonly occurrenceId: string;
	readonly fireAt: Date;
	readonly title: string;
	readonly body: string;
	readonly link: string;
}

/** The viewer-zone start of an all-day Event's day, or the timed start. */
export function reminderStart(
	source: Pick<ReminderSource, 'start' | 'allDay'>,
	zone: string
): Date | null {
	if (source.allDay) {
		const day = DateTime.fromISO(source.start.slice(0, 10), { zone });
		return day.isValid ? day.startOf('day').toJSDate() : null;
	}
	const start = new Date(source.start);
	return Number.isNaN(start.getTime()) ? null : start;
}

/** When the reminder fires, or `null` when the Event has none. */
export function reminderFireAt(
	source: Pick<ReminderSource, 'start' | 'allDay' | 'reminderMinutes'>,
	zone: string
): Date | null {
	const minutes = source.reminderMinutes;
	if (minutes == null || minutes < 0) return null;
	const start = reminderStart(source, zone);
	return start ? new Date(start.getTime() - minutes * 60_000) : null;
}

/** "4:00 PM · Tue, Dec 15" or "All day · Tue, Dec 15" in the viewer's zone. */
export function reminderWhenText(start: Date, allDay: boolean, zone: string): string {
	const local = DateTime.fromJSDate(start, { zone }).setLocale('en-US');
	const date = local.toFormat('ccc, LLL d');
	return `${allDay ? 'All day' : local.toFormat('h:mm a')} · ${date}`;
}

/**
 * The reminders that fire in `(from, to]`, earliest first, one per occurrence:
 * declined masters and mirrors of a master in the same read are skipped.
 */
export function dueReminders(
	occurrences: readonly ReminderSource[],
	span: { readonly from: Date; readonly to: Date },
	zone: string,
	skipMasterIds: ReadonlySet<string> = new Set()
): DueReminder[] {
	const seen = new Set<string>();
	const due: DueReminder[] = [];
	for (const occurrence of occurrences) {
		if (skipMasterIds.has(occurrence.masterId) || seen.has(occurrence.id)) continue;
		const fireAt = reminderFireAt(occurrence, zone);
		const start = reminderStart(occurrence, zone);
		if (!fireAt || !start) continue;
		if (fireAt.getTime() <= span.from.getTime() || fireAt.getTime() > span.to.getTime()) continue;
		seen.add(occurrence.id);
		const day = DateTime.fromJSDate(start, { zone }).toISODate();
		due.push({
			occurrenceId: occurrence.id,
			fireAt,
			title: occurrence.title.trim() || 'Upcoming event',
			body: reminderWhenText(start, occurrence.allDay, zone),
			link: day ? `/calendar?date=${day}` : '/calendar'
		});
	}
	return due.sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime());
}

/** Masters a mirror points at, so the mirror's copy is skipped when its original is visible too. */
export function mirroredMasterIds(
	rows: readonly { readonly id: string; readonly mirrorOf: string | null }[]
): Set<string> {
	const ids = new Set(rows.map((row) => row.id));
	return new Set(
		rows.filter((row) => row.mirrorOf != null && ids.has(row.mirrorOf)).map((row) => row.id)
	);
}
