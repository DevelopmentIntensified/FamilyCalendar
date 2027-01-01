/**
 * budget services: connect to the person's Budget (Ledger) app, read its
 * bills and mark one paid there.
 *
 * Budget owns the money: a bill lives there (`ruleId:yyyy-MM`) and Family
 * Planz only reads it and asks Budget to mark it paid. The token is tried
 * against Budget before it is saved, stored sealed and never sent back.
 * Budget keeps its own 9 AM reminders, so Family Planz sends none for a bill.
 *
 * Doc: ./README.md#public-interface
 */
import type { Actor } from '$lib/kernel/ctx/actor';
import type { Ctx } from '$lib/kernel/ctx/ctx.server';
import { invalid, notFound, unavailable } from '$lib/kernel/errors/appError';
import {
	BUDGET_COPY,
	type BudgetBillView,
	type BudgetConnectionView,
	type BudgetPaidBody
} from './budget.contract';
import {
	BudgetError,
	budgetClient,
	openBudgetToken,
	sealBudgetToken,
	type BudgetClient
} from './budget.client.service.server';
import {
	deleteBudgetConnection,
	findBudgetConnection,
	markBudgetOk,
	upsertBudgetConnection
} from './budget.repo.server';
import {
	looksLikeBudgetToken,
	normalizeBudgetUrl,
	parseBillId,
	windowForBillIds
} from './budget.rules';

/** Budget's own refusals, in this app's error kinds. */
function asAppError(error: unknown): never {
	if (error instanceof BudgetError) {
		if (error.problem === 'billNotFound') throw notFound(error.message);
		if (error.problem === 'tokenRefused') throw invalid(error.message);
		throw unavailable(error.message);
	}
	throw error;
}

export async function getBudgetConnection(ctx: Ctx, actor: Actor): Promise<BudgetConnectionView> {
	const row = await findBudgetConnection(ctx.db, actor.id);
	if (!row) return { connected: false, baseUrl: null, lastOkAt: null, needsNewToken: false };
	return {
		connected: true,
		baseUrl: row.baseUrl,
		lastOkAt: row.lastOkAt,
		needsNewToken: openBudgetToken(ctx, row.tokenCiphertext) === null
	};
}

/** The client for the actor's saved connection, or the refusal that says why there is none. */
async function clientFor(ctx: Ctx, actor: Actor): Promise<BudgetClient> {
	const row = await findBudgetConnection(ctx.db, actor.id);
	if (!row) throw notFound(BUDGET_COPY.notConnected);
	const token = openBudgetToken(ctx, row.tokenCiphertext);
	if (token === null) throw invalid(BUDGET_COPY.needsNewToken);
	return budgetClient(ctx, row.baseUrl, token);
}

/**
 * Connect (or reconnect). The token is optional when a connection exists (keep
 * the saved one); either way it is tried against Budget before saving, so a
 * wrong address or token is refused here and not on the first visit.
 */
export async function connectBudget(
	ctx: Ctx,
	actor: Actor,
	input: { readonly baseUrl: string; readonly token?: string | null }
): Promise<BudgetConnectionView> {
	const baseUrl = normalizeBudgetUrl(input.baseUrl ?? '', !ctx.config.production);
	if (!baseUrl) throw invalid(BUDGET_COPY.needsAddress);
	const existing = await findBudgetConnection(ctx.db, actor.id);
	const pasted = input.token?.trim() ?? '';
	let token = pasted;
	if (!token && existing) token = openBudgetToken(ctx, existing.tokenCiphertext) ?? '';
	if (!token || (pasted && !looksLikeBudgetToken(pasted))) throw invalid(BUDGET_COPY.needsToken);
	try {
		await budgetClient(ctx, baseUrl, token).bills({});
	} catch (error) {
		asAppError(error);
	}
	await upsertBudgetConnection(ctx.db, {
		userId: actor.id,
		baseUrl,
		tokenCiphertext: sealBudgetToken(ctx, token),
		now: ctx.clock.now().toISOString()
	});
	return await getBudgetConnection(ctx, actor);
}

export async function disconnectBudget(ctx: Ctx, actor: Actor): Promise<void> {
	await deleteBudgetConnection(ctx.db, actor.id);
}

/** The person's own local date, as yyyy-MM-dd, for Budget's `overdue`. */
function todayOf(ctx: Ctx): string {
	return ctx.clock.now().toISOString().slice(0, 10);
}

/** Bills in a window; with no window, Budget's default (a month back to two ahead). */
export async function listBudgetBills(
	ctx: Ctx,
	actor: Actor,
	input: { readonly includePaid?: boolean; readonly from?: string; readonly to?: string } = {}
): Promise<BudgetBillView[]> {
	const client = await clientFor(ctx, actor);
	try {
		const bills = await client.bills({ ...input, today: todayOf(ctx) });
		await markBudgetOk(ctx.db, actor.id, ctx.clock.now().toISOString());
		return bills;
	} catch (error) {
		return asAppError(error);
	}
}

/**
 * The bills with these ids (paid or not), for another module that holds bill
 * ids. Not connected, or Budget unreachable, is an empty answer: a link to a
 * bill just shows nothing until Budget answers.
 */
export async function getBudgetBillsByIds(
	ctx: Ctx,
	actor: Actor,
	ids: readonly string[]
): Promise<BudgetBillView[]> {
	const window = windowForBillIds(ids);
	if (!window) return [];
	try {
		const client = await clientFor(ctx, actor);
		const wanted = new Set(ids);
		return (await client.bills({ ...window, today: todayOf(ctx), includePaid: true })).filter(
			(bill) => wanted.has(bill.id)
		);
	} catch {
		return [];
	}
}

/** Ask Budget to mark a bill paid (idempotent there). */
export async function markBudgetBillPaid(
	ctx: Ctx,
	actor: Actor,
	input: { readonly id: string; readonly body: BudgetPaidBody }
): Promise<{ bill: BudgetBillView; alreadyPaid: boolean }> {
	if (!parseBillId(input.id)) throw notFound(BUDGET_COPY.billNotFound);
	const client = await clientFor(ctx, actor);
	try {
		return await client.markPaid(input.id, input.body);
	} catch (error) {
		return asAppError(error);
	}
}
