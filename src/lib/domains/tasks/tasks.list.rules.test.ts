import { describe, it, expect } from 'vitest';
import { buildTaskRow } from './tasks.ui.fixtures';
import {
	countTasksCompletedThisWeek,
	isTaskDueToday,
	isTaskOverdue,
	matchesTaskChip,
	matchesTaskSearch,
	matchesTaskTagFilter,
	mergeDayCompletions,
	sortTaskRows,
	splitTasksByRecurrence,
	TASK_OWNER_VIEWS,
	TASK_TIME_FILTERS,
	taskAssignmentsCard,
	taskBucketCounts,
	taskInOwnerView,
	taskLateChip,
	taskLateDays,
	taskMemberName,
	taskRowFromWire,
	taskTimeFilterView,
	taskUrgencyBucket,
	type TaskTimeFilter
} from './tasks.list.rules';

/** A fixed "now": local noon on 15 September 2026. */
const NOW = new Date(2026, 8, 15, 12, 0, 0, 0);
const at = (month: number, day: number, hour = 9) =>
	new Date(2026, month, day, hour, 0, 0, 0).toISOString();

describe('task urgency buckets', () => {
	const cases = [
		{ name: 'finished, whatever its date', due: at(8, 1), completed: at(8, 2), want: 'done' },
		{ name: 'before today', due: at(8, 14, 23), completed: null, want: 'overdue' },
		{ name: 'today', due: at(8, 15), completed: null, want: 'today' },
		{ name: 'later today', due: at(8, 15, 23), completed: null, want: 'today' },
		{ name: 'tomorrow', due: at(8, 16), completed: null, want: 'upnext' },
		{ name: 'no date', due: null, completed: null, want: 'upnext' }
	] as const;

	it.each(cases)('$name is $want', ({ due, completed, want }) => {
		const task = buildTaskRow({ dueDate: due, completedAt: completed });
		expect(taskUrgencyBucket(task, NOW)).toBe(want);
	});

	it('reads a due date through the local day boundary', () => {
		expect(isTaskOverdue(at(8, 14, 23), NOW)).toBe(true);
		expect(isTaskOverdue(at(8, 15, 0), NOW)).toBe(false);
		expect(isTaskDueToday(at(8, 15, 23), NOW)).toBe(true);
		expect(isTaskDueToday(at(8, 16, 0), NOW)).toBe(false);
	});
});

describe('late chip', () => {
	it.each([
		{ due: at(8, 15), latest: 0, chip: null },
		{ due: at(8, 14), latest: 1, chip: '1 day late' },
		{ due: at(8, 10), latest: 5, chip: '5 days late' },
		{ due: null, latest: 0, chip: null }
	])('$due prints $chip', ({ due, latest, chip }) => {
		expect(taskLateDays(due, NOW)).toBe(latest);
		expect(taskLateChip(due, NOW)).toBe(chip);
	});
});

describe('sortTaskRows', () => {
	const overdue = buildTaskRow({ id: 'a', title: 'Overdue', dueDate: at(8, 10) });
	const today = buildTaskRow({ id: 'b', title: 'Today', dueDate: at(8, 15) });
	const next = buildTaskRow({ id: 'c', title: 'Next', dueDate: at(8, 20) });
	const done = buildTaskRow({ id: 'd', title: 'Done', dueDate: at(8, 1), completedAt: at(8, 2) });

	it('puts finished work after every open row, whatever the key', () => {
		const rows = [done, next, overdue, today].sort((a, b) => sortTaskRows(a, b, 'title', NOW));
		expect(rows.at(-1)?.id).toBe('d');
		for (const key of ['urgency', 'due', 'priority', 'created', 'title'] as const) {
			expect([done, today].sort((a, b) => sortTaskRows(a, b, key, NOW))[1]?.id).toBe('d');
		}
	});

	it('orders by urgency: overdue → today → up next', () => {
		expect([next, today, overdue].sort((a, b) => sortTaskRows(a, b, 'urgency', NOW))).toEqual([
			overdue,
			today,
			next
		]);
	});

	it('orders priority high → normal → low, then the title', () => {
		const high = buildTaskRow({ id: 'h', title: 'Bravo', priority: 'high' });
		const low = buildTaskRow({ id: 'l', title: 'Alpha', priority: 'low' });
		const normalA = buildTaskRow({ id: 'n1', title: 'Alpha', priority: 'normal' });
		const normalB = buildTaskRow({ id: 'n2', title: 'Bravo', priority: 'unknown' });
		expect([low, normalB, high, normalA].sort((a, b) => sortTaskRows(a, b, 'priority', NOW))).toEqual(
			[high, normalA, normalB, low]
		);
	});

	it('orders created newest first and title A–Z case-insensitively', () => {
		const older = buildTaskRow({ id: 'o', createdAt: at(7, 1) });
		const newer = buildTaskRow({ id: 'n', createdAt: at(8, 1) });
		expect([older, newer].sort((a, b) => sortTaskRows(a, b, 'created', NOW))[0]?.id).toBe('n');
		const zebra = buildTaskRow({ id: 'z', title: 'zebra' });
		const apple = buildTaskRow({ id: 'ap', title: 'Apple' });
		expect([zebra, apple].sort((a, b) => sortTaskRows(a, b, 'title', NOW))).toEqual([apple, zebra]);
	});
});

