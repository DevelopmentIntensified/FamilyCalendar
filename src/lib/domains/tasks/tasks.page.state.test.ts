import { describe, it, expect, vi } from 'vitest';
import { memoryToasts } from '$lib/kernel/client/toasts.svelte';
import type { Scheduler } from '$lib/kernel/time/scheduler';
import type { TasksApi } from './tasks.api';
import { TasksPageState } from './tasks.page.state.svelte';
import type { TaskEditDraft } from './tasks.editor.rules';
import type { TaskPageRow, TaskWithTagsWire } from './tasks.contract';
import { buildTaskCategory, buildTaskRow, buildTaskSections } from './tasks.ui.fixtures';

const NOW = new Date(2026, 8, 15, 12, 0, 0, 0);
const AT = '2026-09-01T10:00:00.000Z';

/** The `PUT` answer's row: the wire row the state reads back off a mutation. */
function wireTask(overrides: Partial<TaskWithTagsWire> = {}): TaskWithTagsWire {
	return {
		id: 't1',
		title: 'Mow the yard',
		notes: null,
		dueDate: null,
		completedAt: null,
		archivedAt: null,
		recurrenceFrequency: null,
		recurrenceInterval: null,
		completionCount: 0,
		assignedTo: null,
		assignmentStatus: 'none',
		priority: 'normal',
		visibility: 'private',
		userId: 'u1',
		familyId: null,
		eventId: null,
		focusMinutes: null,
		focusStartedAt: null,
		category: null,
		createdAt: AT,
		tags: [],
		...overrides
	};
}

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
		listLists: unexpected,
		createList: unexpected,
		updateList: unexpected,
		deleteList: unexpected,
		setListDone: unexpected,
		archiveList: unexpected,
		focusCommand: unexpected,
		listUnabsorbedSessions: unexpected,
		startFocusSession: unexpected,
		endFocusSession: unexpected,
		...overrides
	};
}

function manualScheduler() {
	const queue: { fn: () => void; ms: number; cancelled: boolean }[] = [];
	const schedule: Scheduler = (fn, ms) => {
		const entry = { fn, ms, cancelled: false };
		queue.push(entry);
		return () => {
			entry.cancelled = true;
		};
	};
	return { queue, schedule };
}

function memoryStorage() {
	const data = new Map<string, string>();
	return {
		data,
		getItem: (key: string) => data.get(key) ?? null,
		setItem: (key: string, value: string) => void data.set(key, value),
		removeItem: (key: string) => void data.delete(key)
	};
}

type Row = Partial<TaskPageRow> & { id: string };

function buildState(options: {
	rows?: readonly Row[];
	api?: TasksApi;
	memberRows?: readonly TaskPageRow[];
	categories?: { id: string; name: string }[];
	storage?: ReturnType<typeof memoryStorage>;
	schedule?: Scheduler;
	refresh?: () => Promise<void>;
	recentCompletions?: readonly { taskId: string; completedAt: string }[];
	pendingAssignments?: readonly TaskPageRow[];
	requestedByMe?: readonly TaskPageRow[];
}) {
	const toasts = memoryToasts();
	const refresh = options.refresh ?? vi.fn(async () => {});
	const state = new TasksPageState({
		api: options.api ?? fakeApi(),
		toasts,
		refresh,
		sections: {
			...buildTaskSections({
				myTasks: (options.rows ?? [{ id: 't1' }]).map((row) => buildTaskRow(row)),
				pendingAssignments: options.pendingAssignments ?? options.memberRows ?? [],
				requestedByMe: options.requestedByMe ?? options.memberRows ?? []
			})
		},
		recentCompletions: options.recentCompletions,
		categories: options.categories ?? [],
		roster: [],
		currentUserId: 'u1',
		clock: () => NOW,
		schedule: options.schedule,
		storage: options.storage
	});
	return { state, toasts, refresh };
}

