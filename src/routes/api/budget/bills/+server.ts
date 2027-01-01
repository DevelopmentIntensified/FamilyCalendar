/** Bills straight from the person's Budget app. */
import { listBudgetBillsEndpoint } from '$lib/domains/budget/index.server';

export const GET = listBudgetBillsEndpoint.handler;
