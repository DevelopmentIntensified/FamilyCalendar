import { describe, it, expect } from 'vitest';
import {
	matchesTaskCategory,
	matchesTaskDue,
	matchesTaskMember,
	taskDayOffset,
	taskDueColumns,
	taskDueLabel,
	taskFilterCategories,
	taskFilterSummary,
	taskInactiveRows,
	taskPeopleLabel,
	TASK_PANEL_DUE_FILTERS,
	taskPeople,
	taskWhoOf,
	taskTopThree
} from './tasks.overview.rules';
import { buildTaskRow } from './tasks.ui.fixtures';

// Tuesday 15 Sep 2026, noon local.
const NOW = new Date(2026, 8, 15, 12, 0, 0, 0);
const day = (offset: number) => new Date(2026, 8, 15 + offset, 23, 59, 0, 0).toISOString();

describe('taskDayOffset', () => {
	it.each([
		[day(-3), -3],
		[day(-1), -1],
		[day(0), 0],
		[new Date(2026, 8, 15, 0, 5).toISOString(), 0],
		[day(1), 1],
		[day(9), 9]
	])('%s is %i days away', (due, offset) => {
		expect(taskDayOffset(due, NOW)).toBe(offset);
	});

	it('is null for no date or a bad one', () => {
		expect(taskDayOffset(null, NOW)).toBeNull();
		expect(taskDayOffset('nonsense', NOW)).toBeNull();
	});
});

describe('taskDueLabel (prototype A)', () => {
	it.each([
		[-5, '5 days late'],
		[-2, '2 days late'],
		[-1, 'Yesterday'],
		[0, 'Today'],
		[1, 'Tomorrow'],
		[3, 'Fri'],
		[6, 'Mon']
	])('offset %i reads %s', (offset, label) => {
		expect(taskDueLabel(day(offset), NOW)).toBe(label);
	});

	it('prints a date a week or more out', () => {
		expect(taskDueLabel(day(9), NOW)).toBe('Sep 24');
	});

	it('prints nothing without a date', () => {
		expect(taskDueLabel(null, NOW)).toBeNull();
	});
});

describe('taskTopThree (prototype A)', () => {
	it('takes open tasks due within two days or marked high, overdue first, then priority, then date', () => {
		const rows = [
			buildTaskRow({ id: 'later', dueDate: day(9) }),
			buildTaskRow({ id: 'soon', dueDate: day(2) }),
			buildTaskRow({ id: 'today-high', dueDate: day(0), priority: 'high' }),
			buildTaskRow({ id: 'late', dueDate: day(-2) }),
			buildTaskRow({ id: 'undated-high', priority: 'high' }),
			buildTaskRow({ id: 'done', dueDate: day(-4), completedAt: day(-1) })
		];
		expect(taskTopThree(rows, NOW).map((row) => row.id)).toEqual([
			'late',
			'today-high',
			'undated-high'
		]);
	});

	it('is empty when nothing is pressing', () => {
		expect(taskTopThree([buildTaskRow({ dueDate: day(5) })], NOW)).toEqual([]);
	});

	it('leaves inactive tasks out, however late', () => {
		expect(taskTopThree([buildTaskRow({ dueDate: day(-9), inactive: true })], NOW)).toEqual([]);
	});
});