describe('TasksPageState — completion', () => {
	it('flips the row at once, then re-reads and toasts', async () => {
		const gate = Promise.withResolvers<void>();
		const api = fakeApi({
			update: vi.fn(async () => {
				await gate.promise;
				return {
					ok: true as const,
					data: {
						success: true as const,
						task: {
							...buildTaskRow({ id: 't1' }),
							archivedAt: null,
							dueDate: null,
							completedAt: AT,
							focusStartedAt: null,
							createdAt: AT
						}
					}
				};
			})
		});
		const { state, toasts, refresh } = buildState({ api, rows: [{ id: 't1' }] });
		expect(state.openTasks).toHaveLength(1);
		const done = state.toggle('t1');
		expect(state.openTasks).toHaveLength(0);
		expect(state.completedTasks).toHaveLength(1);
		gate.resolve();
		await done;
		expect(state.openTasks).toHaveLength(1);
		expect(refresh).toHaveBeenCalledOnce();
		expect(toasts.items).toMatchObject([{ kind: 'success', text: '"Wash the car" marked done.' }]);
	});

	it('toasts as soon as the server confirms — not after the slow re-read', async () => {
		const reread = Promise.withResolvers<void>();
		const refresh = vi.fn(() => reread.promise);
		const { state, toasts } = buildState({
			rows: [{ id: 't1' }],
			refresh,
			api: fakeApi({
				update: vi.fn(async () => ({
					ok: true as const,
					data: { success: true as const, task: wireTask({ title: 'Wash the car' }) }
				}))
			})
		});
		const done = state.toggle('t1');
		await vi.waitFor(() => expect(refresh).toHaveBeenCalledOnce());
		expect(toasts.items).toMatchObject([{ kind: 'success', text: '"Wash the car" marked done.' }]);
		reread.resolve();
		await done;
	});

	it('confirms un-checking a task with its own toast', async () => {
		const { state, toasts } = buildState({
			rows: [{ id: 't1', completedAt: AT } as Row],
			api: fakeApi({
				update: vi.fn(async () => ({
					ok: true as const,
					data: { success: true as const, task: wireTask({ title: 'Wash the car' }) }
				}))
			})
		});
		expect(state.completedTasks).toHaveLength(1);
		await state.toggle('t1');
		expect(toasts.items).toEqual([{ kind: 'success', text: '"Wash the car" marked not done.' }]);
	});

	it('rolls the flip back and explains when the server refuses', async () => {
		const api = fakeApi({
			update: vi.fn(async () => ({ ok: false as const, status: 403, error: 'Not yours' }))
		});
		const { state, toasts, refresh } = buildState({ api, rows: [{ id: 't1' }] });
		await state.toggle('t1');
		expect(state.openTasks).toHaveLength(1);
		expect(state.error).toBe('Not yours');
		expect(toasts.items).toEqual([]);
		expect(refresh).not.toHaveBeenCalled();
	});

	it('keeps the optimistic row when the network never answered', async () => {
		const api = fakeApi({
			update: vi.fn(async () => ({
				ok: false as const,
				status: 0,
				error: 'Network problem. Try again.'
			}))
		});
		const { state } = buildState({ api, rows: [{ id: 't1' }] });
		await state.toggle('t1');
		expect(state.openTasks).toHaveLength(0);
		expect(state.error).toBe('');
	});

	it('celebrates a recurring completion and offers an Undo that rewinds', async () => {
		const updated = {
			...buildTaskRow({
				id: 't1',
				recurrenceFrequency: 'weekly',
				recurrenceInterval: 1,
				dueDate: '2026-09-19T23:59:00.000Z'
			}),
			archivedAt: null,
			completedAt: null,
			focusStartedAt: null,
			createdAt: AT
		};
		const update = vi
			.fn<TasksApi['update']>()
			.mockResolvedValueOnce({ ok: true, data: { success: true, task: updated } })
			.mockResolvedValueOnce({ ok: true, data: { success: true, task: updated } });
		const { state, toasts, refresh } = buildState({
			api: fakeApi({ update }),
			rows: [{ id: 't1', recurrenceFrequency: 'weekly', dueDate: '2026-09-15T23:59:00.000Z' }]
		});
		await state.toggle('t1');
		const completeToast = toasts.items[0];
		expect(completeToast?.kind).toBe('success');
		expect(completeToast?.text).toContain('counts toward your streak');
		expect(completeToast?.action?.label).toBe('Undo');
		completeToast?.action?.run();
		await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
		expect(update.mock.calls[1]?.[1]).toEqual({
			undoComplete: true,
			previousDueDate: '2026-09-15T23:59:00.000Z'
		});
		expect(toasts.items.at(-1)).toEqual({
			kind: 'success',
			text: '↩️ Undone — back to the previous occurrence.'
		});
	});
});

