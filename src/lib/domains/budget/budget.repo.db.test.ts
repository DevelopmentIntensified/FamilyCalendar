/** budget repo against real Postgres. Doc: ./README.md#how-to-test */
import { describe, expect } from 'vitest';
import { seedUser } from '$lib/kernel/testing/seedRows.server';
import { rollbackTest } from '$lib/kernel/testing/testDb.server';
import {
	deleteBudgetConnection,
	findBudgetConnection,
	markBudgetOk,
	upsertBudgetConnection
} from './budget.repo.server';

describe('budget repo', () => {
	rollbackTest('keeps one connection per person, updates it and deletes it', async (db) => {
		const mia = await seedUser(db);
		const eve = await seedUser(db);
		expect(await findBudgetConnection(db, mia.id)).toBeNull();
		await upsertBudgetConnection(db, {
			userId: mia.id,
			baseUrl: 'https://a.example.com',
			tokenCiphertext: 'x'
		});
		await upsertBudgetConnection(db, {
			userId: mia.id,
			baseUrl: 'https://b.example.com',
			tokenCiphertext: 'y'
		});
		await markBudgetOk(db, mia.id, '2027-01-01T00:00:00.000Z');
		const row = await findBudgetConnection(db, mia.id);
		expect(row).toMatchObject({ baseUrl: 'https://b.example.com', tokenCiphertext: 'y' });
		expect(row?.lastOkAt).toBeTruthy();
		expect(await findBudgetConnection(db, eve.id)).toBeNull();
		await deleteBudgetConnection(db, mia.id);
		expect(await findBudgetConnection(db, mia.id)).toBeNull();
	});
});
