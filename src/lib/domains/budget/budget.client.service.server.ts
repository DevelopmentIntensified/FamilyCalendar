/**
 * budget client: the token sealed at rest and a small client over `ctx.http`
 * for Budget's bills API (`/api/integrations/bills`, Bearer `lbt_…`).
 *
 * Doc: ./README.md#public-interface
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import type { Ctx } from '$lib/kernel/ctx/ctx.server';
import { BUDGET_COPY, BudgetBillsPage, BudgetPaidReply } from './budget.contract';
import { amountCentsOf } from './budget.rules';
import type { BudgetBillView } from './budget.contract';

const REQUEST_TIMEOUT_MS = 15_000;

function tokenKey(ctx: Ctx): Buffer {
	return createHash('sha256').update(`budget-token:${ctx.config.sessionSecret}`).digest();
}

export function sealBudgetToken(ctx: Ctx, token: string): string {
	const iv = randomBytes(12);
	const cipher = createCipheriv('aes-256-gcm', tokenKey(ctx), iv);
	const body = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
	return [
		'v1',
		iv.toString('base64url'),
		cipher.getAuthTag().toString('base64url'),
		body.toString('base64url')
	].join('.');
}

/** Null when the stored token no longer opens (the session secret changed). */
export function openBudgetToken(ctx: Ctx, sealed: string): string | null {
	const [version, iv, tag, body] = sealed.split('.');
	if (version !== 'v1' || !iv || !tag || !body) return null;
	try {
		const decipher = createDecipheriv('aes-256-gcm', tokenKey(ctx), Buffer.from(iv, 'base64url'));
		decipher.setAuthTag(Buffer.from(tag, 'base64url'));
		return Buffer.concat([
			decipher.update(Buffer.from(body, 'base64url')),
			decipher.final()
		]).toString('utf8');
	} catch {
		return null;
	}
}

export type BudgetProblem =
	| 'tokenRefused'
	| 'unreachable'
	| 'notBudget'
	| 'billNotFound'
	| 'busy'
	| 'rateLimited';

export class BudgetError extends Error {
	constructor(readonly problem: BudgetProblem) {
		super(BUDGET_COPY[problem]);
	}
}

function viewOf<T extends { amount: number }>(bill: T): T & { amountCents: number } {
	return { ...bill, amountCents: amountCentsOf(bill.amount) };
}

export interface BudgetClient {
	/** Bills in a window (yyyy-MM-dd, inclusive). Throws a BudgetError for every way Budget can refuse. */
	readonly bills: (input: {
		readonly from?: string;
		readonly to?: string;
		readonly today?: string;
		readonly includePaid?: boolean;
	}) => Promise<BudgetBillView[]>;
	readonly markPaid: (
		id: string,
		body: { readonly amount?: number; readonly paidOn?: string }
	) => Promise<{ bill: BudgetBillView; alreadyPaid: boolean }>;
}

export function budgetClient(ctx: Ctx, baseUrl: string, token: string): BudgetClient {
	async function send(method: 'GET' | 'POST', path: string, body?: unknown) {
		let response;
		try {
			response = await ctx.http.request({
				url: `${baseUrl}/api/integrations${path}`,
				method,
				headers: {
					Authorization: `Bearer ${token}`,
					Accept: 'application/json',
					'User-Agent': ctx.config.userAgent,
					...(body === undefined ? {} : { 'Content-Type': 'application/json' })
				},
				...(body === undefined ? {} : { body: JSON.stringify(body) }),
				timeoutMs: REQUEST_TIMEOUT_MS
			});
		} catch {
			throw new BudgetError('unreachable');
		}
		if (response.status === 401 || response.status === 403) throw new BudgetError('tokenRefused');
		if (response.status === 429) throw new BudgetError('rateLimited');
		return response;
	}

	return {
		async bills(input) {
			const query = new URLSearchParams();
			if (input.from) query.set('from', input.from);
			if (input.to) query.set('to', input.to);
			if (input.today) query.set('today', input.today);
			if (input.includePaid) query.set('includePaid', 'true');
			const qs = query.toString();
			const response = await send('GET', `/bills${qs ? `?${qs}` : ''}`);
			if (response.status < 200 || response.status >= 300) throw new BudgetError('notBudget');
			let parsed;
			try {
				parsed = BudgetBillsPage.safeParse(JSON.parse(response.body));
			} catch {
				throw new BudgetError('notBudget');
			}
			if (!parsed.success) throw new BudgetError('notBudget');
			return parsed.data.bills.map(viewOf);
		},
		async markPaid(id, body) {
			const response = await send('POST', `/bills/${encodeURIComponent(id)}/paid`, body);
			if (response.status === 404 || response.status === 409) {
				throw new BudgetError(response.body.includes('conflict') ? 'busy' : 'billNotFound');
			}
			if (response.status < 200 || response.status >= 300) throw new BudgetError('notBudget');
			let parsed;
			try {
				parsed = BudgetPaidReply.safeParse(JSON.parse(response.body));
			} catch {
				throw new BudgetError('notBudget');
			}
			if (!parsed.success) throw new BudgetError('notBudget');
			return { bill: viewOf(parsed.data.bill), alreadyPaid: parsed.data.alreadyPaid };
		}
	};
}