describe('TasksPageState — skip', () => {
	it('toasts the skip copy, never counted', async () => {
		const updated = {
			...buildTaskRow({ id: 't1', recurrenceFrequency: 'weekly' }),
			archivedAt: null,
			focusStartedAt: null,
			createdAt: AT
		};
		const { state, toasts } = buildState({
			api: fakeApi({
				update: vi.fn(async () => ({
					ok: true as const,
					data: { success: true as const, task: updated }
				}))
			}),
			rows: [{ id: 't1', recurrenceFrequency: 'weekly' }]
		});
		await state.skip('t1');
		expect(toasts.items[0]?.text).toMatch(
			/^Skipped this occurrence — not counted toward your streak\./
		);
	});
});

describe('TasksPageState — focus (#347: the web times focus itself)', () => {
	const session = (
		overrides: Partial<{
			id: string;
			taskId: string;
			startedAt: string;
			endedAt: string | null;
		}> = {}
	) => ({
		id: 's1',
		taskId: 't1',
		startedAt: NOW.toISOString(),
		endedAt: null,
		source: 'phone',
		absorbedAt: null,
		createdAt: NOW.toISOString(),
		...overrides
	});

	it('starts a focus session here — no desktop needed — and the row stays focusing after the re-read', async () => {
		const startFocusSession = vi.fn(async () => ({
			ok: true as const,
			data: { session: session() }
		}));
		const { state, toasts, refresh } = buildState({
			api: fakeApi({ startFocusSession }),
			rows: [{ id: 't1', title: 'Read' }]
		});
		await state.toggleFocus(state.openTasks[0]);
		expect(startFocusSession).toHaveBeenCalledWith('t1', NOW.toISOString());
		expect(state.allRows[0]?.phoneFocusStartedAt).toBe(NOW.toISOString());
		expect(state.allRows[0]?.phoneFocusSessionId).toBe('s1');
		expect(refresh).toHaveBeenCalledOnce();
		expect(toasts.items[0]?.text).toBe('Focusing on "Read" — tap stop when you are done.');
	});

	it('stops the running session with its id and the time', async () => {
		const endFocusSession = vi.fn(async () => ({
			ok: true as const,
			data: { session: session({ endedAt: NOW.toISOString() }) }
		}));
		const { state, toasts } = buildState({
			api: fakeApi({ endFocusSession }),
			rows: [{ id: 't1', title: 'Read', phoneFocusStartedAt: AT, phoneFocusSessionId: 's9' }]
		});
		await state.toggleFocus(state.openTasks[0]);
		expect(endFocusSession).toHaveBeenCalledWith('s9', NOW.toISOString());
		expect(state.allRows[0]?.phoneFocusStartedAt).toBeNull();
		expect(toasts.items[0]?.text).toBe('Stopped focus on "Read".');
	});

	it('stops the other running task first: one session at a time', async () => {
		const calls: string[] = [];
		const endFocusSession = vi.fn(async (id: string) => {
			calls.push(`end ${id}`);
			return { ok: true as const, data: { session: session({ id, endedAt: NOW.toISOString() }) } };
		});
		const startFocusSession = vi.fn(async (taskId: string) => {
			calls.push(`start ${taskId}`);
			return { ok: true as const, data: { session: session({ id: 's2', taskId }) } };
		});
		const { state } = buildState({
			api: fakeApi({ endFocusSession, startFocusSession }),
			rows: [{ id: 'other', phoneFocusStartedAt: AT, phoneFocusSessionId: 's1' }, { id: 't1' }]
		});
		await state.toggleFocus(state.openTasks.find((row) => row.id === 't1')!);
		expect(calls).toEqual(['end s1', 'start t1']);
	});

	it('says the server cannot focus yet on a 404', async () => {
		const { state } = buildState({
			api: fakeApi({
				startFocusSession: vi.fn(async () => ({
					ok: false as const,
					status: 404,
					error: 'Not found'
				}))
			}),
			rows: [{ id: 't1' }]
		});
		await state.toggleFocus(state.openTasks[0]);
		expect(state.error).toBe("This server can't start focus yet.");
	});

	it('still asks the desktop on request, and the settle re-reads', async () => {
		const { queue, schedule } = manualScheduler();
		const focusCommand = vi.fn(async () => ({ ok: true as const, data: undefined }));
		const { state, toasts, refresh } = buildState({
			api: fakeApi({ focusCommand }),
			rows: [{ id: 't1' }],
			schedule
		});
		await state.focusOnDesktop(state.openTasks[0]);
		expect(focusCommand).toHaveBeenCalledWith('start', 't1');
		expect(toasts.items[0]?.text).toBe('Asked TaskFocus to start focus.');
		expect(state.allRows[0]?.focusStartedAt).toBe(NOW.toISOString());
		expect(queue[0]?.ms).toBe(4_000);
		queue[0]?.fn();
		await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
	});

	it('a tap on a desktop-focused row sends the desktop stop', async () => {
		const focusCommand = vi.fn(async () => ({ ok: true as const, data: undefined }));
		const { state, toasts } = buildState({
			api: fakeApi({ focusCommand }),
			rows: [{ id: 't1', focusStartedAt: NOW.toISOString() }]
		});
		await state.toggleFocus(state.openTasks[0]);
		expect(focusCommand).toHaveBeenCalledWith('stop', undefined);
		expect(toasts.items[0]?.text).toBe('Asked TaskFocus to stop focus.');
	});
});