describe('taskBucketCounts', () => {
	it('counts one bucket per row', () => {
		const rows = [
			buildTaskRow({ dueDate: at(8, 10) }),
			buildTaskRow({ dueDate: at(8, 15) }),
			buildTaskRow({ dueDate: at(8, 20) }),
			buildTaskRow({ dueDate: null }),
			buildTaskRow({ completedAt: at(8, 14) })
		];
		expect(taskBucketCounts(rows, NOW)).toEqual({ overdue: 1, today: 1, upnext: 2, done: 1 });
	});
});

describe('countTasksCompletedThisWeek', () => {
	it('counts only the last seven days', () => {
		const rows = [
			buildTaskRow({ completedAt: at(8, 14) }),
			buildTaskRow({ completedAt: at(8, 9) }),
			buildTaskRow({ completedAt: at(8, 7) }),
			buildTaskRow({ completedAt: null })
		];
		expect(countTasksCompletedThisWeek(rows, NOW)).toBe(2);
	});
});

describe('splitTasksByRecurrence', () => {
	it('puts each row in exactly one bucket', () => {
		const recurring = buildTaskRow({ id: 'r', recurrenceFrequency: 'weekly' });
		const oneOff = buildTaskRow({ id: 'o' });
		expect(splitTasksByRecurrence([recurring, oneOff])).toEqual({
			recurring: [recurring],
			oneOff: [oneOff]
		});
	});
});

describe('filters', () => {
	it.each([
		{ chip: 'all', row: { familyId: undefined }, want: true },
		{ chip: 'family', row: { familyId: 'f1' }, want: true },
		{ chip: 'family', row: { familyId: null }, want: false },
		{ chip: 'private', row: { visibility: 'private' }, want: true },
		{ chip: 'private', row: { visibility: 'public' }, want: false },
		{ chip: 'public', row: { visibility: 'public' }, want: true },
		{ chip: 'public', row: { visibility: 'private' }, want: false }
	] as const)('$chip chip on $row', ({ chip, row, want }) => {
		expect(matchesTaskChip(buildTaskRow(row), chip)).toBe(want);
	});

	it('search matches title, notes, tags, the stored name and the roster name', () => {
		const name = () => 'Sam Rivera';
		const row = buildTaskRow({
			title: 'Wash the car',
			notes: 'before sunday',
			tags: ['outside'],
			assigneeFirstName: 'Sam',
			assigneeLastName: 'Rivera',
			assignedTo: 'u2'
		});
		for (const query of ['wash', 'SUNDAY', 'out', 'sam', 'rivera', '']) {
			expect(matchesTaskSearch(row, query, name)).toBe(true);
		}
		expect(matchesTaskSearch(row, 'mow', name)).toBe(false);
	});

	it('tag filter is a prefix match, case-insensitively', () => {
		expect(matchesTaskTagFilter(['groceries'], 'gro')).toBe(true);
		expect(matchesTaskTagFilter(['groceries'], 'ROS')).toBe(false);
		expect(matchesTaskTagFilter([], '')).toBe(true);
	});

	it('owner axis: Mine is handed-to-me, Created by me is my rows', () => {
		const handedToMe = buildTaskRow({ userId: 'u2', assignedTo: 'u1' });
		const mine = buildTaskRow({ userId: 'u1', assignedTo: null });
		expect(taskInOwnerView(handedToMe, 'mine', 'u1')).toBe(true);
		expect(taskInOwnerView(mine, 'mine', 'u1')).toBe(false);
		expect(taskInOwnerView(mine, 'created', 'u1')).toBe(true);
		expect(taskInOwnerView(handedToMe, 'created', 'u1')).toBe(false);
		expect(taskInOwnerView(handedToMe, 'any', 'u1')).toBe(true);
	});
});

