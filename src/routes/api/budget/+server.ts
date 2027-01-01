/** Budget connection (034): GET status, PUT connect, DELETE disconnect. */
import {
	connectBudgetEndpoint,
	disconnectBudgetEndpoint,
	getBudgetEndpoint
} from '$lib/domains/budget/index.server';

export const GET = getBudgetEndpoint.handler;
export const PUT = connectBudgetEndpoint.handler;
export const DELETE = disconnectBudgetEndpoint.handler;
