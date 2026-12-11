/**
 * tasks overview rules — the approved A+C layout's pure parts (#344): the
 * day offset every marker reads, prototype A's due label, its Top 3 strip and
 * its Today / Upcoming / Later columns, plus the due, category and member
 * filters the C top section adds. Pure: `now` is passed in (R5).
 */

import type { TaskPageRow, TaskRosterMember } from './tasks.contract';
import { TASK_CHIPS, type TaskChip, type TaskOwnerView } from './tasks.list.rules';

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

/** Prototype A's three columns; each keeps the input (sorted) order. Parked rows sit out (#345). */
export function taskDueColumns(rows: readonly TaskPageRow[], now: Date): TaskDueColumn[] {
	return COLUMNS.map((column) => {
		const items = rows.filter(
			(row) => !isParked(row) && columnOf(taskDayOffset(row.dueDate, now)) === column.key
		);
		return { ...column, items, open: items.filter(isTaskActiveOpen).length };
	});
}

/** The open inactive rows: the list's own group below the columns (#345). */
export function taskInactiveRows(rows: readonly TaskPageRow[]): TaskPageRow[] {
	return rows.filter(isParked);
}

/** The due filter (bug report: "filter by due"). */
export type TaskDueFilter = 'any' | 'overdue' | 'today' | 'tomorrow' | 'week' | 'later' | 'none';

export const TASK_DUE_FILTERS: readonly {
	readonly value: TaskDueFilter;
	readonly label: string;
}[] = [
	{ value: 'any', label: 'Any date' },
	{ value: 'overdue', label: 'Overdue' },
	{ value: 'today', label: 'Today' },
	{ value: 'tomorrow', label: 'Tomorrow' },
	{ value: 'week', label: 'This week' },
	{ value: 'later', label: 'Later' },
	{ value: 'none', label: 'No date' }
];

/**
 * The Filters panel's due options (toolbar tidy-up): Overdue and Today sit on
 * the status row already, so the panel offers only the windows that add
 * something. `matchesTaskDue` still reads every value.
 */
export const TASK_PANEL_DUE_FILTERS = TASK_DUE_FILTERS.filter(
	(filter) => filter.value !== 'overdue' && filter.value !== 'today'
);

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

/**
 * The Filters panel's category options: the managed categories, plus any a
 * task wears that the list no longer manages (case-insensitive, A–Z), so a
 * worn category is always filterable.
 */
export function taskFilterCategories(
	managed: readonly string[],
	rows: readonly TaskPageRow[]
): string[] {
	const byKey = new Map<string, string>();
	for (const name of [...managed, ...rows.map((row) => row.category ?? '')]) {
		const trimmed = name.trim();
		const key = trimmed.toLowerCase();
		if (trimmed && !byKey.has(key)) byKey.set(key, trimmed);
	}
	return [...byKey.values()].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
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

/** One person chip / avatar (prototype C's chips, A's row markers). */
export type TaskPerson = {
	readonly id: string;
	readonly name: string;
	readonly initial: string;
	/** Avatar classes: background + text. */
	readonly tone: string;
	readonly me: boolean;
};

/** The prototype's avatar palette, in order; it wraps for big families. */
const AVATAR_TONES = [
	'bg-sky-100 text-sky-700',
	'bg-rose-100 text-rose-700',
	'bg-violet-100 text-violet-700',
	'bg-emerald-100 text-emerald-700',
	'bg-teal-100 text-teal-700',
	'bg-amber-100 text-amber-700',
	'bg-indigo-100 text-indigo-700'
];

export const TASK_FAMILY_PERSON: TaskPerson = {
	id: 'family',
	name: 'Family',
	initial: '👪',
	tone: 'bg-slate-200 text-slate-700',
	me: false
};

/** The viewer first ("You"), then the rest of the roster in its order. */
export function taskPeople(
	roster: readonly TaskRosterMember[],
	currentUserId: string | undefined
): TaskPerson[] {
	const self = roster.find((member) => member.userId === currentUserId);
	const others = roster.filter((member) => member.userId !== currentUserId);
	const people: TaskPerson[] = [
		{
			id: currentUserId ?? 'me',
			name: 'You',
			initial: (self?.firstName?.[0] ?? 'Y').toUpperCase(),
			tone: AVATAR_TONES[0],
			me: true
		}
	];
	others.forEach((member, i) => {
		const first = member.firstName.trim();
		people.push({
			id: member.userId,
			name: first || 'Member',
			initial: (first[0] ?? '?').toUpperCase(),
			tone: AVATAR_TONES[(i + 1) % AVATAR_TONES.length],
			me: false
		});
	});
	return people;
}

/** Who a row is for: the assignee, the family, or the viewer's own Task. */
export function taskWhoOf(
	row: TaskPageRow,
	people: readonly TaskPerson[],
	currentUserId: string | undefined
): TaskPerson | null {
	if (row.assignedTo) {
		const known = people.find((person) => person.id === row.assignedTo);
		if (known) return known;
		const first = (row.assigneeFirstName ?? '').trim() || 'Member';
		return {
			id: row.assignedTo,
			name: first,
			initial: first[0].toUpperCase(),
			tone: 'bg-slate-100 text-slate-600',
			me: false
		};
	}
	if (row.familyId) return TASK_FAMILY_PERSON;
	if (row.userId === currentUserId) return people.find((person) => person.me) ?? null;
	const creator = (row.creatorFirstName ?? '').trim();
	return creator
		? {
				id: row.userId,
				name: creator,
				initial: creator[0].toUpperCase(),
				tone: 'bg-slate-100 text-slate-600',
				me: false
			}
		: null;
}

/** The control row's people chip: the owner view, or the picked member. */
export function taskPeopleLabel(
	view: TaskOwnerView,
	member: string | null,
	people: readonly TaskPerson[]
): string {
	if (member !== null) return people.find((person) => person.id === member)?.name ?? 'Anyone';
	if (view === 'mine') return 'Mine';
	if (view === 'created') return 'Created by me';
	return 'Anyone';
}

/** Which panel filter a summary chip clears. */
export type TaskFilterKey = 'search' | 'tag' | 'category' | 'due' | 'scope';

export type TaskFilterSummaryChip = { readonly key: TaskFilterKey; readonly label: string };

/**
 * The one line of removable chips under the status row: every Filters-panel
 * axis off its default, in panel order. People and status show on their own
 * controls, sort is an order (not a filter), so neither appears here. Its
 * length is the Filters button's badge.
 */
export function taskFilterSummary(filters: {
	readonly categoryFilter: string;
	readonly dueFilter: TaskDueFilter;
	readonly chip: TaskChip;
	readonly searchQuery: string;
	readonly tagFilter: string;
}): TaskFilterSummaryChip[] {
	const chips: TaskFilterSummaryChip[] = [];
	const query = filters.searchQuery.trim();
	if (query) chips.push({ key: 'search', label: `“${query}”` });
	const tag = filters.tagFilter.trim().replace(/^#/, '');
	if (tag) chips.push({ key: 'tag', label: `#${tag}` });
	if (filters.categoryFilter !== 'all') {
		chips.push({ key: 'category', label: filters.categoryFilter || 'Uncategorized' });
	}
	if (filters.dueFilter !== 'any') {
		const due = TASK_DUE_FILTERS.find((filter) => filter.value === filters.dueFilter);
		chips.push({ key: 'due', label: due?.label ?? filters.dueFilter });
	}
	if (filters.chip !== 'all') {
		const scope = TASK_CHIPS.find((chip) => chip.value === filters.chip);
		chips.push({ key: 'scope', label: scope?.label ?? filters.chip });
	}
	return chips;
}