describe('TasksPageState — assignments', () => {
	it('accepts with the legacy copy and re-reads', async () => {
		const { state, toasts, refresh } = buildState({
			api: fakeApi({
				update: vi.fn(async () => ({
					ok: true as const,
					data: { success: true as const, task: wireTask() }
				}))
			}),
			rows: [{ id: 't1' }]
		});
		await state.respond({ id: 't9', title: 'Mow' }, true);
		expect(toasts.items[0]?.text).toBe('Accepted "Mow" — it\'s on your list.');
		expect(refresh).toHaveBeenCalledOnce();
	});
});

describe('TasksPageState — delete and clear', () => {
	it('toasts the deleted title', async () => {
		const { state, toasts } = buildState({
			api: fakeApi({
				remove: vi.fn(async () => ({ ok: true as const, data: { success: true as const } }))
			}),
			rows: [{ id: 't1' }]
		});
		await state.remove('t1');
		expect(toasts.items[0]?.text).toBe('Deleted "Wash the car".');
	});

	it('sends exactly one DELETE while the first is in flight', async () => {
		const gate = Promise.withResolvers<void>();
		const clearCompleted = vi.fn(async () => {
			await gate.promise;
			return { ok: true as const, data: { success: true as const } };
		});
		const { state, toasts } = buildState({ api: fakeApi({ clearCompleted }) });
		const first = state.clearCompleted();
		const second = state.clearCompleted();
		expect(state.clearBusy).toBe(true);
		expect(clearCompleted).toHaveBeenCalledTimes(1);
		gate.resolve();
		await Promise.all([first, second]);
		expect(state.clearBusy).toBe(false);
		expect(toasts.items[0]?.text).toBe('Completed tasks cleared — fresh start.');
	});
});

describe('TasksPageState — categories', () => {
	it('renames optimistically and rolls back with a toast', async () => {
		const { state, toasts } = buildState({
			api: fakeApi({
				renameCategory: vi.fn(async () => ({
					ok: false as const,
					status: 409,
					error: 'A category with that name already exists'
				}))
			}),
			categories: [buildTaskCategory('c1', 'School')]
		});
		await state.renameCategory('c1', 'Work');
		expect(state.categories).toEqual([{ id: 'c1', name: 'School' }]);
		expect(state.error).toBe('A category with that name already exists');
		expect(toasts.items[0]?.text).toBe(
			'Couldn\'t rename "School": A category with that name already exists'
		);
	});

	it('drops a deleted category at once and keeps it gone on a 404', async () => {
		const { state } = buildState({
			api: fakeApi({
				removeCategory: vi.fn(async () => ({ ok: false as const, status: 404, error: 'not found' }))
			}),
			categories: [buildTaskCategory('c1', 'School'), buildTaskCategory('c2', 'Home')]
		});
		await state.removeCategory('c1');
		expect(state.categories).toEqual([{ id: 'c2', name: 'Home' }]);
	});
});

