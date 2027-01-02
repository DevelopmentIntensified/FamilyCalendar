import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/svelte';
import { memoryToasts } from '$lib/kernel/client/toasts.svelte';
import TaskListsPanel from './TaskListsPanel.svelte';
import { TaskListsState } from '../tasks.lists.state.svelte';
import type { TasksApi } from '../tasks.api';

afterEach(cleanup);

function panel() {
	const api = { listLists: vi.fn(async () => ({ ok: true as const, data: { lists: [] } })) };
	const state = new TaskListsState({
		api: api as unknown as TasksApi,
		toasts: memoryToasts(),
		refresh: async () => {}
	});
	state.loading = false;
	render(TaskListsPanel, { state, tasks: [] });
}

describe('TaskListsPanel', () => {
	it('shows the New list form even when the viewer has no lists yet', () => {
		panel();
		expect(screen.getByTestId('task-lists')).toBeTruthy();
		expect(screen.getByLabelText('New list')).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Add list' })).toBeTruthy();
		expect(screen.getByText(/No lists yet/)).toBeTruthy();
	});
});
