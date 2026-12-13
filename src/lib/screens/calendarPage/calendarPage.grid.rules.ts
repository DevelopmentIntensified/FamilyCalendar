/**
 * calendarPage grid rules: the month matrix, the one bounded window the page
 * load and the ranged fetch cover, the week span, per-day bucketing and the
 * month cell's chip overflow.
 *
 * The window is EVERY cell of the month matrix — the month plus the
 * leading/trailing days the week start needs — not legacy's fixed ±7 days,
 * which covered a month's neighbours twice over (#041). The matrix is the
 * trigger, so a five-row month asks for five weeks and a six-row month six.
 *
 * Nothing here reads the clock, the environment or the database: dates are
 * parameters and rows are grouped in the viewer's zone (R4/R5). The chip
 * vocabulary at the end is calendar's (one home, #068/#111): this file only
 * resolves it per row, so every view and the Key cannot drift apart.
 *
 * Doc: ./README.md#the-bounded-month-window-and-the-fetched-month-cache
 */
import { DateTime } from 'luxon';
import { describeEventChip, type ChipShell } from '$lib/domains/calendar/index';
import { SPONSORED_EVENT_COLOR } from '$lib/domains/sponsored/index';
import { groupByDay } from '$lib/kernel/time/dates';

/** The two week starts the settings offer. */
export const CALENDAR_WEEK_STARTS = ['sunday', 'monday'] as const;

export type CalendarWeekStart = (typeof CALENDAR_WEEK_STARTS)[number];

/** The schema/settings default; an unknown stored value is not a week start. */
export const CALENDAR_WEEK_START_DEFAULT: CalendarWeekStart = 'sunday';

/** `'sunday'` | `'monday'`, case-insensitively; anything else is Sunday. */
export function normaliseCalendarWeekStart(value: string | null | undefined): CalendarWeekStart {
	return (value ?? '').toLowerCase() === 'monday' ? 'monday' : CALENDAR_WEEK_START_DEFAULT;
}

/** The matrix's first cell: the week start on/before the month's first day. */
function weekStartFor(date: DateTime, weekStart: CalendarWeekStart): DateTime {
	const day = date.startOf('day');
	const sundayIndex = day.weekday % 7; // Luxon: 1=Mon..7=Sun → 0=Sun..6=Sat
	const offset = weekStart === 'monday' ? (sundayIndex + 6) % 7 : sundayIndex;
	return day.minus({ days: offset });
}

/**
 * The seven days of the week containing `anchor`, starting on `weekStart`.
 * Every day is at local midnight in `anchor`'s zone.
 */
export function weekSpan(anchor: DateTime, weekStart: CalendarWeekStart): DateTime[] {
	const start = weekStartFor(anchor, weekStart);
	return Array.from({ length: 7 }, (_, index) => start.plus({ days: index }));
}

/**
 * Every cell of the month matrix the month view draws: whole weeks from the
 * week containing the 1st through the week containing the last day. Four to
 * six rows depending on the month and the week start — never a padded six.
 */
export function monthGridCells(month: DateTime, weekStart: CalendarWeekStart): DateTime[] {
	if (!month.isValid) return [];
	const first = month.startOf('month');
	const daysInMonth = month.daysInMonth ?? 30;
	const sundayIndex = first.weekday % 7;
	const offset = weekStart === 'monday' ? (sundayIndex + 6) % 7 : sundayIndex;
	const rows = Math.ceil((offset + daysInMonth) / 7);
	const start = weekStartFor(first, weekStart);
	return Array.from({ length: rows * 7 }, (_, index) => start.plus({ days: index }));
}

/** The first and last day of the matrix, as ISO day keys. */
export interface CalendarGridWindow {
	from: string;
	to: string;
}

/**
 * The one bounded window the page load and the ranged fetch ask for: every
 * cell of the month matrix and nothing else. Callers send these two day keys
 * to the Event range read; an invalid `month` is the caller's problem (the URL
 * rule already refused it).
 */
export function gridWindow(month: DateTime, weekStart: CalendarWeekStart): CalendarGridWindow {
	const cells = monthGridCells(month, weekStart);
	const first = cells[0];
	const last = cells[cells.length - 1];
	if (!first || !last) return { from: '', to: '' };
	return { from: first.toISODate() ?? '', to: last.toISODate() ?? '' };
}

/** The month the fetched-month cache keys on: `yyyy-MM`. */
export function monthKey(date: DateTime): string {
	return date.toFormat('yyyy-MM');
}

/**
 * Buckets rows by their day in `zone`, in one pass (kernel `groupByDay`).
 * Rows without a usable instant are skipped, as the legacy bucketers did.
 */