describe('TasksPageState — editor', () => {
	const draft: TaskEditDraft = {
		title: 'Mow the yard',
		notes: '',
		tags: '',
		due: '',
		freq: '',
		interval: 1,
		assignedTo: '',
		priority: 'normal',
		visibility: 'private',
		category: ''
	};

	it('closes on success and names the saved title', async () => {
		const { state, toasts } = buildState({
			api: fakeApi({
				update: vi.fn(async () => ({
					ok: true as const,
					data: { success: true as const, task: wireTask({ title: 'Mow the yard' }) }
				}))
			}),
			rows: [{ id: 't1' }]
		});
		state.openEditor(state.openTasks[0]);
		await state.saveEdit(draft);
		expect(state.editing).toBeNull();
		expect(toasts.items[0]?.text).toBe('Saved "Mow the yard".');
	});

	it('keeps the sheet open and explains a refusal', async () => {
		const { state, toasts } = buildState({
			api: fakeApi({
				update: vi.fn(async () => ({ ok: false as const, status: 403, error: 'Not allowed' }))
			}),
			rows: [{ id: 't1' }]
		});
		state.openEditor(state.openTasks[0]);
		await state.saveEdit(draft);
		expect(state.editing).not.toBeNull();
		expect(state.error).toBe('Not allowed');
		expect(toasts.items[0]?.text).toBe('Couldn\'t save "Mow the yard" — Not allowed');
	});
});

describe('TasksPageState — filters and preferences', () => {
	it('applies chip, tag, search and owner view', () => {
		const { state } = buildState({
			rows: [
				{ id: 'a', title: 'Wash the car', tags: ['outside'] },
				{
					id: 'b',
					title: 'Mow the lawn',
					tags: ['outside'],
					assignedTo: 'u1',
					assignmentStatus: 'accepted'
				},
				{ id: 'c', title: 'Empty the bin', tags: ['inside'] }
			]
		});
		state.setChip('private');
		expect(state.matched.map((row) => row.id)).toEqual(['a', 'b', 'c']);
		state.setTagFilter('out');
		expect(state.matched.map((row) => row.id)).toEqual(['a', 'b']);
		state.setSearchQuery('mow');
		expect(state.matched.map((row) => row.id)).toEqual(['b']);
		state.setView('mine');
		expect(state.matched.map((row) => row.id)).toEqual(['b']);
	});

	it('persists the sort key and the tag filter', () => {
		const storage = memoryStorage();
		const first = buildState({ rows: [{ id: 'a' }], storage });
		first.state.setSortBy('title');
		first.state.setTagFilter('gro');
		const second = buildState({ rows: [{ id: 'a' }], storage });
		expect(second.state.sortBy).toBe('title');
		expect(second.state.tagFilter).toBe('gro');
	});
});