describe('taskMemberName', () => {
	it('names the roster, the viewer, or the id stub', () => {
		expect(taskMemberName({ firstName: 'Sam', lastName: 'Rivera' }, 'u2', 'u1')).toBe('Sam Rivera');
		expect(taskMemberName(undefined, 'u1', 'u1')).toBe('You');
		expect(taskMemberName(undefined, 'zzzzzzzz-x', 'u1')).toBe('zzzzzzzz');
	});
});

describe('taskRowFromWire', () => {
	it('starts names and Event fields empty and keeps the tags', () => {
		const row = taskRowFromWire({
			id: 't1',
			title: 'Wash',
			notes: null,
			dueDate: '2026-02-01 10:00:00+00',
			completedAt: null,
			archivedAt: null,
			recurrenceFrequency: null,
			recurrenceInterval: null,
			completionCount: 0,
			assignedTo: null,
			assignmentStatus: 'none',
			priority: 'normal',
			visibility: 'public',
			userId: 'u1',
			familyId: null,
			eventId: null,
			focusMinutes: null,
			focusStartedAt: null,
			category: null,
			createdAt: '2026-02-01T10:00:00.000Z',
			tags: ['home']
		});
		expect(row.tags).toEqual(['home']);
		expect(row.eventTitle).toBeNull();
		expect(row.assigneeFirstName).toBeNull();
	});
});

describe('mergeDayCompletions', () => {
	const rows = [
		{ id: 'one-off-late', completedAt: '2026-11-02T12:00:00.000Z' },
		{ id: 'recurring-early', completedAt: '2026-11-02T07:00:00.000Z' },
		{ id: 'one-off-mid', completedAt: '2026-11-02T09:30:00.000Z' }
	];

	it('merges the two halves newest first without mutating either input', () => {
		const oneOff = rows.slice(0, 1);
		const recurring = rows.slice(1);
		expect(mergeDayCompletions(oneOff, recurring).map((row) => row.id)).toEqual([
			'one-off-late',
			'one-off-mid',
			'recurring-early'
		]);
		expect(oneOff.map((row) => row.id)).toEqual(['one-off-late']);
		expect(recurring.map((row) => row.id)).toEqual(['recurring-early', 'one-off-mid']);
	});

	it('sorts a null instant last (legacy read it as epoch 0)', () => {
		expect(
			mergeDayCompletions([{ id: 'none', completedAt: null }], [
				{ id: 'at', completedAt: '2026-11-02T07:00:00.000Z' }
			]).map((row) => row.id)
		).toEqual(['at', 'none']);
	});
});

describe('one Done concept: the time axis owns it', () => {
	it('Done is a time filter, never an owner view', () => {
		expect(TASK_OWNER_VIEWS.map((view) => view.value)).toEqual(['any', 'mine', 'created']);
		expect(TASK_OWNER_VIEWS.map((view) => view.label)).not.toContain('Done');
		expect(TASK_TIME_FILTERS.filter((filter) => filter.label === 'Done')).toHaveLength(1);
	});
});