export function groupCalendarRowsByDay<T>(
	rows: readonly T[],
	instantOf: (row: T) => Date | string | null | undefined,
	zone: string
): Map<string, T[]> {
	return groupByDay([...rows], instantOf, zone);
}

/** How many event and task chips a month cell draws before `+N more`. */
export const CALENDAR_MONTH_EVENT_CHIPS = 3;
export const CALENDAR_MONTH_TASK_CHIPS = 2;

export interface CalendarCellOverflow {
	/** Event chips actually drawn. */
	events: number;
	/** Task chips actually drawn. */
	tasks: number;
	/** Rows the `+N more` control stands for. */
	overflow: number;
	/** Whether the control is drawn at all. */
	showOverflow: boolean;
}

/**
 * The month cell's chip budget: 3 event chips + 2 task chips, then `+N more`
 * for everything left. Legacy computed this from the full day arrays
 * (`MonthDayCell.svelte:49-64`); counts are all the rule needs.
 */
export function monthCellOverflow(eventCount: number, taskCount: number): CalendarCellOverflow {
	const totalEvents = Math.max(0, eventCount);
	const totalTasks = Math.max(0, taskCount);
	const events = Math.min(totalEvents, CALENDAR_MONTH_EVENT_CHIPS);
	const tasks = Math.min(totalTasks, CALENDAR_MONTH_TASK_CHIPS);
	return {
		events,
		tasks,
		overflow: totalEvents - events + totalTasks - tasks,
		showOverflow: totalEvents > CALENDAR_MONTH_EVENT_CHIPS || totalTasks > CALENDAR_MONTH_TASK_CHIPS
	};
}

// --- The phone cell's density (#349) ---------------------------------------

/**
 * What a phone-width month cell (below md) holds, measured at 412px: a 54px
 * cell, 8px side padding and a 24px day disc leave 38x40px. A glyph chip is
 * 18-20px tall with a 2px gap, so two chips fit; a mark is calendar's 10px
 * glyph box with a 2px gap, so three rows of three fit (34x34px).
 */
export const MONTH_CELL_NARROW_CAPACITY = { chips: 2, icons: 9 } as const;

export interface MonthCellCapacity {
	readonly chips: number;
	readonly icons: number;
}

export type MonthCellDensity<T> =
	| { mode: 'chips'; visible: T[]; overflow: 0 }
	| { mode: 'icons'; visible: T[]; overflow: number };

/**
 * Chips while every item fits as a chip; past that, EVERY item of the day
 * becomes one mark (so the count and the kinds read at a glance). Marks that
 * still overflow give their last slot to a `+N` token for the rest.
 */
export function monthCellDensity<T>(
	items: readonly T[],
	capacity: MonthCellCapacity
): MonthCellDensity<T> {
	if (items.length <= capacity.chips) return { mode: 'chips', visible: [...items], overflow: 0 };
	if (items.length <= capacity.icons) return { mode: 'icons', visible: [...items], overflow: 0 };
	const shown = Math.max(0, capacity.icons - 1);
	return { mode: 'icons', visible: items.slice(0, shown), overflow: items.length - shown };
}

// --- The desktop cell's density (#354) --------------------------------------

/**
 * What a desktop month cell (md and up) holds before it squashes. The chip area
 * under the 28px disc is 44px tall at md (92px cell) and 56px at lg (104px):
 * a glyph chip is 18px with a 2px gap, so md stacks two chips and lg three.
 * A mark is a 16px button (calendar's 10px glyph with room to aim) with a 2px
 * gap; how many fit in a row is the cell's measured width.
 */
export const MONTH_CELL_WIDE_CHIP_ROWS = { md: 2, lg: 3 } as const;
export const MONTH_CELL_MARK_PX = 16;
export const MONTH_CELL_MARK_GAP_PX = 2;

/** Marks that fit across a chip area `widthPx` wide (at least one slot). */
export function monthCellMarkSlots(widthPx: number): number {
	if (!Number.isFinite(widthPx) || widthPx <= 0) return 4;
	return Math.max(
		1,
		Math.floor((widthPx + MONTH_CELL_MARK_GAP_PX) / (MONTH_CELL_MARK_PX + MONTH_CELL_MARK_GAP_PX))
	);
}

export interface MonthCellWideLayout<T> {
	/** Full chips, titles showing, in order. */
	chips: T[];
	/** One clickable mark each, on the row under the chips. */
	marks: T[];
	/** Items behind the `+N` token (0: no token). */
	overflow: number;
}

/**
 * The phone's idea (#349) with a desktop's room: chips while every item fits as
 * a chip; past that the LAST chip row becomes a row of marks, so the first items
 * keep their titles and every other item is still one click away. Marks that
 * overflow give their last slot to a `+N` token for the rest.
 */