describe('TasksPageState — one Done concept', () => {
	const CHECKED = new Date(2026, 8, 14, 18, 0, 0, 0).toISOString();
	const rows = [
		{ id: 'open', title: 'Wash the car' },
		{ id: 'done', title: 'File taxes', completedAt: new Date(2026, 8, 14, 9).toISOString() },
		{
			id: 'weekly',
			title: 'Water plants',
			recurrenceFrequency: 'weekly',
			recurrenceInterval: 1,
			dueDate: new Date(2026, 8, 21, 23, 59).toISOString()
		}
	];

	it('a recurring check-off this week shows under Done, and the counts agree with the rows', () => {
		const { state } = buildState({
			rows,
			recentCompletions: [{ taskId: 'weekly', completedAt: CHECKED }]
		});
		state.setTimeFilter('done');
		expect(state.rows.map((row) => row.id).sort()).toEqual(['done', 'weekly']);
		expect(state.counts.done).toBe(2);
		expect(state.completedThisWeek).toBe(2);
		// The next occurrence still sits in Up next.
		state.setTimeFilter('upnext');
		expect(state.rows.map((row) => row.id).sort()).toEqual(['open', 'weekly']);
		expect(state.counts.upnext).toBe(2);
	});

	it('an owner view never zeroes the time counts', () => {
		const { state } = buildState({ rows });
		state.setView('created');
		expect(state.counts).toEqual({ all: 3, overdue: 0, today: 0, upnext: 2, done: 1 });
	});

	it('a re-read adopts the new check-offs', () => {
		const { state } = buildState({ rows });
		state.setTimeFilter('done');
		expect(state.rows.map((row) => row.id)).toEqual(['done']);
		state.syncSections(
			buildTaskSections({ myTasks: rows.map((row) => buildTaskRow(row)) }),
			[],
			[{ taskId: 'weekly', completedAt: CHECKED }]
		);
		expect(state.rows.map((row) => row.id).sort()).toEqual(['done', 'weekly']);
	});
});

describe('TasksPageState — Assignments card', () => {
	it('drops self-assignments and counts only pending handoffs as waiting', () => {
		const { state } = buildState({
			rows: [],
			pendingAssignments: [
				buildTaskRow({
					id: 'inbox',
					userId: 'u-dad',
					assignedTo: 'u1',
					assignmentStatus: 'pending'
				})
			],
			requestedByMe: [
				buildTaskRow({ id: 'self', userId: 'u1', assignedTo: 'u1', assignmentStatus: 'accepted' }),
				buildTaskRow({
					id: 'sent',
					userId: 'u1',
					assignedTo: 'u-sam',
					assignmentStatus: 'accepted'
				})
			]
		});
		expect(state.assignments.toAccept.map((row) => row.id)).toEqual(['inbox']);
		expect(state.assignments.askedFor.map((row) => row.id)).toEqual(['sent']);
		expect(state.assignments.waiting).toBe(1);
	});
});

const dayIso = (offset: number) => new Date(2026, 8, 15 + offset, 23, 59, 0, 0).toISOString();

describe('TasksPageState — the C filters (#344, #348)', () => {
	const rows: Row[] = [
		{
			id: 'late',
			dueDate: dayIso(-2),
			category: 'School',
			assignedTo: 'u2',
			assignmentStatus: 'accepted'
		},
		{ id: 'today', dueDate: dayIso(0), category: 'Home' },
		{ id: 'tomorrow', dueDate: dayIso(1), category: 'school' },
		{ id: 'far', dueDate: dayIso(12) },
		{ id: 'none' }
	];

	it('filters by due', () => {
		const { state } = buildState({ rows });
		state.setDueFilter('overdue');
		expect(state.matched.map((row) => row.id)).toEqual(['late']);
		state.setDueFilter('week');
		expect(state.matched.map((row) => row.id)).toEqual(['today', 'tomorrow']);
		state.setDueFilter('none');
		expect(state.matched.map((row) => row.id)).toEqual(['none']);
		expect(state.anyFilterActive).toBe(true);
	});

	it('filters by category, case-insensitively', () => {
		const { state } = buildState({ rows });
		state.setCategoryFilter('School');
		expect(state.matched.map((row) => row.id)).toEqual(['late', 'tomorrow']);
		expect(state.anyFilterActive).toBe(true);
	});

	it('filters by family member; picking one clears the owner view and back', () => {
		const { state } = buildState({ rows });
		state.setView('created');
		state.setMember('u2');
		expect(state.view).toBe('any');
		expect(state.matched.map((row) => row.id)).toEqual(['late']);
		state.setView('mine');
		expect(state.member).toBeNull();
	});

	it('resets every filter at once', () => {
		const { state } = buildState({ rows });
		state.setDueFilter('today');
		state.setCategoryFilter('Home');
		state.setMember('u2');
		state.setSearchQuery('x');
		state.setTagFilter('y');
		state.setChip('public');
		state.setTimeFilter('done');
		state.resetFilters();
		expect(state.anyFilterActive).toBe(false);
		expect(state.matched).toHaveLength(5);
	});

	it('summarises the panel filters and clears one summary chip at a time (tidy-up)', () => {
		const { state } = buildState({ rows });
		expect(state.filterSummary).toEqual([]);
		state.setCategoryFilter('Home');
		state.setDueFilter('week');
		state.setChip('public');
		state.setMember('u2');
		expect(state.filterSummary.map((chip) => chip.key)).toEqual(['category', 'due', 'scope']);
		state.clearFilter('category');
		expect(state.categoryFilter).toBe('all');
		state.clearFilter('due');
		expect(state.dueFilter).toBe('any');
		state.clearFilter('scope');
		expect(state.chip).toBe('all');
		state.setSearchQuery('milk');
		state.setTagFilter('gro');
		state.clearFilter('search');
		state.clearFilter('tag');
		expect(state.filterSummary).toEqual([]);
		expect(state.member).toBe('u2');
	});

	it('lays the shown rows into prototype A columns and a Top 3', () => {
		const { state } = buildState({ rows });
		expect(state.columns.map((column) => column.items.map((row) => row.id))).toEqual([
			['late', 'today'],
			['tomorrow'],
			['far', 'none']
		]);
		expect(state.topThree.map((row) => row.id)).toEqual(['late', 'today', 'tomorrow']);
	});
});

