/**
 * budget contract: request shapes and wire rows for `/api/budget`, the copy a
 * refusal gets, and the shape Budget's own API must answer with.
 *
 * Doc: ./README.md#invariants
 */
import { z } from '$lib/kernel/validation/validators';

export const BUDGET_COPY = {
	needsAddress: 'Enter your Budget address, like https://budget.example.com.',
	needsToken: 'Paste a token from Budget (Settings, Connected apps). It starts with lbt_.',
	tokenRefused:
		'Budget did not accept that token. Make a new one in Budget (Settings, Connected apps) and paste it here.',
	unreachable: 'Could not reach Budget at that address. Check it opens in your browser.',
	notBudget: 'That address did not answer like Budget. Use the address you open Budget at.',
	notConnected: 'Budget is not connected yet.',
	needsNewToken: 'The saved Budget token stopped working. Paste a new one.',
	billNotFound: 'Budget has no such bill, or it was skipped.',
	busy: 'Budget was busy saving. Try again in a moment.',
	rateLimited: 'Budget is rate limiting requests. Try again in a minute.'
} as const;

export const BudgetConnectBody = z.object({
	baseUrl: z.string({ error: BUDGET_COPY.needsAddress }),
	token: z.string().optional().nullable()
});
export type BudgetConnectBody = z.infer<typeof BudgetConnectBody>;

export const BudgetBillsQuery = z.object({
	includePaid: z.string().optional(),
	from: z.string().optional(),
	to: z.string().optional()
});
export type BudgetBillsQuery = z.infer<typeof BudgetBillsQuery>;

export const BudgetBillParams = z.object({ id: z.string() });

export const BudgetPaidBody = z.object({
	amount: z.number().positive().optional(),
	paidOn: z.string().optional()
});
export type BudgetPaidBody = z.infer<typeof BudgetPaidBody>;

/** Budget's `GET /api/integrations/bills` answer. Unknown fields are ignored. */
export const BudgetBillWire = z.object({
	id: z.string(),
	title: z.string(),
	amount: z.number(),
	dueDate: z.string(),
	category: z.string().optional().default(''),
	manual: z.boolean().optional().default(false),
	paid: z.boolean().optional().default(false),
	paidOn: z.string().nullable().optional().default(null),
	paidAmount: z.number().nullable().optional().default(null),
	overdue: z.boolean().optional().default(false)
});
export const BudgetBillsPage = z.object({ bills: z.array(BudgetBillWire) });
export const BudgetPaidReply = z.object({
	bill: BudgetBillWire,
	alreadyPaid: z.boolean().optional().default(false)
});

export type BudgetConnectionView = {
	readonly connected: boolean;
	readonly baseUrl: string | null;
	readonly lastOkAt: string | null;
	/** The saved token no longer opens (the server secret changed): paste a new one. */
	readonly needsNewToken: boolean;
};

/** A bill as this app's wire draws it: Budget's fields plus whole cents. */
export type BudgetBillView = z.infer<typeof BudgetBillWire> & { amountCents: number };
