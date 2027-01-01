/**
 * budget rules: the bill as Budget sends it, its id (`ruleId:yyyy-MM`), the
 * address check, the date window a set of bill ids needs, and the screen's
 * three groups (overdue, coming up, paid).
 *
 * Doc: ./README.md#invariants
 */

/** One bill occurrence as Budget's bills API answers it. */
export type BudgetBill = {
	readonly id: string;
	readonly title: string;
	readonly amount: number;
	readonly dueDate: string;
	readonly category: string;
	readonly manual: boolean;
	readonly paid: boolean;
	readonly paidOn: string | null;
	readonly paidAmount: number | null;
	readonly overdue: boolean;
};

/** A Budget bill id is `${ruleId}:${yyyy-MM}`; null for anything else. */
export function parseBillId(
	id: string
): { readonly ruleId: string; readonly month: string } | null {
	const match = /^(.+):(\d{4})-(0[1-9]|1[0-2])$/.exec(id);
	return match ? { ruleId: match[1], month: `${match[2]}-${match[3]}` } : null;
}

/** The whole-number cents of a Budget amount (`79.5` -> 7950). */
export function amountCentsOf(amount: number): number {
	return Math.round(amount * 100);
}

/**
 * The Budget address, as an origin plus path: https only (http for a local dev
 * server when [allowHttp]), no credentials, no query, no trailing slash.
 */
export function normalizeBudgetUrl(raw: string, allowHttp: boolean): string | null {
	let url: URL;
	try {
		url = new URL(raw.trim());
	} catch {
		return null;
	}
	if (url.protocol !== 'https:' && !(allowHttp && url.protocol === 'http:')) return null;
	if (url.username || url.password) return null;
	return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}

/** A Budget token looks like `lbt_…`. */
export function looksLikeBudgetToken(token: string): boolean {
	return /^lbt_\S{8,}$/.test(token.trim());
}

/**
 * The first and last day (yyyy-MM-dd) covering every month in `ids`, or null
 * when none parses. Budget caps a window at 400 days; a wider set is split by
 * the caller.
 */
export function windowForBillIds(ids: readonly string[]): { from: string; to: string } | null {
	const months = ids
		.map((id) => parseBillId(id)?.month)
		.filter((month): month is string => month !== undefined)
		.sort();
	if (months.length === 0) return null;
	const first = months[0];
	const last = months[months.length - 1];
	const [y, m] = last.split('-').map(Number);
	const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
	return { from: `${first}-01`, to: `${last}-${String(lastDay).padStart(2, '0')}` };
}

export type BillGroups<T extends BudgetBill = BudgetBill> = {
	readonly overdue: readonly T[];
	readonly upcoming: readonly T[];
	readonly paid: readonly T[];
};

/** Overdue (soonest first), coming up (soonest first) and paid (latest first). */
export function groupBills<T extends BudgetBill>(bills: readonly T[]): BillGroups<T> {
	const byDue = (a: T, b: T) => a.dueDate.localeCompare(b.dueDate);
	return {
		overdue: bills.filter((b) => !b.paid && b.overdue).sort(byDue),
		upcoming: bills.filter((b) => !b.paid && !b.overdue).sort(byDue),
		paid: bills.filter((b) => b.paid).sort((a, b) => byDue(b, a))
	};
}

/** Total owed, in cents, across unpaid bills. */
export function unpaidCents(bills: readonly BudgetBill[]): number {
	return bills.filter((b) => !b.paid).reduce((sum, b) => sum + amountCentsOf(b.amount), 0);
}