describe('TasksPageState — one-off completion undo (prototype toast)', () => {
	it('offers Undo on a one-off completion that toggles it back', async () => {
		const update = vi.fn(async () => ({
			ok: true as const,
			data: { success: true as const, task: wireTask({ title: 'Wash the car' }) }
		}));
		const { state, toasts } = buildState({ api: fakeApi({ update }), rows: [{ id: 't1' }] });
		await state.toggle('t1');
		const toast = toasts.items[0] as { text: string; action?: { label: string; run: () => void } };
		expect(toast.text).toBe('"Wash the car" marked done.');
		expect(toast.action?.label).toBe('Undo');
		toast.action?.run();
		await vi.waitFor(() => expect(update).toHaveBeenCalledTimes(2));
		expect(update).toHaveBeenLastCalledWith('t1', { toggleComplete: true });
	});
});

describe('TasksPageState — inactive (#345)', () => {
	it('parks a task at once, PUTs inactive, toasts with Undo, then re-reads', async () => {
		const gate = Promise.withResolvers<void>();
		const update = vi.fn(async () => {
			await gate.promise;
			return {
				ok: true as const,
				data: { success: true as const, task: wireTask({ inactive: true }) }
			};
		});
		const { state, toasts, refresh } = buildState({
			api: fakeApi({ update }),
			rows: [{ id: 't1', title: 'Mow' }]
		});
		const done = state.setInactive('t1', true);
		expect(state.allRows[0].inactive).toBe(true);
		gate.resolve();
		await done;
		expect(update).toHaveBeenCalledWith('t1', { inactive: true });
		expect(refresh).toHaveBeenCalledOnce();
		expect(toasts.items[0]).toMatchObject({
			kind: 'success',
			text: '"Mow" set inactive — it stays below your active tasks.',
			action: { label: 'Undo' }
		});
	});

	it('rolls back and explains when refused', async () => {
		const update = vi.fn(async () => ({ ok: false as const, status: 403, error: 'Not yours' }));
		const { state } = buildState({ api: fakeApi({ update }), rows: [{ id: 't1' }] });
		await state.setInactive('t1', true);
		expect(state.allRows[0].inactive).toBeFalsy();
		expect(state.error).toBe('Not yours');
	});

	it('reactivates with its own toast', async () => {
		const update = vi.fn(async () => ({
			ok: true as const,
			data: { success: true as const, task: wireTask() }
		}));
		const { state, toasts } = buildState({
			api: fakeApi({ update }),
			rows: [{ id: 't1', title: 'Mow', inactive: true }]
		});
		await state.setInactive('t1', false);
		expect(toasts.items[0]).toMatchObject({ text: '"Mow" is active again.' });
	});
});

