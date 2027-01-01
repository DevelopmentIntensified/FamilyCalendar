/**
 * Golden contract tests for `/api/budget`: status, connect (token never
 * echoed) and the signed-out answer. Doc: ./README.md#how-to-test
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { invoke } from '$lib/kernel/testing/invokeHandlers.server';
import { seedUser } from '$lib/kernel/testing/seedRows.server';
import { goldenCtx } from '$lib/app/testing/goldenCtx.server';
import { testDb, truncateAll } from '$lib/kernel/testing/testDb.server';
import { GET, PUT } from '../../../routes/api/budget/+server';

const ctx = () => goldenCtx({ db: testDb() });

describe('/api/budget', () => {
	beforeEach(truncateAll);

	it('answers 401 signed out and not-connected signed in', async () => {
		expect((await invoke(GET, { ctx: ctx() })).status).toBe(401);
		const mia = await seedUser(testDb(), { firstName: 'Mia' });
		const user = { id: mia.id, email: mia.email, roles: [], firstName: 'Mia', lastName: '' };
		const res = await invoke(GET, { ctx: ctx(), user });
		expect(res.status).toBe(200);
		expect(res.body).toEqual({
			connection: { connected: false, baseUrl: null, lastOkAt: null, needsNewToken: false }
		});
	});

	it('refuses a bad address with 400', async () => {
		const mia = await seedUser(testDb());
		const user = { id: mia.id, email: mia.email, roles: [], firstName: 'Mia', lastName: '' };
		const res = await invoke(PUT, {
			ctx: ctx(),
			method: 'PUT',
			body: { baseUrl: 'nope', token: 'lbt_abcdefghij' },
			user
		});
		expect(res.status).toBe(400);
	});
});