describe('taskTimeFilterView — rows and counts from one pass', () => {
	const overdue = buildTaskRow({ id: 'overdue', dueDate: at(8, 10) });
	const today = buildTaskRow({ id: 'today', dueDate: at(8, 15) });
	const later = buildTaskRow({ id: 'later', dueDate: at(8, 20) });
	const undated = buildTaskRow({ id: 'undated' });
	const doneOneOff = buildTaskRow({ id: 'done', completedAt: at(8, 14) });
	const oldDone = buildTaskRow({ id: 'old-done', completedAt: at(7, 1) });
	// A recurring Task never carries completedAt: its cursor moved on.
	const weekly = buildTaskRow({
		id: 'weekly',
		dueDate: at(8, 21),
		recurrenceFrequency: 'weekly',
		recurrenceInterval: 1,
		completionCount: 3
	});
	const daily = buildTaskRow({
		id: 'daily',
		dueDate: at(8, 15),
		recurrenceFrequency: 'daily',
		recurrenceInterval: 1
	});
	const rows = [overdue, today, later, undated, doneOneOff, oldDone, weekly, daily];
	const checkOffs = [
		{ taskId: 'weekly', completedAt: at(8, 13) },
		{ taskId: 'weekly', completedAt: at(8, 14, 18) },
		// Outside the seven-day window: not "done this period".
		{ taskId: 'daily', completedAt: at(8, 1) },
		// A Task the filters already removed never comes back through history.
		{ taskId: 'filtered-out', completedAt: at(8, 14) }
	];

	const table: { filter: TaskTimeFilter; ids: string[] }[] = [
		{
			filter: 'all',
			ids: ['overdue', 'today', 'later', 'undated', 'done', 'old-done', 'weekly', 'daily']
		},
		{ filter: 'overdue', ids: ['overdue'] },
		{ filter: 'today', ids: ['today', 'daily'] },
		{ filter: 'upnext', ids: ['later', 'undated', 'weekly'] },
		{ filter: 'done', ids: ['done', 'old-done', 'weekly'] }
	];

	it.each(table)('$filter shows $ids', ({ filter, ids }) => {
		const view = taskTimeFilterView({ rows, recurringCompletions: checkOffs, filter, now: NOW });
		expect(view.rows.map((row) => row.id)).toEqual(ids);
	});

	it.each(table)('the $filter chip count equals the rows it shows', ({ filter, ids }) => {
		const view = taskTimeFilterView({ rows, recurringCompletions: checkOffs, filter, now: NOW });
		expect(view.counts[filter]).toBe(ids.length);
	});

	it('a recurring check-off shows under Done stamped with its latest completion', () => {
		const view = taskTimeFilterView({
			rows,
			recurringCompletions: checkOffs,
			filter: 'done',
			now: NOW
		});
		const entry = view.rows.find((row) => row.id === 'weekly');
		expect(entry?.completedAt).toBe(at(8, 14, 18));
		expect(entry?.recurrenceFrequency).toBe('weekly');
		// The open occurrence is untouched: it still sits in Up next.
		expect(weekly.completedAt).toBeNull();
	});

	it('done this week counts one-offs and each recurring check-off in the window', () => {
		const view = taskTimeFilterView({ rows, recurringCompletions: checkOffs, filter: 'all', now: NOW });
		// doneOneOff (14 Sep) + two weekly check-offs; old-done and the 1 Sep daily are outside.
		expect(view.doneThisWeek).toBe(3);
	});

	it('with no history the Done chip is the completed one-offs alone', () => {
		const view = taskTimeFilterView({ rows, recurringCompletions: [], filter: 'done', now: NOW });
		expect(view.rows.map((row) => row.id)).toEqual(['done', 'old-done']);
		expect(view.counts).toEqual({ all: 8, overdue: 1, today: 2, upnext: 3, done: 2 });
	});
});

