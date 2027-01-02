/**
 * The Linked block: chips render with their titles, unlink calls the api, and
 * the picker hides what is already linked. Doc: ../README.md#how-to-test
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import type { LinksApi } from '../links.api';
import LinkedItems from './LinkedItems.svelte';

afterEach(cleanup);

function api(): LinksApi {
	return {
		list: vi.fn(async () => ({
			ok: true as const,
			data: {
				links: [
					{
						id: 'l1',
						other: {
							kind: 'event' as const,
							id: 'e1',
							title: 'Birthday',
							at: null,
							done: false,
							amountCents: null
						}
					}
				]
			}
		})),
		add: vi.fn(),
		remove: vi.fn(async () => ({ ok: true as const, data: { success: true as const } })),
		taskCandidates: vi.fn(),
		eventCandidates: vi.fn(async () => ({
			ok: true as const,
			data: [
				{ id: 'e1', title: 'Birthday', hint: null },
				{ id: 'e2', title: 'Dentist', hint: null }
			]
		})),
		groceryCandidates: vi.fn(async () => ({ ok: true as const, data: [] }))
	} as unknown as LinksApi;
}

describe('LinkedItems', () => {
	it('shows a chip, unlinks it and offers only unlinked events', async () => {
		const fake = api();
		render(LinkedItems, { kind: 'task', id: 't1', api: fake });
		expect(await screen.findByText('Birthday')).toBeTruthy();

		await fireEvent.click(screen.getByText('+ Link…'));
		await waitFor(() => expect(fake.eventCandidates).toHaveBeenCalled());
		await fireEvent.focus(await screen.findByRole('combobox'));
		const options = await screen.findAllByRole('option');
		expect(options.map((o) => o.textContent)).toContain('Dentist ');
		expect(options.map((o) => o.textContent)).not.toContain('Birthday');

		await fireEvent.click(screen.getByLabelText('Unlink Birthday'));
		expect(fake.remove).toHaveBeenCalledWith('l1');
	});
});
