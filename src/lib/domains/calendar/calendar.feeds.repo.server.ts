/**
 * calendar feeds repo: the queries behind ICS feed subscriptions
 * (`ics_feeds`, `ics_feed_events`) and document links (`document_links`).
 *
 * Same rules as calendar.repo.server.ts: `db` first, no authorization, no
 * clock (the caller passes `now`), "not found" is `null`.
 *
 * Doc: ./README.md#ics-feeds-and-document-links
 */
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '$lib/kernel/db/database.server';
import {
	documentLinks,
	icsFeedEvents,
	icsFeeds,
	type DocumentLinkRecord,
	type IcsFeedRecord
} from '$lib/kernel/db/tables.server';
import type { FeedLink } from './calendar.feeds.rules';

export async function listFeeds(db: Db, userId: string): Promise<IcsFeedRecord[]> {
	return await db
		.select()
		.from(icsFeeds)
		.where(eq(icsFeeds.userId, userId))
		.orderBy(asc(icsFeeds.createdAt));
}

/** Feeds for the scheduled refresh: never-synced first, then the longest since a sync. */
export async function listFeedsDueForRefresh(db: Db, limit: number): Promise<IcsFeedRecord[]> {
	return await db
		.select()
		.from(icsFeeds)
		.orderBy(sql`${icsFeeds.lastSyncedAt} asc nulls first`)
		.limit(limit);
}

export async function findFeed(db: Db, userId: string, id: string): Promise<IcsFeedRecord | null> {
	const [row] = await db
		.select()
		.from(icsFeeds)
		.where(and(eq(icsFeeds.id, id), eq(icsFeeds.userId, userId)))
		.limit(1);
	return row ?? null;
}

export async function insertFeed(
	db: Db,
	values: {
		readonly userId: string;
		readonly calendarId: string;
		readonly name: string;
		readonly url: string;
	}
): Promise<IcsFeedRecord> {
	const [row] = await db.insert(icsFeeds).values(values).returning();
	if (!row) throw new Error('insertFeed: insert returned no row');
	return row;
}

/** Remove the subscription. The Events it added stay: they are the person's calendar now. */
export async function deleteFeed(db: Db, userId: string, id: string): Promise<number> {
	const removed = await db
		.delete(icsFeeds)
		.where(and(eq(icsFeeds.id, id), eq(icsFeeds.userId, userId)))
		.returning({ id: icsFeeds.id });
	return removed.length;
}

export async function markFeedResult(
	db: Db,
	id: string,
	result: { readonly syncedAt: string | null; readonly error: string | null }
): Promise<void> {
	await db
		.update(icsFeeds)
		.set(
			result.syncedAt === null
				? { lastError: result.error }
				: { lastSyncedAt: result.syncedAt, lastError: result.error }
		)
		.where(eq(icsFeeds.id, id));
}

export async function listFeedLinks(db: Db, feedId: string): Promise<FeedLink[]> {
	return await db
		.select({ uid: icsFeedEvents.uid, eventId: icsFeedEvents.eventId })
		.from(icsFeedEvents)
		.where(eq(icsFeedEvents.feedId, feedId));
}

export async function saveFeedLink(
	db: Db,
	values: { readonly feedId: string; readonly uid: string; readonly eventId: string }
): Promise<void> {
	await db
		.insert(icsFeedEvents)
		.values(values)
		.onConflictDoUpdate({
			target: [icsFeedEvents.feedId, icsFeedEvents.uid],
			set: { eventId: values.eventId }
		});
}

export async function deleteFeedLinks(
	db: Db,
	feedId: string,
	uids: readonly string[]
): Promise<void> {
	if (uids.length === 0) return;
	await db
		.delete(icsFeedEvents)
		.where(and(eq(icsFeedEvents.feedId, feedId), inArray(icsFeedEvents.uid, [...uids])));
}

// --- document links --------------------------------------------------------

export async function listDocumentLinks(
	db: Db,
	targetKind: string,
	targetId: string
): Promise<DocumentLinkRecord[]> {
	return await db
		.select()
		.from(documentLinks)
		.where(and(eq(documentLinks.targetKind, targetKind), eq(documentLinks.targetId, targetId)))
		.orderBy(asc(documentLinks.createdAt));
}

export async function insertDocumentLink(
	db: Db,
	values: {
		readonly userId: string;
		readonly targetKind: string;
		readonly targetId: string;
		readonly url: string;
		readonly title: string;
	}
): Promise<DocumentLinkRecord> {
	const [row] = await db.insert(documentLinks).values(values).returning();
	if (!row) throw new Error('insertDocumentLink: insert returned no row');
	return row;
}

export async function findDocumentLink(db: Db, id: string): Promise<DocumentLinkRecord | null> {
	const [row] = await db.select().from(documentLinks).where(eq(documentLinks.id, id)).limit(1);
	return row ?? null;
}

export async function deleteDocumentLink(db: Db, id: string): Promise<number> {
	const removed = await db
		.delete(documentLinks)
		.where(eq(documentLinks.id, id))
		.returning({ id: documentLinks.id });
	return removed.length;
}
