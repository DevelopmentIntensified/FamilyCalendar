/**
 * Links tables: `entity_links`, the one generic join between a Task and an
 * Event, Bill or Grocery Item (030). The ends are polymorphic, so the rows have
 * no foreign key to them; the migration's delete triggers clear a row when
 * either side is deleted. A pair is unordered and stored in canonical order.
 *
 * Doc: src/lib/kernel/README.md#database
 */
import { boolean, index, pgTable, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { systemIds } from '../../ids/ids';
import { users } from './identity.tables.server';

export const entityLinks = pgTable(
	'entity_links',
	{
		id: text('id')
			.notNull()
			.primaryKey()
			.$defaultFn(() => systemIds.id()),
		aKind: text('a_kind').notNull(),
		aId: text('a_id').notNull(),
		bKind: text('b_kind').notNull(),
		bId: text('b_id').notNull(),
		// A Task <-> Event link whose Task due date follows the Event start (033).
		followDate: boolean('follow_date').notNull().default(false),
		createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
		createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
			.defaultNow()
			.notNull()
	},
	(table) => ({
		pairUq: uniqueIndex('entity_links_pair_uq').on(table.aKind, table.aId, table.bKind, table.bId),
		bIdx: index('entity_links_b_idx').on(table.bKind, table.bId)
	})
);

export type EntityLinkRow = typeof entityLinks.$inferSelect;
export type NewEntityLinkRow = typeof entityLinks.$inferInsert;
