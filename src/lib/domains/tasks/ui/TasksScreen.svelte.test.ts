import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/svelte';
import TasksScreen from './TasksScreen.svelte';
import type { TasksApi } from '../tasks.api';
import type { TaskPageData, TaskPageRow } from '../tasks.contract';
import { buildTaskRow, buildTaskSections } from '../tasks.ui.fixtures';

/**
 * The approved A+C page (#344), rendered whole: C's top (header, quick-add
 * chips, people / status / category / due chips) over A's list (Top 3, Today /
 * Upcoming / Later), plus the bug-report additions — the Inactive group (#345),
 * select mode (#346) and the focus control (#347).
 */

const day = (offset: number) => {
	const d = new Date();
	d.setDate(d.getDate() + offset);
	d.setHours(23, 59, 0, 0);
	return d.toISOString();
};

function fakeApi(overrides: Partial<TasksApi> = {}): TasksApi {
	const unexpected = async () => {
		throw new Error('unexpected api call');
	};
	return {
		listForEvent: unexpected,
		create: unexpected,
		update: unexpected,
		remove: unexpected,
		clearCompleted: unexpected,
		listCategories: unexpected,
		addCategory: unexpected,
		renameCategory: unexpected,
		removeCategory: unexpected,
		focusCommand: unexpected,
		listUnabsorbedSessions: unexpected,
		startFocusSession: unexpected,
		endFocusSession: unexpected,
		...overrides
	};
}

function makeData(rows: readonly Partial<TaskPageRow>[]): TaskPageData {
	return {
		user: { id: 'u1' },
		userSettings: { timeZone: 'UTC' },
		familyId: 'f1',
		familyMembers: [
			{ userId: 'u1', firstName: 'Jon', lastName: 'Rivera' },
			{ userId: 'u2', firstName: 'Maya', lastName: 'Rivera' }
		],
		taskCategories: [
			{ id: 'c1', name: 'School' },
			{ id: 'c2', name: 'Home' }
		],
		taskLists: buildTaskSections({
			myTasks: rows.map((row, i) => buildTaskRow({ id: `t${i}`, userId: 'u1', ...row }))
		}),
		recentCompletions: [],
		loadWarnings: []
	};
}

const ROWS: Partial<TaskPageRow>[] = [
	{ title: 'Return library books', dueDate: day(-2), priority: 'high', category: 'School' },
	{ title: 'Sign the permission slip', dueDate: day(0) },
	{
		title: 'Unload the dishwasher',
		dueDate: day(1),
		recurrenceFrequency: 'daily',
		recurrenceInterval: 1
	},
	{
		title: 'Clean out the garage',
		dueDate: day(12),
		assignedTo: 'u2',
		assignmentStatus: 'accepted'
	},
	{ title: 'Renew car registration' },
	{ title: 'Old chore', dueDate: day(-30), inactive: true },
	{ title: 'Pay the water bill', dueDate: day(0), completedAt: day(0) }
];

function renderScreen(api: TasksApi = fakeApi(), rows = ROWS) {
	return render(TasksScreen, { data: makeData(rows), refresh: vi.fn(async () => {}), api });
}

describe('TasksScreen — C top', () => {
	afterEach(cleanup);

	it('heads the page with the family title and the open/completed count', () => {
		renderScreen();
		expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Tasks');
		expect(screen.getByText(/6 tasks open · 1 completed/)).toBeTruthy();
	});

	it("draws C's quick-add: one line, Add, and the chip row (due, who, priority, weekly)", () => {
		renderScreen();
		const quick = screen.getByRole('region', { name: 'Quick add' });
		expect(within(quick).getByRole('combobox', { name: 'New task' })).toBeTruthy();
		const details = within(quick).getByRole('group', { name: 'Task details' });
		for (const label of ['Today', 'Tomorrow', 'Weekend', '↻ Weekly']) {
			expect(within(details).getByRole('button', { name: label })).toBeTruthy();
		}
		expect(within(details).getByRole('button', { name: 'For You' })).toBeTruthy();
		expect(within(details).getByRole('button', { name: 'For Maya' })).toBeTruthy();
		expect(within(details).getByRole('button', { name: 'For Family' })).toBeTruthy();
		expect(within(details).getByRole('button', { name: /Priority: Normal/ })).toBeTruthy();
	});

	it('cycles the priority chip on tap', async () => {
		renderScreen();
		const button = screen.getByRole('button', { name: /Priority: Normal/ });
		await fireEvent.click(button);
		expect(screen.getByRole('button', { name: /Priority: High/ })).toBeTruthy();
	});

	it('offers people, status, category and due chips; the rest behind Filters', async () => {
		renderScreen();
		const people = screen.getByRole('group', { name: 'Filter by family member' });
		for (const label of ['Anyone', 'Mine', 'Created by me', 'Maya']) {
			expect(within(people).getByRole('button', { name: new RegExp(label) })).toBeTruthy();
		}
		expect(screen.getByRole('group', { name: 'Filter tasks by time' })).toBeTruthy();
		expect(
			within(screen.getByRole('group', { name: 'Filter by category' })).getByRole('button', {
				name: 'School'
			})
		).toBeTruthy();
		expect(
			within(screen.getByRole('group', { name: 'Filter by due date' })).getByRole('button', {
				name: 'This week'
			})
		).toBeTruthy();
		expect(screen.queryByRole('searchbox', { name: 'Search tasks' })).toBeNull();
		await fireEvent.click(within(people).getByRole('button', { name: /Filters/ }));
		expect(screen.getByRole('searchbox', { name: 'Search tasks' })).toBeTruthy();
		expect(screen.getByRole('combobox', { name: 'Sort tasks' })).toBeTruthy();
	});

	it('narrows the list by category and offers Reset filters', async () => {
		renderScreen();
		await fireEvent.click(
			within(screen.getByRole('group', { name: 'Filter by category' })).getByRole('button', {
				name: 'School'
			})
		);
		expect(screen.queryByText('Sign the permission slip')).toBeNull();
		expect(screen.getAllByText('Return library books').length).toBeGreaterThan(0);
		await fireEvent.click(screen.getAllByRole('button', { name: 'Reset filters' })[0]);
		expect(screen.getAllByText('Sign the permission slip').length).toBeGreaterThan(0);
	});
});