describe('taskDueColumns (prototype A)', () => {
	it('files Today (due now or late), Upcoming (next 7 days), Later (further or no date), keeping order', () => {
		const rows = [
			buildTaskRow({ id: 'late', dueDate: day(-1) }),
			buildTaskRow({ id: 'today', dueDate: day(0) }),
			buildTaskRow({ id: 'tomorrow', dueDate: day(1) }),
			buildTaskRow({ id: 'week', dueDate: day(7) }),
			buildTaskRow({ id: 'far', dueDate: day(8) }),
			buildTaskRow({ id: 'none' })
		];
		const columns = taskDueColumns(rows, NOW);
		expect(
			columns.map((column) => [column.key, column.title, column.items.map((row) => row.id)])
		).toEqual([
			['today', 'Today', ['late', 'today']],
			['upcoming', 'Upcoming', ['tomorrow', 'week']],
			['later', 'Later', ['far', 'none']]
		]);
		expect(columns.map((column) => column.hint)).toEqual([
			'Due now or already late',
			'The next 7 days',
			'Further out, or no date'
		]);
	});

	it('leaves open inactive rows out of the columns: they sink into their own group (#345)', () => {
		const rows = [
			buildTaskRow({ id: 'parked', dueDate: day(-9), inactive: true }),
			buildTaskRow({ id: 'today', dueDate: day(0) })
		];
		expect(taskDueColumns(rows, NOW)[0].items.map((row) => row.id)).toEqual(['today']);
		expect(taskInactiveRows(rows).map((row) => row.id)).toEqual(['parked']);
	});

	it('counts only open, active rows as open', () => {
		const columns = taskDueColumns(
			[
				buildTaskRow({ id: 'a', dueDate: day(0) }),
				buildTaskRow({ id: 'b', dueDate: day(0), completedAt: day(0) })
			],
			NOW
		);
		expect(columns[0].open).toBe(1);
	});
});

describe('matchesTaskDue (the due filter)', () => {
	const cases: [string, number | null, boolean][] = [
		['overdue', -1, true],
		['overdue', 0, false],
		['today', 0, true],
		['today', -1, false],
		['tomorrow', 1, true],
		['tomorrow', 2, false],
		['week', 0, true],
		['week', 7, true],
		['week', 8, false],
		['week', -1, false],
		['later', 8, true],
		['later', 3, false],
		['none', null, true],
		['none', 0, false],
		['any', null, true],
		['any', -4, true]
	];
	it.each(cases)('%s with offset %s → %s', (filter, offset, expected) => {
		const row = buildTaskRow({ dueDate: offset === null ? null : day(offset) });
		expect(matchesTaskDue(row, filter as Parameters<typeof matchesTaskDue>[1], NOW)).toBe(expected);
	});
});

describe('matchesTaskCategory', () => {
	it('matches every row for all, the named category (case and spaces ignored), or none for uncategorized', () => {
		const school = buildTaskRow({ category: ' School ' });
		const bare = buildTaskRow({ category: null });
		expect(matchesTaskCategory(school, 'all')).toBe(true);
		expect(matchesTaskCategory(school, 'school')).toBe(true);
		expect(matchesTaskCategory(bare, 'School')).toBe(false);
		expect(matchesTaskCategory(bare, '')).toBe(true);
		expect(matchesTaskCategory(school, '')).toBe(false);
	});
});

describe('matchesTaskMember', () => {
	it('narrows to the member the task is assigned to', () => {
		expect(matchesTaskMember(buildTaskRow({ assignedTo: 'u2' }), 'u2')).toBe(true);
		expect(matchesTaskMember(buildTaskRow({ assignedTo: 'u3' }), 'u2')).toBe(false);
		expect(matchesTaskMember(buildTaskRow({ assignedTo: null }), null)).toBe(true);
	});
});

describe('taskPeople (the C chips and A avatars)', () => {
	const roster = [
		{ userId: 'u2', firstName: 'Maya', lastName: 'Rivera' },
		{ userId: 'u1', firstName: 'Jon', lastName: 'Rivera' },
		{ userId: 'u3', firstName: '', lastName: '' }
	];

	it('puts the viewer first as "You", then the family in roster order, each with a tone and an initial', () => {
		const people = taskPeople(roster, 'u1');
		expect(people.map((p) => [p.id, p.name, p.initial, p.me])).toEqual([
			['u1', 'You', 'J', true],
			['u2', 'Maya', 'M', false],
			['u3', 'Member', '?', false]
		]);
		expect(new Set(people.map((p) => p.tone)).size).toBe(3);
	});

	it('still offers "You" with no family', () => {
		expect(taskPeople([], 'u1').map((p) => p.name)).toEqual(['You']);
	});
});

