/**
 * Renders the K-07 toast list (shared shape `ToastItem`) with the legacy card
 * look, a dismiss button that hands the id back to the page's state class, and
 * the legacy action button that runs its callback and then dismisses.
 *
 * Doc: src/lib/kernel/README.md
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/svelte';
import Toaster from './Toaster.svelte';
import { createToasts } from '../client/toasts.svelte.js';
import { manualScheduler } from '$lib/kernel/testing/manualScheduler';

afterEach(cleanup);

const items = [
	{ id: 1, kind: 'success' as const, text: 'Task saved.' },
	{ id: 7, kind: 'error' as const, text: 'Could not save the task.' }
];

describe('Toaster', () => {
	it('mounts the polite live region even with nothing to say', () => {
		render(Toaster, { props: { items: [], ondismiss: vi.fn() } });
		const region = screen.getByTestId('toaster');
		expect(region).toHaveAttribute('aria-live', 'polite');
		expect(region.children).toHaveLength(0);
		// Several screens mount a Toaster at once: not a landmark (axe landmark-unique).
		expect(screen.queryByRole('region')).toBeNull();
	});

	it('lists every item in one polite live region', () => {
		render(Toaster, { props: { items, ondismiss: vi.fn() } });

		const region = screen.getByTestId('toaster');
		expect(region).toHaveAttribute('aria-live', 'polite');
		expect(screen.getByText('Task saved.')).toBeInTheDocument();
		// One live region: no nested role="status" to announce a toast twice.
		expect(screen.queryAllByRole('status')).toHaveLength(0);
		expect(screen.getByText('Could not save the task.')).toBeInTheDocument();
	});

	it('dismisses the item that was clicked, by id', async () => {
		const ondismiss = vi.fn();
		render(Toaster, { props: { items, ondismiss } });

		const dismissButtons = screen.getAllByRole('button', { name: 'Dismiss notification' });
		expect(dismissButtons).toHaveLength(2);
		expect(screen.getAllByTestId('toast-dismiss')).toHaveLength(2);

		await fireEvent.click(dismissButtons[1]);
		expect(ondismiss).toHaveBeenCalledTimes(1);
		expect(ondismiss).toHaveBeenCalledWith(7);
	});

	it('runs an action once and then dismisses that toast', async () => {
		const run = vi.fn();
		const ondismiss = vi.fn();
		render(Toaster, {
			props: {
				items: [{ id: 3, kind: 'info', text: 'Task deleted.', action: { label: 'Undo', run } }],
				ondismiss
			}
		});

		const action = screen.getByTestId('toast-action');
		expect(action).toHaveTextContent('Undo');

		await fireEvent.click(action);
		expect(run).toHaveBeenCalledTimes(1);
		expect(ondismiss).toHaveBeenCalledTimes(1);
		expect(ondismiss).toHaveBeenCalledWith(3);
	});

	it('renders the list kernel/client hands it, action and all', () => {
		// The item type is kernel/client's `ToastItem`, not a local mirror.
		const toasts = createToasts({ schedule: manualScheduler().schedule });
		toasts.success('Task saved.');
		toasts.error('Could not save the task.', { label: 'Retry', run: () => {} });

		render(Toaster, { props: { items: toasts.items, ondismiss: (id) => toasts.dismiss(id) } });

		expect(screen.getByText('Task saved.')).toBeInTheDocument();
		expect(screen.getByTestId('toast-action')).toHaveTextContent('Retry');
	});
});
