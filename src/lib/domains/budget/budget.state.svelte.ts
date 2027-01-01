/**
 * The bills page's behaviour: connect / disconnect, load the bills, mark one
 * paid (optimistic, rolled back when Budget refuses). The token is typed into
 * a field and cleared as soon as it is sent; it is never shown again.
 *
 * Doc: ./README.md#public-interface
 */
import type { Toasts } from '$lib/kernel/client/toasts.svelte';
import type { BudgetApi } from './budget.api';
import type { BudgetBillView, BudgetConnectionView } from './budget.contract';
import { groupBills, unpaidCents } from './budget.rules';

export class BudgetState {
	connection = $state<BudgetConnectionView>({
		connected: false,
		baseUrl: null,
		lastOkAt: null,
		needsNewToken: false
	});
	bills = $state<BudgetBillView[]>([]);
	loading = $state(false);
	error = $state<string | null>(null);
	address = $state('');
	token = $state('');
	busy = $state(false);

	constructor(
		private readonly api: BudgetApi,
		private readonly toasts: Toasts,
		initial: BudgetConnectionView
	) {
		this.connection = initial;
		this.address = initial.baseUrl ?? '';
	}

	get groups() {
		return groupBills(this.bills);
	}
	get unpaidCents(): number {
		return unpaidCents(this.bills);
	}

	async load(): Promise<void> {
		if (!this.connection.connected) return;
		this.loading = true;
		this.error = null;
		const res = await this.api.bills();
		this.loading = false;
		if (!res.ok) {
			this.error = res.error;
			return;
		}
		this.bills = res.data.bills;
	}

	async connect(): Promise<void> {
		this.busy = true;
		const res = await this.api.connect(this.address, this.token.trim() || null);
		this.busy = false;
		if (!res.ok) {
			this.toasts.error(res.error);
			return;
		}
		this.token = '';
		this.connection = res.data.connection;
		this.toasts.success('Connected to Budget');
		await this.load();
	}

	async disconnect(): Promise<void> {
		const res = await this.api.disconnect();
		if (!res.ok) {
			this.toasts.error(res.error);
			return;
		}
		this.connection = { connected: false, baseUrl: null, lastOkAt: null, needsNewToken: false };
		this.bills = [];
		this.token = '';
	}

	async markPaid(id: string): Promise<void> {
		const before = this.bills;
		this.bills = before.map((b) => (b.id === id ? { ...b, paid: true, overdue: false } : b));
		const res = await this.api.markPaid(id);
		if (!res.ok) {
			this.bills = before;
			this.toasts.error(res.error);
			return;
		}
		this.bills = this.bills.map((b) => (b.id === id ? res.data.bill : b));
	}
}