describe("taskWhoOf (the row's assignee marker)", () => {
	const people = taskPeople([{ userId: 'u2', firstName: 'Maya', lastName: 'R' }], 'u1');
	it('names the assignee, the family, or the viewer for their own unassigned task', () => {
		expect(taskWhoOf(buildTaskRow({ assignedTo: 'u2' }), people, 'u1')?.name).toBe('Maya');
		expect(taskWhoOf(buildTaskRow({ familyId: 'f1' }), people, 'u1')?.name).toBe('Family');
		expect(taskWhoOf(buildTaskRow({ userId: 'u1' }), people, 'u1')?.name).toBe('You');
		expect(
			taskWhoOf(buildTaskRow({ assignedTo: 'u9', assigneeFirstName: 'Gran' }), people, 'u1')?.name
		).toBe('Gran');
	});
});

describe('TASK_PANEL_DUE_FILTERS (the Filters panel, tidy-up)', () => {
	it('drops Overdue and Today: the status row already carries them', () => {
		expect(TASK_PANEL_DUE_FILTERS.map((f) => f.value)).toEqual([
			'any',
			'tomorrow',
			'week',
			'later',
			'none'
		]);
	});
});

describe("taskPeopleLabel (the control row's people chip)", () => {
	const people = taskPeople([{ userId: 'u2', firstName: 'Maya', lastName: 'R' }], 'u1');
	it.each([
		['any', null, 'Anyone'],
		['mine', null, 'Mine'],
		['created', null, 'Created by me'],
		['any', 'u2', 'Maya'],
		['any', 'u9', 'Anyone']
	] as const)('view %s, member %s reads %s', (view, member, label) => {
		expect(taskPeopleLabel(view, member, people)).toBe(label);
	});
});

describe('taskFilterSummary (the removable chips under the status row)', () => {
	const none = {
		categoryFilter: 'all',
		dueFilter: 'any',
		chip: 'all',
		searchQuery: '',
		tagFilter: ''
	} as const;

	it('is empty when every panel filter is at its default', () => {
		expect(taskFilterSummary(none)).toEqual([]);
		expect(taskFilterSummary({ ...none, searchQuery: '   ', tagFilter: ' ' })).toEqual([]);
	});

	it('names each active panel filter once, in panel order', () => {
		expect(
			taskFilterSummary({
				categoryFilter: 'Chores',
				dueFilter: 'week',
				chip: 'family',
				searchQuery: ' milk ',
				tagFilter: 'gro'
			})
		).toEqual([
			{ key: 'search', label: '“milk”' },
			{ key: 'tag', label: '#gro' },
			{ key: 'category', label: 'Chores' },
			{ key: 'due', label: 'This week' },
			{ key: 'scope', label: 'Family' }
		]);
	});

	it.each([
		['', 'Uncategorized'],
		['School', 'School']
	])('category %j reads %s', (categoryFilter, label) => {
		expect(taskFilterSummary({ ...none, categoryFilter })).toEqual([{ key: 'category', label }]);
	});

	it('still names a due window the panel no longer offers (Overdue), so it can be removed', () => {
		expect(taskFilterSummary({ ...none, dueFilter: 'overdue' })).toEqual([
			{ key: 'due', label: 'Overdue' }
		]);
	});
});

describe("taskFilterCategories (the panel's category options)", () => {
	it('offers the managed categories plus any a task wears, once each, A–Z', () => {
		const rows = [
			buildTaskRow({ category: 'Home' }),
			buildTaskRow({ category: ' chores ' }),
			buildTaskRow({ category: 'school' }),
			buildTaskRow({ category: null })
		];
		expect(taskFilterCategories(['School', 'Errands'], rows)).toEqual([
			'chores',
			'Errands',
			'Home',
			'School'
		]);
	});
});
