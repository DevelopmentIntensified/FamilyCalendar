/**
 * budget services against real Postgres with a scripted Budget: connect
 * (address and token checked first, sealed at rest), read bills, mark one paid,
 * and the id lookup another module uses. Every test runs in `rollbackTest`.
 *
 * Doc: ./README.md#how-to-test
 */
import { describe, expect } from 'vitest';
import { actorFromUser } from '$lib/kernel/ctx/actor';
import { budgetConnections } from '$lib/kernel/db/tables.server';
import { seedUser } from '$lib/kernel/testing/seedRows.server';
import { testCtx } from '$lib/kernel/testing/testCtx.server';
import { rollbackTest } from '$lib/kernel/testing/testDb.server';
import {
	connectBudget,
	disconnectBudget,
	getBudgetBillsByIds,
	getBudgetConnection,
	listBudgetBills,
	markBudgetBillPaid
} from './budget.service.server';

const NOW = '2027-01-10T09:00:00.000Z';
const BASE = 'https://budget.example.com';
const TOKEN = 'lbt_abcdefghijklmnop';

const rent = {
	id: 'rent:2027-01',
	title: 'Rent',
	amount: 1200,
	dueDate: '2027-01-01',
	category: 'Housing',
	manual: false,
	paid: false,
	paidOn: null,
	paidAmount: null,
	overdue: true
};

describe('connectBudget', () => {
	rollbackTest('tries the token first, seals it at rest and never returns it', async (db) => {
		const mia = await seedUser(db);
		const ctx = testCtx({ db, now: NOW });
		ctx.http.reply(`${BASE}/api/integrations/bills`, { body: JSON.stringify({ bills: [rent] }) });

		const view = await connectBudget(ctx, actorFromUser(mia, 'session'), {
			baseUrl: `${BASE}/`,
			token: ` ${TOKEN} `
		});

		expect(view).toMatchObject({ connected: true, baseUrl: BASE, needsNewToken: false });
		expect(JSON.stringify(view)).not.toContain(TOKEN);
		const [row] = await db.select().from(budgetConnections);
		expect(row.tokenCiphertext).not.toContain(TOKEN);
		expect(ctx.http.calls[0].headers).toMatchObject({ Authorization: `Bearer ${TOKEN}` });
	});

	rollbackTest(
		'refuses a bad address, a token that is not lbt_, and a token Budget rejects',
		async (db) => {
			const mia = await seedUser(db);
			const actor = actorFromUser(mia, 'session');
			const ctx = testCtx({ db, now: NOW });
			await expect(
				connectBudget(ctx, actor, { baseUrl: 'nope', token: TOKEN })
			).rejects.toMatchObject({ code: 'invalid' });
			await expect(
				connectBudget(ctx, actor, { baseUrl: BASE, token: 'fp_x' })
			).rejects.toMatchObject({ code: 'invalid' });
			ctx.http.reply(`${BASE}/api/integrations/bills`, { status: 401 });
			await expect(
				connectBudget(ctx, actor, { baseUrl: BASE, token: TOKEN })
			).rejects.toMatchObject({ code: 'invalid' });
			expect((await getBudgetConnection(ctx, actor)).connected).toBe(false);
		}
	);

	rollbackTest(
		'keeps the saved token when only the address changes, and disconnects',
		async (db) => {
			const mia = await seedUser(db);
			const actor = actorFromUser(mia, 'session');
			const ctx = testCtx({ db, now: NOW });
			ctx.http.reply(`${BASE}/api/integrations/bills`, { body: '{"bills":[]}' });
			await connectBudget(ctx, actor, { baseUrl: BASE, token: TOKEN });
			ctx.http.reply('https://b2.example.com/api/integrations/bills', { body: '{"bills":[]}' });
			await connectBudget(ctx, actor, { baseUrl: 'https://b2.example.com' });
			expect(ctx.http.calls.at(-1)?.headers).toMatchObject({ Authorization: `Bearer ${TOKEN}` });
			await disconnectBudget(ctx, actor);
			expect((await getBudgetConnection(ctx, actor)).connected).toBe(false);
		}
	);
});

describe('bills', () => {
	rollbackTest('lists with cents, marks paid, and looks bills up by id', async (db) => {
		const mia = await seedUser(db);
		const actor = actorFromUser(mia, 'session');
		const ctx = testCtx({ db, now: NOW });
		ctx.http.reply(`${BASE}/api/integrations/bills`, { body: '{"bills":[]}' });
		await connectBudget(ctx, actor, { baseUrl: BASE, token: TOKEN });

		ctx.http.reply(`${BASE}/api/integrations/bills?today=2027-01-10`, {
			body: JSON.stringify({ bills: [rent] })
		});
		const bills = await listBudgetBills(ctx, actor);
		expect(bills[0]).toMatchObject({ id: 'rent:2027-01', amountCents: 120000 });

		ctx.http.reply(`${BASE}/api/integrations/bills/rent%3A2027-01/paid`, {
			body: JSON.stringify({ bill: { ...rent, paid: true, overdue: false }, alreadyPaid: false })
		});
		const paid = await markBudgetBillPaid(ctx, actor, { id: 'rent:2027-01', body: {} });
		expect(paid.bill.paid).toBe(true);
		expect(paid.alreadyPaid).toBe(false);

		ctx.http.reply(
			`${BASE}/api/integrations/bills?from=2027-01-01&to=2027-01-31&today=2027-01-10&includePaid=true`,
			{ body: JSON.stringify({ bills: [rent, { ...rent, id: 'gym:2027-01', title: 'Gym' }] }) }
		);
		const found = await getBudgetBillsByIds(ctx, actor, ['rent:2027-01']);
		expect(found.map((b) => b.title)).toEqual(['Rent']);
	});

	rollbackTest(
		'answers empty for a lookup when not connected or Budget is down, and 404s a bad id',
		async (db) => {
			const mia = await seedUser(db);
			const actor = actorFromUser(mia, 'session');
			const ctx = testCtx({ db, now: NOW });
			expect(await getBudgetBillsByIds(ctx, actor, ['rent:2027-01'])).toEqual([]);
			await expect(listBudgetBills(ctx, actor)).rejects.toMatchObject({ code: 'notFound' });
			await expect(markBudgetBillPaid(ctx, actor, { id: 'junk', body: {} })).rejects.toMatchObject({
				code: 'notFound'
			});
		}
	);

	rollbackTest(
		'maps Budget`s 404 to not found and an unreachable Budget to unavailable',
		async (db) => {
			const mia = await seedUser(db);
			const actor = actorFromUser(mia, 'session');
			const ctx = testCtx({ db, now: NOW });
			ctx.http.reply(`${BASE}/api/integrations/bills`, { body: '{"bills":[]}' });
			await connectBudget(ctx, actor, { baseUrl: BASE, token: TOKEN });
			ctx.http.reply(`${BASE}/api/integrations/bills/gone%3A2027-01/paid`, { status: 404 });
			await expect(
				markBudgetBillPaid(ctx, actor, { id: 'gone:2027-01', body: {} })
			).rejects.toMatchObject({ code: 'notFound' });
			// no reply scripted for the list URL: the memory http throws, as an unreachable server would
			await expect(listBudgetBills(ctx, actor)).rejects.toMatchObject({ code: 'unavailable' });
		}
	);
});