describe('TasksPageState — multi-select (#346)', () => {
	const okUpdate = () =>
		vi.fn(async () => ({ ok: true as const, data: { success: true as const, task: wireTask() } }));

	it('enters select mode, toggles ids, selects every shown row and clears', () => {
		const { state } = buildState({
			rows: [{ id: 'a' }, { id: 'b' }, { id: 'c', completedAt: AT }]
		});
		state.toggleSelected('a');
		expect(state.selecting).toBe(true);
		expect(state.selectedIds).toEqual(['a']);
		state.toggleSelected('a');
		expect(state.selectedIds).toEqual([]);
		state.selectAllShown();
		expect(state.selectedIds).toEqual(['a', 'b', 'c']);
		state.exitSelect();
		expect(state.selecting).toBe(false);
		expect(state.selectedIds).toEqual([]);
	});

	it('patches every selected task with one PUT each, toasts the count and re-reads once', async () => {
		const update = okUpdate();
		const { state, toasts, refresh } = buildState({
			api: fakeApi({ update }),
			rows: [{ id: 'a' }, { id: 'b' }]
		});
		state.toggleSelected('a');
		state.toggleSelected('b');
		await state.bulkPatch({ priority: 'high' }, 'Set priority to High');
		expect(update).toHaveBeenCalledWith('a', { priority: 'high' });
		expect(update).toHaveBeenCalledWith('b', { priority: 'high' });
		expect(refresh).toHaveBeenCalledOnce();
		expect(toasts.items).toEqual([{ kind: 'success', text: 'Set priority to High — 2 tasks.' }]);
		expect(state.selecting).toBe(false);
	});

	it('names the ones that failed and keeps them selected', async () => {
		const update = vi.fn(async (id: string) =>
			id === 'b'
				? { ok: false as const, status: 403, error: 'Not yours' }
				: { ok: true as const, data: { success: true as const, task: wireTask() } }
		);
		const { state, toasts } = buildState({
			api: fakeApi({ update: update as unknown as TasksApi['update'] }),
			rows: [
				{ id: 'a', title: 'Mow' },
				{ id: 'b', title: 'Rake' }
			]
		});
		state.toggleSelected('a');
		state.toggleSelected('b');
		await state.bulkPatch({ inactive: true }, 'Set inactive');
		expect(toasts.items).toEqual([
			{ kind: 'error', text: 'Set inactive — 1 of 2 done; failed: Rake.' }
		]);
		expect(state.selectedIds).toEqual(['b']);
	});

	it('completes only the open selected tasks and flips them at once', async () => {
		const gate = Promise.withResolvers<void>();
		const update = vi.fn(async () => {
			await gate.promise;
			return { ok: true as const, data: { success: true as const, task: wireTask() } };
		});
		const { state } = buildState({
			api: fakeApi({ update }),
			rows: [{ id: 'a' }, { id: 'b', completedAt: AT }]
		});
		state.toggleSelected('a');
		state.toggleSelected('b');
		const done = state.bulkComplete();
		expect(state.openTasks).toHaveLength(0);
		gate.resolve();
		await done;
		expect(update).toHaveBeenCalledTimes(1);
		expect(update).toHaveBeenCalledWith('a', { toggleComplete: true });
	});

	it('deletes every selected task', async () => {
		const remove = vi.fn(async () => ({ ok: true as const, data: { success: true as const } }));
		const { state, toasts } = buildState({
			api: fakeApi({ remove }),
			rows: [{ id: 'a' }, { id: 'b' }]
		});
		state.toggleSelected('a');
		state.toggleSelected('b');
		await state.bulkDelete();
		expect(remove).toHaveBeenCalledTimes(2);
		expect(toasts.items).toEqual([{ kind: 'success', text: 'Deleted 2 tasks.' }]);
	});
});

describe('TasksPageState — the optimistic flip shows on the row', () => {
	it('stamps completedAt on the row while the toggle is in flight', async () => {
		const gate = Promise.withResolvers<void>();
		const update = vi.fn(async () => {
			await gate.promise;
			return { ok: false as const, status: 500, error: 'nope' };
		});
		const { state } = buildState({ api: fakeApi({ update }), rows: [{ id: 't1' }] });
		const done = state.toggle('t1');
		expect(state.allRows[0].completedAt).toBe(NOW.toISOString());
		gate.resolve();
		await done;
		expect(state.allRows[0].completedAt).toBeNull();
	});
});
