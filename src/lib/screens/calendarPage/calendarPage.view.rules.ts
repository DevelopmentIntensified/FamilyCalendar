/**
 * calendarPage view rules: the four-view vocabulary, the one width breakpoint,
 * the opening-view order, "is the period on screen the current one?" and the
 * swipe gate.
 *
 * Ported from legacy `src/lib/components/calendar/calendarView.ts` (#041/#048/
 * #104/#119) with the names the sheet plans: `resolveInitialView` →
 * `resolveCalendarInitialView`, `isCurrentPeriod` → `isCalendarCurrentPeriod`,
 * `shouldSwipeNavigate` → `canSwipeNavigate`.
 *
 * Nothing here reads the clock, the environment or storage: `now` is a
 * parameter and the stored view is the raw string the caller read (R4/R5).
 *
 * Doc: ./README.md#entry-url-and-the-opening-view
 */
import type { DateTime } from 'luxon';
import type { CalendarEventView } from '$lib/domains/calendar/index';
import type { CalendarPageEventRow } from './calendarPage.contract';

/** The four views the toolbar and the URL share, in the toolbar's order. */
export const CALENDAR_VIEWS = ['month', 'week', 'list', 'day'] as const;

export type CalendarView = (typeof CALENDAR_VIEWS)[number];

export function isCalendarView(value: string | null | undefined): value is CalendarView {
	return value !== null && value !== undefined && CALENDAR_VIEWS.some((view) => view === value);
}

/** Settings keys look like `monthView`; unknown keys fall through. */
export function viewFromSettingKey(key: string): CalendarView | undefined {
	if (key === 'monthView') return 'month';
	if (key === 'weekView') return 'week';
	if (key === 'listView') return 'list';
	if (key === 'dayView') return 'day';
	return undefined;
}

/** View names ('month' | 'week' | ...) as stored in localStorage. */
export function viewFromName(name: string): CalendarView | undefined {
	return viewFromSettingKey(`${name}View`);
}

/**
 * #104 — the one width rule. 768px is Tailwind's `md`, so the boundary this
 * file names and the boundary the stylesheets use are the same number, and a
 * change to one is visible in the other.
 *
 *   < 768px  'narrow'   a phone: one day fills the screen, so a day/week-grid
 *                       opening reads as "the calendar disappeared". The month
 *                       grid is the only view that shows a whole period, and
 *                       the month grid already survives 320px.
 *   >= 768px 'wide'     room for the day grid's hour gutter and a real column;
 *                       the settings default is a legitimate opening.
 *
 * Named by what the width IS, not by the device it usually arrives on: a 768px
 * tablet and a 768px browser window are the same layout problem.
 */
export const VIEW_BREAKPOINT_PX = 768;

export type CalendarLayout = 'narrow' | 'wide';

/**
 * An unmeasurable width (SSR has no window; 0/NaN is a broken reading) is not
 * a phone, so it resolves 'wide' — today's behaviour, untouched. Never let a
 * failed measurement change what a user sees.
 */
export function resolveCalendarLayout(width: number | null | undefined): CalendarLayout {
	return typeof width === 'number' &&
		Number.isFinite(width) &&
		width > 0 &&
		width < VIEW_BREAKPOINT_PX
		? 'narrow'
		: 'wide';
}

/**
 * Initial-view resolution order: explicit `?view=` deep link, the width, the
 * last-used view from storage, the settings default, month. Pure — callers own
 * the storage read (SSR-safe), the width read, and pass the raw stored string
 * (or null) plus the raw width (or null).
 *
 * The width sits BELOW a `?view=` link, which is a statement about this screen,
 * and ABOVE everything else. #119 decided that for a phone: the month grid is
 * the opening view, because a stored view is remembered across devices and a
 * phone inherits a week or a day grid picked on a laptop. A wide screen is
 * untouched: the stored view and the settings default both still speak there.
 */
export function resolveCalendarInitialView(
	initialView: string | undefined,
	defaultViewSetting: string,
	storedView: string | null,
	width?: number | null
): CalendarView {
	if (isCalendarView(initialView)) return initialView;
	if (resolveCalendarLayout(width) === 'narrow') return 'month';
	if (storedView !== null) {
		const restored = viewFromName(storedView);
		if (restored) return restored;
	}
	return viewFromSettingKey(defaultViewSetting) ?? 'month';
}

/**
 * #119 — is the period on screen the current one?
 *
 * The shared DayNav can say so (`aria-current="date"` and a muted Today). It
 * is a view question, so it belongs beside the rest of the view vocabulary
 * rather than inside a toolbar that does not own the date.
 *
 * Compared at the granularity of what the view DRAWS: a month is a month, a
 * week is a week, a day and the list view are the day they show. Time of day
 * is never part of it — a period is not an instant.
 */
const PERIOD_UNIT: Record<CalendarView, 'month' | 'week' | 'day'> = {
	month: 'month',
	week: 'week',
	day: 'day',
	list: 'day'
};

export function isCalendarCurrentPeriod(view: CalendarView, date: DateTime, now: DateTime): boolean {
	return date.hasSame(now, PERIOD_UNIT[view]);
}

/**
 * Swipe-nav gate (#048): only the month grid has no horizontal panning, so
 * only it may navigate on a horizontal fling. Week/day grids pan horizontally
 * (day columns overflow) — a fling there is a pan, not nav. The list scrolls
 * vertically. Pure for testing; the view component owns touch.
 */
export function canSwipeNavigate(view: CalendarView, dx: number, dy: number): boolean {
	if (view !== 'month') return false;
	return Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5;
}

/** An hour-grid gutter label, 12-hour in every grid (`0` → `12 AM`, `15` → `3 PM`). */
export function calendarHourLabel(hour: number): string {
	const suffix = hour < 12 ? 'AM' : 'PM';
	const twelve = hour % 12 === 0 ? 12 : hour % 12;
	return `${twelve} ${suffix}`;
}

/**
 * The date pill's label: Day view names the one day it draws, every other
 * view the month it pages through.
 */
export function calendarPeriodLabel(view: CalendarView, date: DateTime): string {
	return view === 'day' ? date.toFormat('EEEE, MMMM d') : date.toFormat('MMMM yyyy');
}

/**
 * The hour an hour grid opens scrolled to: today an hour before now (never
 * above midnight), any other day 7 AM, a working day's first useful hour.
 */
export function calendarGridScrollHour(isToday: boolean, nowHour: number): number {
	return isToday ? Math.max(0, nowHour - 1) : 7;
}

/**
 * The event sheet's view of a grid row. Every series column rides along: the
 * edit form re-sends the whole rule, so a column dropped here is a column the
 * save wipes (QA: `recurrenceByDay` came back null after any edit).
 */
export function calendarEditView(row: CalendarPageEventRow): CalendarEventView {
	return {
		id: row.id,
		masterId: row.masterId,
		occurrenceDate: row.occurrenceDate,
		seriesStart: row.seriesStart ?? null,
		title: row.title ?? '',
		start: row.start ?? row.date,
		end: row.end,
		date: row.date,
		description: row.description,
		location: row.location,
		allDay: row.allDay,
		calendarId: row.calendarId,
		ownerId: row.ownerId,
		creatorName: row.creatorName,
		recurrenceFrequency: row.recurrenceFrequency,
		recurrenceInterval: row.recurrenceInterval ?? null,
		recurrenceByDay: row.recurrenceByDay ?? null,
		recurrenceCount: row.recurrenceCount ?? null,
		recurrenceUntil: row.recurrenceUntil ?? null,
		reminderMinutes: row.reminderMinutes ?? null,
		rsvpStatus: row.rsvpStatus
	};
}
