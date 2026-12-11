/**
 * tasks overview rules — the approved A+C layout's pure parts (#333): the
 * day offset every marker reads, prototype A's due label, its Top 3 strip and
 * its Today / Upcoming / Later columns, plus the due, category and member
 * filters the C top section adds. Pure: `now` is passed in (R5).
 */

import type { TaskPageRow } from './tasks.contract';

const DAY_MS = 86_400_000;

function startOfLocalDay(at: Date): number {
	const start = new Date(at.getTime());
	start.setHours(0, 0, 0, 0);
	return start.getTime();
}

/** Whole local days from today to the due date (negative = late); null without a date. */
export function taskDayOffset(due: string | Date | null | undefined, now: Date): number | null {
	if (!due) return null;
	const at = due instanceof Date ? due : new Date(due);
	if (Number.isNaN(at.getTime())) return null;
	return Math.round((startOfLocalDay(at) - startOfLocalDay(now)) / DAY_MS);
}

/** Prototype A's due words: "Yesterday", "N days late", "Today", "Tomorrow", a weekday, a date. */
export function taskDueLabel(due: string | Date | null | undefined, now: Date): string | null {
	const offset = taskDayOffset(due, now);
	if (offset === null) return null;
	if (offset === -1) return 'Yesterday';
	if (offset < -1) return `${-offset} days late`;
	if (offset === 0) return 'Today';
	if (offset === 1) return 'Tomorrow';
	const at = new Date(due as string);
	if (offset < 7) return at.toLocaleDateString('en-US', { weekday: 'short' });
	return at.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** Open and active: what the Top 3 and the "N open" counts read. */
export function isTaskActiveOpen(row: TaskPageRow): boolean {
	return !row.completedAt && !row.inactive;
}

const PRIORITY_RANK: Record<string, number> = { high: 0, normal: 1, low: 2 };
const rankOf = (priority: string | null | undefined) => PRIORITY_RANK[priority ?? 'normal'] ?? 1;

/**
 * "What matters most right now": open, active tasks due within two days or
 * marked high — late ones first, then priority, then the date (undated last).
 */
export function taskTopThree(rows: readonly TaskPageRow[], now: Date): TaskPageRow[] {
	const offsetOf = (row: TaskPageRow) => taskDayOffset(row.dueDate, now) ?? 99;
	return rows
		.filter((row) => isTaskActiveOpen(row))
		.filter((row) => offsetOf(row) <= 2 || row.priority === 'high')
		.sort(
			(a, b) =>
				Number(offsetOf(a) >= 0) - Number(offsetOf(b) >= 0) ||
				rankOf(a.priority) - rankOf(b.priority) ||
				offsetOf(a) - offsetOf(b)
		)
		.slice(0, 3);
}

export type TaskDueColumnKey = 'today' | 'upcoming' | 'later';

export type TaskDueColumn = {
	readonly key: TaskDueColumnKey;
	readonly title: string;
	readonly hint: string;
	readonly items: TaskPageRow[];
	/** Open, active rows in the column (the header's "N open"). */
	readonly open: number;
};

const COLUMNS: readonly { key: TaskDueColumnKey; title: string; hint: string }[] = [
	{ key: 'today', title: 'Today', hint: 'Due now or already late' },
	{ key: 'upcoming', title: 'Upcoming', hint: 'The next 7 days' },
	{ key: 'later', title: 'Later', hint: 'Further out, or no date' }
];

function columnOf(offset: number | null): TaskDueColumnKey {
	if (offset === null || offset > 7) return 'later';
	return offset <= 0 ? 'today' : 'upcoming';
}

const isParked = (row: TaskPageRow) => !!row.inactive && !row.completedAt;

/** Prototype A's three columns; each keeps the input (sorted) order. Parked rows sit out (#334). */
export function taskDueColumns(rows: readonly TaskPageRow[], now: Date): TaskDueColumn[] {
	return COLUMNS.map((column) => {
		const items = rows.filter(
			(row) => !isParked(row) && columnOf(taskDayOffset(row.dueDate, now)) === column.key
		);
		return { ...column, items, open: items.filter(isTaskActiveOpen).length };
	});
}

/** The open inactive rows: the list's own group below the columns (#334). */
export function taskInactiveRows(rows: readonly TaskPageRow[]): TaskPageRow[] {
	return rows.filter(isParked);
}

/** The due filter (bug report: "filter by due"). */
export type TaskDueFilter = 'any' | 'overdue' | 'today' | 'tomorrow' | 'week' | 'later' | 'none';

export const TASK_DUE_FILTERS: readonly { readonly value: TaskDueFilter; readonly label: string }[] = [
	{ value: 'any', label: 'Any date' },
	{ value: 'overdue', label: 'Overdue' },
	{ value: 'today', label: 'Today' },
	{ value: 'tomorrow', label: 'Tomorrow' },
	{ value: 'week', label: 'This week' },
	{ value: 'later', label: 'Later' },
	{ value: 'none', label: 'No date' }
];

export function matchesTaskDue(row: TaskPageRow, filter: TaskDueFilter, now: Date): boolean {
	if (filter === 'any') return true;
	const offset = taskDayOffset(row.dueDate, now);
	if (filter === 'none') return offset === null;
	if (offset === null) return false;
	if (filter === 'overdue') return offset < 0;
	if (filter === 'today') return offset === 0;
	if (filter === 'tomorrow') return offset === 1;
	if (filter === 'week') return offset >= 0 && offset <= 7;
	return offset > 7;
}

/** `all`, a category name (case/space-insensitive), or '' for uncategorized. */
export function matchesTaskCategory(row: TaskPageRow, filter: string): boolean {
	if (filter === 'all') return true;
	const mine = (row.category ?? '').trim().toLowerCase();
	return mine === filter.trim().toLowerCase();
}

/** The people chips: null narrows nothing, a userId keeps what is assigned to them. */
export function matchesTaskMember(row: TaskPageRow, member: string | null): boolean {
	return member === null || row.assignedTo === member;
}
