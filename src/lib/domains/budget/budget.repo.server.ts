/**
 * budget repo: the one `budget_connections` row per person. No rule here.
 *
 * Doc: ./README.md#invariants
 */
import { eq } from 'drizzle-orm';
import type { Db } from '$lib/kernel/db/database.server';
import { budgetConnections, type BudgetConnectionRow } from '$lib/kernel/db/tables.server';

export async function findBudgetConnection(
	db: Db,
	userId: string
): Promise<BudgetConnectionRow | null> {
	const [row] = await db
		.select()
		.from(budgetConnections)
		.where(eq(budgetConnections.userId, userId));
	return row ?? null;
}

export async function upsertBudgetConnection(
	db: Db,
	values: {
		readonly userId: string;
		readonly baseUrl: string;
		readonly tokenCiphertext: string;
		readonly now: string;
	}
): Promise<void> {
	await db
		.insert(budgetConnections)
		.values({
			userId: values.userId,
			baseUrl: values.baseUrl,
			tokenCiphertext: values.tokenCiphertext,
			lastOkAt: values.now
		})
		.onConflictDoUpdate({
			target: budgetConnections.userId,
			set: {
				baseUrl: values.baseUrl,
				tokenCiphertext: values.tokenCiphertext,
				lastOkAt: values.now
			}
		});
}

export async function markBudgetOk(db: Db, userId: string, now: string): Promise<void> {
	await db
		.update(budgetConnections)
		.set({ lastOkAt: now })
		.where(eq(budgetConnections.userId, userId));
}

export async function deleteBudgetConnection(db: Db, userId: string): Promise<void> {
	await db.delete(budgetConnections).where(eq(budgetConnections.userId, userId));
}
