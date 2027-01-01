/**
 * links repo: every query over `entity_links`, plus the one read-only look at
 * `bills` (the other end of a Bill link; bills has no code of its own).
 *
 * No authorization and no rule here: the service decides who may link what.
 *
 * Doc: ./README.md#invariants
 */
import { and, eq, inArray, isNull, or } from 'drizzle-orm';
import type { Db } from '$lib/kernel/db/database.server';
import { bills, entityLinks, type BillRow, type EntityLinkRow } from '$lib/kernel/db/tables.server';
import type { LinkPair, LinkRef } from './links.rules';
import { MAX_LINKS_PER_ENTITY } from './links.rules';

function touches(ref: LinkRef) {
	return or(
		and(eq(entityLinks.aKind, ref.kind), eq(entityLinks.aId, ref.id)),
		and(eq(entityLinks.bKind, ref.kind), eq(entityLinks.bId, ref.id))
	);
}

/** Every link row that has `ref` on either side (capped). */
export async function listLinkRowsFor(db: Db, ref: LinkRef): Promise<EntityLinkRow[]> {
	return await db
		.select()
		.from(entityLinks)
		.where(touches(ref))
		.orderBy(entityLinks.createdAt, entityLinks.id)
		.limit(MAX_LINKS_PER_ENTITY);
}

export async function countLinksFor(db: Db, ref: LinkRef): Promise<number> {
	const rows = await db.select({ id: entityLinks.id }).from(entityLinks).where(touches(ref));
	return rows.length;
}

export async function findLinkByPair(db: Db, pair: LinkPair): Promise<EntityLinkRow | null> {
	const [row] = await db
		.select()
		.from(entityLinks)
		.where(
			and(
				eq(entityLinks.aKind, pair.a.kind),
				eq(entityLinks.aId, pair.a.id),
				eq(entityLinks.bKind, pair.b.kind),
				eq(entityLinks.bId, pair.b.id)
			)
		);
	return row ?? null;
}

export async function findLinkById(db: Db, id: string): Promise<EntityLinkRow | null> {
	const [row] = await db.select().from(entityLinks).where(eq(entityLinks.id, id));
	return row ?? null;
}

/** Insert a pair; a concurrent identical insert is a no-op (`null`). */
export async function insertLink(
	db: Db,
	values: { readonly pair: LinkPair; readonly createdBy: string }
): Promise<EntityLinkRow | null> {
	const [row] = await db
		.insert(entityLinks)
		.values({
			aKind: values.pair.a.kind,
			aId: values.pair.a.id,
			bKind: values.pair.b.kind,
			bId: values.pair.b.id,
			createdBy: values.createdBy
		})
		.onConflictDoNothing()
		.returning();
	return row ?? null;
}

export async function setLinkFollowDate(db: Db, id: string, followDate: boolean): Promise<void> {
	await db.update(entityLinks).set({ followDate }).where(eq(entityLinks.id, id));
}

/** The following Task <-> Event link rows of one Event. */
export async function listFollowingLinksOfEvent(db: Db, eventId: string): Promise<EntityLinkRow[]> {
	return await db
		.select()
		.from(entityLinks)
		.where(
			and(
				eq(entityLinks.followDate, true),
				or(
					and(eq(entityLinks.aKind, 'event'), eq(entityLinks.aId, eventId)),
					and(eq(entityLinks.bKind, 'event'), eq(entityLinks.bId, eventId))
				)
			)
		);
}

export async function deleteLinkById(db: Db, id: string): Promise<void> {
	await db.delete(entityLinks).where(eq(entityLinks.id, id));
}

/** The Bills with these ids in the viewer's own rows or their family's. */
export async function findBillsByIds(
	db: Db,
	ids: readonly string[],
	viewer: { readonly userId: string; readonly familyId: string | null }
): Promise<BillRow[]> {
	if (ids.length === 0) return [];
	const own = and(eq(bills.userId, viewer.userId), isNull(bills.familyId));
	const reachable = viewer.familyId ? or(own, eq(bills.familyId, viewer.familyId)) : own;
	return await db
		.select()
		.from(bills)
		.where(and(inArray(bills.id, [...ids]), reachable));
}
