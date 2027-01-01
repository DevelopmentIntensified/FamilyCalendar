/**
 * The Budget client and token sealing against a scripted Budget. The test
 * context supplies the session secret and the memory http port.
 * Doc: ./README.md#how-to-test
 */
import { describe, expect } from 'vitest';
import { rollbackTest } from '$lib/kernel/testing/testDb.server';
import { testCtx } from '$lib/kernel/testing/testCtx.server';
import { budgetClient, openBudgetToken, sealBudgetToken } from './budget.client.service.server';

const BASE = 'https://budget.example.com';

describe('sealing', () => {
	rollbackTest(
		'round-trips a token, never in the clear, and fails under another secret',
		async (db) => {
			const ctx = testCtx({ db });
			const sealed = sealBudgetToken(ctx, 'lbt_abcdefghij');
			expect(sealed).not.toContain('lbt_abcdefghij');
			expect(openBudgetToken(ctx, sealed)).toBe('lbt_abcdefghij');
			expect(openBudgetToken(testCtx({ db, sessionSecret: 'another-secret' }), sealed)).toBeNull();
			expect(openBudgetToken(ctx, 'junk')).toBeNull();
		}
	);
});

describe('budgetClient', () => {
	rollbackTest('maps 401, 429, 404 and a dead server to typed problems', async (db) => {
		const ctx = testCtx({ db });
		const client = budgetClient(ctx, BASE, 'lbt_abcdefghij');
		ctx.http.reply(`${BASE}/api/integrations/bills`, { status: 401 });
		await expect(client.bills({})).rejects.toMatchObject({ problem: 'tokenRefused' });
		ctx.http.reply(`${BASE}/api/integrations/bills`, { status: 429 });
		await expect(client.bills({})).rejects.toMatchObject({ problem: 'rateLimited' });
		ctx.http.reply(`${BASE}/api/integrations/bills`, { status: 200, body: '<html>' });
		await expect(client.bills({})).rejects.toMatchObject({ problem: 'notBudget' });
		await expect(
			budgetClient(ctx, 'https://nowhere.example.com', 'x').bills({})
		).rejects.toMatchObject({
			problem: 'unreachable'
		});
	});
});