export function monthCellWideLayout<T>(
	items: readonly T[],
	room: { chipRows: number; markSlots: number }
): MonthCellWideLayout<T> {
	const chipRows = Math.max(1, room.chipRows);
	const markSlots = Math.max(1, room.markSlots);
	if (items.length <= chipRows) return { chips: [...items], marks: [], overflow: 0 };
	const chips = items.slice(0, chipRows - 1);
	const rest = items.slice(chipRows - 1);
	if (rest.length <= markSlots) return { chips, marks: rest, overflow: 0 };
	const marks = rest.slice(0, markSlots - 1);
	return { chips, marks, overflow: rest.length - marks.length };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * The cell's spoken count: `Dec 5, 3 events`, `Dec 5, 1 task`, or, when both
 * kinds are there, `Dec 5, 6 items: 4 events, 2 tasks`. '' for an empty day.
 */
export function monthCellSummary(dayLabel: string, events: number, tasks: number): string {
	if (events <= 0 && tasks <= 0) return '';
	if (tasks <= 0) return `${dayLabel}, ${plural(events, 'event')}`;
	if (events <= 0) return `${dayLabel}, ${plural(tasks, 'task')}`;
	return `${dayLabel}, ${plural(events + tasks, 'item')}: ${plural(events, 'event')}, ${plural(tasks, 'task')}`;
}

// --- The chip vocabulary, resolved once per row ----------------------------

/** The RSVP badge an Event's own row earns: its icon, word and tint. */
export interface CalendarRsvpVisual {
	readonly label: string;
	readonly icon: string;
	readonly containerClass: string;
	readonly badgeClass: string;
}

/**
 * Your answer on an Event, as every view shows it: `✓ Going`, `? Maybe`, or a
 * dimmed `✕ Can't go`. `undecided`/absent earns nothing — no answer is not a
 * badge (legacy `eventChip.rsvpVisual`).
 */
export function calendarRsvpVisual(status: string | null | undefined): CalendarRsvpVisual | null {
	switch (status) {
		case 'going':
			return {
				label: 'Going',
				icon: '✓',
				containerClass: 'ring-1 ring-inset ring-emerald-400/60',
				badgeClass: 'bg-emerald-100 text-emerald-700'
			};
		case 'maybe':
			return {
				label: 'Maybe',
				icon: '?',
				containerClass: 'ring-1 ring-inset ring-amber-400/60',
				badgeClass: 'bg-amber-100 text-amber-700'
			};
		case 'declined':
			return {
				label: "Can't go",
				icon: '✕',
				containerClass: 'opacity-60 saturate-50',
				badgeClass: 'bg-slate-200 text-slate-500'
			};
		default:
			return null;
	}
}

/** What one row's chip needs beyond the row itself. */
export interface CalendarChipRow {
	/** The chip's recipe, from calendar's one vocabulary (calendar owns it). */
	readonly shell: ChipShell;
	/** The row's own answer, or null when there is none. */
	readonly rsvp: CalendarRsvpVisual | null;
}

/** The row facts the chips key on; a due Task is not an Event chip. */
export interface CalendarChipRowInput {
	readonly title: string | null;
	readonly calendarId: string | null;
	readonly allDay: boolean;
	readonly isAd: boolean;
	readonly rsvpStatus: string | null;
}

/**
 * A row's chip, resolved ONCE per row (never inside a cell loop): the kind and
 * colour come from calendar's vocabulary, so the key and every view cannot
 * disagree, and the colour is the row's OWN calendar — owner Q-099 B, the fix
 * for the legacy `calendarIds.slice(1)` tint. A Sponsored Event sits on no
 * calendar, so it takes the amber by construction.
 */
export function calendarChipRowOf(
	row: CalendarChipRowInput,
	calendars: readonly {
		readonly id: string;
		readonly name?: string;
		readonly color: string | null;
	}[],
	density: 'glyph' | 'word'
): CalendarChipRow {
	const color = row.isAd
		? SPONSORED_EVENT_COLOR
		: (calendars.find((calendar) => calendar.id === row.calendarId)?.color ?? null);
	return {
		shell: describeEventChip({
			density,
			event: {
				title: row.title ?? '',
				calendarId: row.calendarId,
				color,
				allDay: row.allDay,
				isAd: row.isAd
			},
			// Calendar's vocabulary wants refs for its attribution hint; the
			// screen's rows carry the name (and a colour it has already used).
			calendars: calendars.map((calendar) => ({ id: calendar.id, name: calendar.name ?? '' }))
		}),
		rsvp: calendarRsvpVisual(row.rsvpStatus)
	};
}
