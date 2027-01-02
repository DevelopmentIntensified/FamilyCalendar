import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/svelte';
import SearchPicker from './SearchPicker.svelte';

afterEach(cleanup);

const items = [
	{ id: 'a', label: 'Research Paper: Outline' },
	{ id: 'b', label: 'Launch survey' },
	{ id: 'c', label: 'Read: Erickson: Chapter 24' }
];

describe('SearchPicker', () => {
	it('filters as you type and picks a suggestion', async () => {
		const onpick = vi.fn();
		render(SearchPicker, { items, label: 'Find a task', onpick });
		const box = screen.getByRole('combobox', { name: 'Find a task' });
		await fireEvent.focus(box);
		await fireEvent.input(box, { target: { value: 'surv' } });

		expect(screen.queryByText('Research Paper: Outline')).toBeNull();
		await fireEvent.click(screen.getByText('Launch survey'));
		expect(onpick).toHaveBeenCalledWith('b');
	});

	it('offers Create for text nothing matches, and Enter creates it', async () => {
		const oncreate = vi.fn();
		render(SearchPicker, {
			items,
			label: 'Find a task',
			onpick: vi.fn(),
			oncreate,
			createLabel: (text: string) => `Add “${text}” as a new task`
		});
		const box = screen.getByRole('combobox');
		await fireEvent.focus(box);
		await fireEvent.input(box, { target: { value: 'Buy balloons' } });

		expect(screen.getByText('Add “Buy balloons” as a new task')).toBeTruthy();
		await fireEvent.keyDown(box, { key: 'Enter' });
		expect(oncreate).toHaveBeenCalledWith('Buy balloons');
	});

	it('does not offer Create when an item has exactly that name', async () => {
		render(SearchPicker, { items, label: 'x', onpick: vi.fn(), oncreate: vi.fn() });
		const box = screen.getByRole('combobox');
		await fireEvent.focus(box);
		await fireEvent.input(box, { target: { value: 'launch survey' } });
		expect(screen.queryByText(/Create/)).toBeNull();
	});
});