describe('TasksScreen — A list', () => {
	afterEach(cleanup);

	it('leads with a numbered Top 3: late first, then high priority, then soon', () => {
		renderScreen();
		const top = screen.getByTestId('top-three');
		const titles = within(top)
			.getAllByRole('button', { name: /./ })
			.map((button) => button.textContent?.trim())
			.filter((text) => text && !text.startsWith('Complete'));
		expect(titles.slice(0, 3)).toEqual([
			'Return library books',
			'Sign the permission slip',
			'Unload the dishwasher'
		]);
	});

	it("files rows into Today / Upcoming / Later with A's hints and open counts", () => {
		renderScreen();
		const today = screen.getByTestId('column-today');
		expect(within(today).getByText('Due now or already late')).toBeTruthy();
		expect(within(today).getByText('Return library books')).toBeTruthy();
		expect(within(today).getByText('2 days late')).toBeTruthy();
		expect(within(today).getByText('2 open')).toBeTruthy();
		const done = within(today).getByText('Pay the water bill');
		expect(done.className).toContain('line-through');
		const upcoming = screen.getByTestId('column-upcoming');
		expect(within(upcoming).getByText('Unload the dishwasher')).toBeTruthy();
		expect(within(upcoming).getByText('Tomorrow')).toBeTruthy();
		const later = screen.getByTestId('column-later');
		expect(within(later).getByText('Clean out the garage')).toBeTruthy();
		expect(within(later).getByText('Renew car registration')).toBeTruthy();
		expect(within(later).getByText('Maya')).toBeTruthy();
	});

	it('sinks an inactive task into its own group, never the Today column (#345)', async () => {
		renderScreen();
		expect(within(screen.getByTestId('column-today')).queryByText('Old chore')).toBeNull();
		const group = screen.getByTestId('inactive-group');
		await fireEvent.click(within(group).getByRole('button', { name: /Inactive/ }));
		expect(within(group).getByText('Old chore')).toBeTruthy();
	});

	it('completes a row at once (optimistic) and keeps the e2e labels', async () => {
		const gate = Promise.withResolvers<void>();
		const update = vi.fn(async () => {
			await gate.promise;
			return { ok: false as const, status: 500, error: 'later' };
		});
		renderScreen(fakeApi({ update }));
		const today = screen.getByTestId('column-today');
		const checks = within(today).getAllByRole('button', { name: 'Complete task' });
		await fireEvent.click(checks[1]);
		expect(within(today).getAllByRole('button', { name: 'Mark incomplete' }).length).toBe(2);
		gate.resolve();
	});

	it('enters select mode and shows the bulk bar (#346)', async () => {
		renderScreen();
		await fireEvent.click(screen.getByRole('button', { name: 'Select' }));
		const box = screen.getByRole('checkbox', { name: 'Select Sign the permission slip' });
		await fireEvent.click(box);
		const bar = screen.getByRole('region', { name: 'Bulk actions' });
		expect(within(bar).getByText('1 selected')).toBeTruthy();
		expect(within(bar).getByRole('button', { name: '✓ Done' })).toBeTruthy();
	});

	it("starts focus on the web from the row's play button (#347)", async () => {
		const startFocusSession = vi.fn(async () => ({
			ok: true as const,
			data: {
				session: {
					id: 's1',
					taskId: 't1',
					startedAt: new Date().toISOString(),
					endedAt: null,
					source: 'phone',
					absorbedAt: null,
					createdAt: new Date().toISOString()
				}
			}
		}));
		renderScreen(fakeApi({ startFocusSession }));
		const today = screen.getByTestId('column-today');
		await fireEvent.click(within(today).getAllByRole('button', { name: 'Start focus' })[1]);
		expect(startFocusSession).toHaveBeenCalledWith('t1', expect.any(String));
		expect(await within(today).findByRole('button', { name: 'Stop focus' })).toBeTruthy();
	});
});
