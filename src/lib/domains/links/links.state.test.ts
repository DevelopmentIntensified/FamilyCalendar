import { describe, expect, it, vi } from 'vitest';
import type { LinksApi } from './links.api';
import type { LinkWire } from './links.contract';
import { LinksState, pickerKindsFor } from './links.state.svelte';

const wire = (
	id: string,
	kind: LinkWire['other']['kind'],
	otherId: string,
	title: string
): LinkWire => ({
	id,
	other: { kind, id: otherId, title, at: null, done: false, amountCents: null },
	followDate: false
});

function fakeApi(overrides: Partial<LinksApi> = {}): LinksApi {
	return {
		list: vi.fn(async () => ({
			ok: true as const,
			data: { links: [wire('l1', 'event', 'e1', 'Party')] }
		})),
		add: vi.fn(async (_a, b) => ({
			ok: true as const,
			data: { link: wire('l2', b.kind, b.id, 'New') }
		})),
		remove: vi.fn(async () => ({ ok: true as const, data: { success: true as const } })),
		taskCandidates: vi.fn(async () => ({
			ok: true as const,
			data: [{ id: 't1', title: 'Cake', hint: null }]
		})),
		eventCandidates: vi.fn(async () => ({
			ok: true as const,
			data: [
				{ id: 'e1', title: 'Party', hint: null },
				{ id: 'e2', title: 'Dentist', hint: null }
			]
		})),
		groceryCandidates: vi.fn(async () => ({ ok: true as const, data: [] })),
		...overrides
	} as LinksApi;
}

describe('pickerKindsFor', () => {
	it('offers events and shopping for a Task, Tasks for everything else', () => {
		expect(pickerKindsFor('task')).toEqual(['event', 'grocery_item', 'bill']);
		expect(pickerKindsFor('event')).toEqual(['task']);
	});
});

describe('LinksState', () => {
	it('loads links, hides already-linked candidates, adds and removes', async () => {
		const api = fakeApi();
		const state = new LinksState({ api, self: { kind: 'task', id: 't1' } });
		await state.load();
		expect(state.links).toHaveLength(1);

		await state.chooseKind('event');
		expect(state.available.map((c) => c.id)).toEqual(['e2']);
		state.pickId = 'e2';
		await state.add();
		expect(api.add).toHaveBeenCalledWith({ kind: 'task', id: 't1' }, { kind: 'event', id: 'e2' });
		expect(state.links.map((l) => l.id)).toEqual(['l1', 'l2']);

		await state.remove('l1');
		expect(state.links.map((l) => l.id)).toEqual(['l2']);
	});

	it('rolls a failed remove back and shows the error', async () => {
		const api = fakeApi({
			remove: vi.fn(async () => ({ ok: false as const, status: 404, error: 'Link not found' }))
		});
		const state = new LinksState({ api, self: { kind: 'task', id: 't1' } });
		await state.load();
		await state.remove('l1');
		expect(state.links).toHaveLength(1);
		expect(state.error).toBe('Link not found');
	});

	it('caches candidates per kind', async () => {
		const api = fakeApi();
		const state = new LinksState({ api, self: { kind: 'task', id: 't1' } });
		await state.chooseKind('event');
		await state.chooseKind('grocery_item');
		await state.chooseKind('event');
		expect(api.eventCandidates).toHaveBeenCalledTimes(1);
	});
});
