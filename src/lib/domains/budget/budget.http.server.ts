/**
 * budget http: `/api/budget` (status, connect, disconnect), `/api/budget/bills`
 * and `/api/budget/bills/[id]/paid`. Signed-in people only; the token goes in
 * and never comes back. Auth mode, statuses and bodies only.
 *
 * Doc: ./README.md#public-interface
 */
import { endpoint, ok } from '$lib/kernel/http/endpoint.server';
import { pageLoad } from '$lib/kernel/http/pageHandlers.server';
import {
	BudgetBillParams,
	BudgetBillsQuery,
	BudgetConnectBody,
	BudgetPaidBody
} from './budget.contract';
import {
	connectBudget,
	disconnectBudget,
	getBudgetConnection,
	listBudgetBills,
	markBudgetBillPaid
} from './budget.service.server';

/** `GET /api/budget` -> `{connection}`. */
export const getBudgetEndpoint = endpoint({
	auth: 'user',
	handle: async ({ ctx, actor }) => ok({ connection: await getBudgetConnection(ctx, actor) })
});

/** `PUT /api/budget {baseUrl, token?}` -> `{connection}`. */
export const connectBudgetEndpoint = endpoint({
	auth: 'user',
	body: BudgetConnectBody,
	handle: async ({ ctx, actor, body }) => ok({ connection: await connectBudget(ctx, actor, body) })
});

/** `DELETE /api/budget`. */
export const disconnectBudgetEndpoint = endpoint({
	auth: 'user',
	handle: async ({ ctx, actor }) => {
		await disconnectBudget(ctx, actor);
		return ok({ success: true });
	}
});

/** `GET /api/budget/bills?includePaid=true&from=&to=` -> `{bills}` straight from Budget. */
export const listBudgetBillsEndpoint = endpoint({
	auth: 'user',
	query: BudgetBillsQuery,
	handle: async ({ ctx, actor, query }) =>
		ok({
			bills: await listBudgetBills(ctx, actor, {
				includePaid: query.includePaid === 'true',
				from: query.from,
				to: query.to
			})
		})
});

/** `POST /api/budget/bills/[id]/paid {amount?, paidOn?}` -> `{bill, alreadyPaid}`. */
export const markBudgetBillPaidEndpoint = endpoint({
	auth: 'user',
	params: BudgetBillParams,
	body: BudgetPaidBody,
	bodyMode: 'lenient',
	handle: async ({ ctx, actor, params, body }) =>
		ok(await markBudgetBillPaid(ctx, actor, { id: params.id, body }))
});

/** `/calendar/bills` page load: only the connection; the bills load in the browser so a slow Budget never blocks the page. */
export const budgetPageLoad = pageLoad({
	auth: 'user',
	handle: async ({ ctx, actor }) => ({ connection: await getBudgetConnection(ctx, actor) })
});
