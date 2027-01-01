import { describe, expect, it } from 'vitest';
import {
	amountCentsOf,
	groupBills,
	looksLikeBudgetToken,
	normalizeBudgetUrl,
	parseBillId,
	unpaidCents,
	windowForBillIds,
	type BudgetBill
} from './budget.rules';

const bill = (over: Partial<BudgetBill>): BudgetBill => ({
	id: 'rent:2027-01',
	title: 'Rent',
	amount: 1200,
	dueDate: '2027-01-01',
	category: 'Housing',
	manual: false,
	paid: false,
	paidOn: null,
	paidAmount: null,
	overdue: false,
	...over
});

describe('parseBillId', () => {
	it('splits a rule id that itself contains colons', () => {
		expect(parseBillId('rec:abc:2027-01')).toEqual({ ruleId: 'rec:abc', month: '2027-01' });
		expect(parseBillId('rent')).toBeNull();
		expect(parseBillId('rent:2027-13')).toBeNull();
	});
});

describe('amounts and addresses', () => {
	it('rounds to whole cents', () => {
		expect(amountCentsOf(79.5)).toBe(7950);
		expect(amountCentsOf(0.1 + 0.2)).toBe(30);
	});
	it('accepts https only, without credentials, and trims the slash', () => {
		expect(normalizeBudgetUrl(' https://budget.example.com/ ', false)).toBe(
			'https://budget.example.com'
		);
		expect(normalizeBudgetUrl('http://budget.example.com', false)).toBeNull();
		expect(normalizeBudgetUrl('http://localhost:3000', true)).toBe('http://localhost:3000');
		expect(normalizeBudgetUrl('https://u:p@budget.example.com', false)).toBeNull();
		expect(normalizeBudgetUrl('nope', true)).toBeNull();
	});
	it('knows a token by its prefix', () => {
		expect(looksLikeBudgetToken('lbt_abcdefghij')).toBe(true);
		expect(looksLikeBudgetToken('fp_abcdefghij')).toBe(false);
	});
});

describe('windowForBillIds', () => {
	it('covers every month named, to the end of the last one', () => {
		expect(windowForBillIds(['a:2027-02', 'b:2027-01'])).toEqual({
			from: '2027-01-01',
			to: '2027-02-28'
		});
		expect(windowForBillIds(['x'])).toBeNull();
	});
});

describe('groupBills', () => {
	it('splits overdue, upcoming and paid, each in order', () => {
		const groups = groupBills([
			bill({ id: 'a:2027-03', dueDate: '2027-03-01' }),
			bill({ id: 'b:2027-01', dueDate: '2027-01-05', overdue: true }),
			bill({ id: 'c:2027-02', dueDate: '2027-02-01' }),
			bill({ id: 'd:2026-12', dueDate: '2026-12-01', paid: true }),
			bill({ id: 'e:2026-11', dueDate: '2026-11-01', paid: true })
		]);
		expect(groups.overdue.map((b) => b.id)).toEqual(['b:2027-01']);
		expect(groups.upcoming.map((b) => b.id)).toEqual(['c:2027-02', 'a:2027-03']);
		expect(groups.paid.map((b) => b.id)).toEqual(['d:2026-12', 'e:2026-11']);
	});
	it('totals only what is unpaid', () => {
		expect(unpaidCents([bill({ amount: 10.5 }), bill({ amount: 5, paid: true })])).toBe(1050);
	});
});
