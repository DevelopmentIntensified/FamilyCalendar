import { describe, expect, it, vi } from 'vitest';
import type { BudgetApi } from './budget.api';
import type { BudgetBillView } from './budget.contract';
import { BudgetState } from './budget.state.svelte';

const bill = (id: string, extra: Partial<BudgetBillView> = {}): BudgetBillView => ({
	id,
	title: id,
	amount: 10,
	amountCents: 1000,
	dueDate: '2027-01-05',
	category: '',
	manual: false,
	paid: false,
	paidOn: null,
	paidAmount: null,
	overdue: false,
	...extra
});
const toasts = { success: vi.fn(), error: vi.fn(), info: vi.fn() };
const off = { connected: false, baseUrl: null, lastOkAt: null, needsNewToken: false };

describe('BudgetState', () => {
	it('connects, clears the token field and loads the bills', async () => {
		const api = {
			connect: vi.fn(async () => ({
				ok: true as const,
				data: { connection: { ...off, connected: true, baseUrl: 'https://b.example.com' } }
			})),
			bills: vi.fn(async () => ({ ok: true as const, data: { bills: [bill('a:2027-01')] } }))
		} as unknown as BudgetApi;
		const state = new BudgetState(api, toasts, off);
		state.address = 'https://b.example.com';
		state.token = 'lbt_abcdefghij';
		await state.connect();
		expect(state.token).toBe('');
		expect(state.bills).toHaveLength(1);
		expect(state.connection.connected).toBe(true);
	});

	it('marks paid at once and puts it back when Budget refuses', async () => {
		const api = {
			markPaid: vi.fn(async () => ({ ok: false as const, status: 409, error: 'skipped' }))
		} as unknown as BudgetApi;
		const state = new BudgetState(api, toasts, { ...off, connected: true });
		state.bills = [bill('a:2027-01')];
		await state.markPaid('a:2027-01');
		expect(state.bills[0].paid).toBe(false);
		expect(toasts.error).toHaveBeenCalledWith('skipped');
	});
});
