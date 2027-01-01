/**
 * budget browser client — one typed call per `/api/budget` route. No state,
 * no toasts: `BudgetState` owns those. Doc: ./README.md#public-interface
 */
import { createApiClient, type ApiResult } from '$lib/kernel/client/apiClient';
import type { BudgetBillView, BudgetConnectionView } from './budget.contract';

export function createBudgetApi(client = createApiClient()) {
	return {
		connect: (
			baseUrl: string,
			token: string | null
		): Promise<ApiResult<{ connection: BudgetConnectionView }>> =>
			client.request('PUT', '/api/budget', { baseUrl, token }),
		disconnect: (): Promise<ApiResult<{ success: true }>> =>
			client.request('DELETE', '/api/budget'),
		bills: (): Promise<ApiResult<{ bills: BudgetBillView[] }>> =>
			client.request('GET', '/api/budget/bills?includePaid=true'),
		markPaid: (id: string): Promise<ApiResult<{ bill: BudgetBillView; alreadyPaid: boolean }>> =>
			client.request('POST', `/api/budget/bills/${encodeURIComponent(id)}/paid`, {})
	};
}

export type BudgetApi = ReturnType<typeof createBudgetApi>;
