/** Ask Budget to mark one bill paid. */
import { markBudgetBillPaidEndpoint } from '$lib/domains/budget/index.server';

export const POST = markBudgetBillPaidEndpoint.handler;