describe('taskAssignmentsCard — self-assignments are not assignments', () => {
	const ME = 'u1';
	const row = (
		id: string,
		userId: string,
		assignedTo: string | null,
		assignmentStatus: string
	) => buildTaskRow({ id, userId, assignedTo, assignmentStatus });

	const table: {
		name: string;
		pending: ReturnType<typeof row>[];
		requested: ReturnType<typeof row>[];
		toAccept: string[];
		askedFor: string[];
		waiting: number;
	}[] = [
		{
			name: 'nothing at all',
			pending: [],
			requested: [],
			toAccept: [],
			askedFor: [],
			waiting: 0
		},
		{
			name: 'my own task assigned to me (accepted) is dropped from You asked for',
			pending: [],
			requested: [row('self', ME, ME, 'accepted')],
			toAccept: [],
			askedFor: [],
			waiting: 0
		},
		{
			name: 'my own task assigned to me (pending) is dropped from both queues',
			pending: [row('self-p', ME, ME, 'pending')],
			requested: [row('self-p', ME, ME, 'pending')],
			toAccept: [],
			askedFor: [],
			waiting: 0
		},
		{
			name: 'an accepted handoff is listed but not waiting',
			pending: [],
			requested: [row('sent-ok', ME, 'u-sam', 'accepted')],
			toAccept: [],
			askedFor: ['sent-ok'],
			waiting: 0
		},
		{
			name: 'a pending handoff I sent is waiting',
			pending: [],
			requested: [row('sent-wait', ME, 'u-sam', 'pending')],
			toAccept: [],
			askedFor: ['sent-wait'],
			waiting: 1
		},
		{
			name: 'one handed to me is waiting on me',
			pending: [row('inbox', 'u-dad', ME, 'pending')],
			requested: [],
			toAccept: ['inbox'],
			askedFor: [],
			waiting: 1
		},
		{
			name: 'the QA mix: six self-tasks, one real pending each way, one accepted',
			pending: [row('inbox', 'u-dad', ME, 'pending')],
			requested: [
				row('s1', ME, ME, 'accepted'),
				row('s2', ME, ME, 'accepted'),
				row('s3', ME, ME, 'accepted'),
				row('s4', ME, ME, 'accepted'),
				row('s5', ME, ME, 'accepted'),
				row('s6', ME, ME, 'accepted'),
				row('sent-wait', ME, 'u-sam', 'pending'),
				row('sent-ok', ME, 'u-mom', 'accepted')
			],
			toAccept: ['inbox'],
			askedFor: ['sent-wait', 'sent-ok'],
			waiting: 2
		}
	];

	it.each(table)('$name', ({ pending, requested, toAccept, askedFor, waiting }) => {
		const card = taskAssignmentsCard(pending, requested);
		expect(card.toAccept.map((task) => task.id)).toEqual(toAccept);
		expect(card.askedFor.map((task) => task.id)).toEqual(askedFor);
		expect(card.waiting).toBe(waiting);
	});

	it('an empty card is hidden', () => {
		expect(taskAssignmentsCard([], [row('self', ME, ME, 'accepted')]).visible).toBe(false);
		expect(taskAssignmentsCard([], [row('sent', ME, 'u-sam', 'accepted')]).visible).toBe(true);
	});
});

/** #334: an inactive Task is parked — never urgent, sorted below every active one. */
describe('inactive tasks (#334)', () => {
	const now = new Date(2026, 8, 15, 12, 0, 0, 0);
	const late = new Date(2026, 8, 1, 23, 59).toISOString();
	const later = new Date(2026, 8, 30, 23, 59).toISOString();

	it('never counts as overdue or today', () => {
		expect(taskUrgencyBucket({ title: 'x', dueDate: late, completedAt: null, inactive: true }, now)).toBe(
			'upnext'
		);
	});

	it('sorts below every active open task under any key, above the done ones', () => {
		const parked = buildTaskRow({ id: 'parked', dueDate: late, inactive: true, priority: 'high', title: 'A' });
		const active = buildTaskRow({ id: 'active', dueDate: later, priority: 'low', title: 'Z' });
		const done = buildTaskRow({ id: 'done', completedAt: late, title: 'B' });
		for (const key of ['urgency', 'due', 'priority', 'created', 'title'] as const) {
			const sorted = [done, parked, active].sort((a, b) => sortTaskRows(a, b, key, now));
			expect(sorted.map((row) => row.id), key).toEqual(['active', 'parked', 'done']);
		}
	});

	it('leaves the Overdue chip count', () => {
		const view = taskTimeFilterView({
			rows: [buildTaskRow({ id: 'parked', dueDate: late, inactive: true })],
			recurringCompletions: [],
			filter: 'all',
			now
		});
		expect(view.counts.overdue).toBe(0);
	});
});
