/**
 * Budget tables: `budget_connections` (035), one row per person who linked
 * their Budget (Ledger) app's bills API. The token is sealed at rest.
 *
 * Doc: src/lib/kernel/README.md#database
 */
import { pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { users } from './identity.tables.server';

export const budgetConnections = pgTable('budget_connections', {
	userId: text('user_id')
		.primaryKey()
		.references(() => users.id, { onDelete: 'cascade' }),
	baseUrl: text('base_url').notNull(),
	tokenCiphertext: text('token_ciphertext').notNull(),
	lastOkAt: timestamp('last_ok_at', { withTimezone: true, mode: 'string' }),
	createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
});

export type BudgetConnectionRow = typeof budgetConnections.$inferSelect;
