import { describe, expect, it, vi } from 'vitest';
import { memoryToasts } from '$lib/kernel/client/toasts.svelte';
import type { TasksApi } from './tasks.api';
import type { TaskBatchWire } from './tasks.contract';
import { TaskListsState } from './tasks.lists.state.svelte';

const STAMP = '2026-03-01T09:00:00.000Z';
const list = (over: Partial<TaskBatchWire> = {}): TaskBatchWire => ({
	id: 'l1',
	title: 'Party prep',
	dueDate: null,
	displayMode: 'single',
	taskIds: ['a', 'b'],
	total: 2,
	done: 0,
	createdAt: STAMP,
	updatedAt: STAMP,
	...over
});
const ok = <T>(data: T) => ({ ok: true as const, data });
const fail = (error: string) => ({ ok: false as const, status: 500, error });

function setup(api: Partial<TasksApi>) {
	const toasts = memoryToasts();
	const refresh = vi.fn(async () => {});
	const state = new TaskListsState({ api: api as TasksApi, toasts, refresh });
	return { state, toasts, refresh };
}

describe('TaskListsState', () => {
	it('loads the lists and stops loading; a failed read keeps the panel usable', async () => {
		const good = setup({ listLists: vi.fn(async () => ok({ lists: [list()] })) });
		await good.state.load();
		expect(good.state.loading).toBe(false);
		expect(good.state.lists).toHaveLength(1);
		expect([...good.state.memberIds]).toEqual(['a', 'b']);

		const bad = setup({ listLists: vi.fn(async () => fail('Check your connection')) });
		await bad.state.load();
		expect(bad.state.loading).toBe(false);
		expect(bad.state.error).toBe('Check your connection');

		const broken = setup({});
		await broken.state.load();
		expect(broken.state.loading).toBe(false);
		expect(broken.state.lists).toEqual([]);
	});

	it('refuses a blank name, and creates with a toast naming the list', async () => {
		const createList = vi.fn(async () => ok({ list: list({ taskIds: [], total: 0 }) }));
		const { state, toasts, refresh } = setup({ createList });

		expect(await state.create({ title: '  ', dueDate: null, taskIds: [] })).toBe(false);
		expect(state.error).toBe('Give the list a name.');
		expect(createList).not.toHaveBeenCalled();

		expect(await state.create({ title: ' Party prep ', dueDate: null, taskIds: [] })).toBe(true);
		expect(createList).toHaveBeenCalledWith({ title: 'Party prep', dueDate: null, taskIds: [] });
		expect(state.lists).toHaveLength(1);
		expect(toasts.items[0].text).toBe('List "Party prep" created.');
		expect(refresh).not.toHaveBeenCalled();
	});

	it('checking the whole list toasts with Undo that reopens it, then re-reads the rows', async () => {
		const setListDone = vi.fn(async (_id: string, done: boolean) =>
			ok({ list: list({ done: done ? 2 : 0 }) })
		);
		const { state, toasts, refresh } = setup({ setListDone });
		state.lists = [list()];

		await state.setDone(state.lists[0], true);

		expect(setListDone).toHaveBeenCalledWith('l1', true);
		expect(state.lists[0].done).toBe(2);
		expect(toasts.items[0].text).toBe('"Party prep" done — 2 tasks checked off.');
		expect(refresh).toHaveBeenCalledTimes(1);

		toasts.items[0].action?.run();
		await vi.waitFor(() => expect(setListDone).toHaveBeenCalledWith('l1', false));
	});

	it('rolls a failed display-mode change and a failed removal back, with the server words', async () => {
		const updateList = vi.fn(async () => fail('Could not save'));
		const { state, toasts } = setup({ updateList });
		state.lists = [list()];

		await state.setMode(state.lists[0], 'expanded');
		expect(state.lists[0].displayMode).toBe('single');
		expect(state.error).toBe('Could not save');
		expect(toasts.items.at(-1)?.kind).toBe('error');

		await state.removeTask(state.lists[0], 'a');
		expect(state.lists[0].taskIds).toEqual(['a', 'b']);
		expect(state.lists[0].total).toBe(2);
	});

	it('archives and deletes a list: it leaves the panel and the page re-reads', async () => {
		const archiveList = vi.fn(async () => ok({ archivedTaskIds: ['a', 'b'] }));
		const deleteList = vi.fn(async () => ok({ success: true as const }));
		const { state, toasts, refresh } = setup({ archiveList, deleteList });
		state.lists = [list(), list({ id: 'l2', title: 'Other' })];

		await state.archive(state.lists[0]);
		expect(state.lists.map((row) => row.id)).toEqual(['l2']);
		expect(toasts.items[0].text).toBe('"Party prep" archived — 2 tasks.');

		await state.remove(state.lists[0]);
		expect(state.lists).toEqual([]);
		expect(toasts.items[1].text).toBe('List "Other" deleted — its tasks stay in the main list.');
		expect(refresh).toHaveBeenCalledTimes(2);
	});

	it('setting a date toasts that the tasks follow it and clearing says they keep their own', async () => {
		const updateList = vi.fn(async (_id: string, body: { dueDate?: string | null }) =>
			ok({ list: list({ dueDate: body.dueDate ?? null }) })
		);
		const { state, toasts } = setup({ updateList });
		state.lists = [list()];

		await state.setDue(state.lists[0], '2026-03-10T12:00:00.000Z');
		expect(toasts.items[0].text).toBe('"Party prep" due date set — 2 tasks follow it.');
		await state.setDue(state.lists[0], null);
		expect(toasts.items[1].text).toBe('"Party prep" date cleared — tasks keep their own dates.');
	});

	it('only lists shown as one row fold their tasks out of the main list', () => {
		const { state } = setup({});
		state.lists = [
			list({ taskIds: ['a', 'b'] }),
			list({ id: 'l2', displayMode: 'expanded', taskIds: ['c'] })
		];
		expect([...state.collapsedIds]).toEqual(['a', 'b']);
		expect([...state.memberIds].sort()).toEqual(['a', 'b', 'c']);
	});

	it('badges each list row with done/total by the list row’s Task id', () => {
		const { state } = setup({});
		state.lists = [list({ taskId: 't-list', done: 1, total: 3 }), list({ id: 'l2' })];
		expect(state.badges).toEqual({ 't-list': '1/3' });
	});
});
