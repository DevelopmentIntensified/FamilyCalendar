/**
 * calendar lodestone repo: the queries behind the two-way Lodestone link
 * (#361) over `lodestone_links` and `lodestone_event_links`, plus the one
 * `events` read the link needs (a calendar's yearly all-day series).
 *
 * Same rules as calendar.repo.server.ts: `db` first, no authorization, no
 * clock (the caller passes `now`), "not found" is `null`.
 *
 * Doc: ./README.md#lodestone-link
 */
import { and, eq, isNull } from 'drizzle-orm';
import type { Db } from '$lib/kernel/db/database.server';
import {
	events,
	lodestoneEventLinks,
	lodestoneLinks,
	type EventRow,
	type LodestoneLinkRecord
} from '$lib/kernel/db/tables.server';
import type { LodestoneLinkRow } from './calendar.birthday.rules';

export async function findLodestoneLink(
	db: Db,
	userId: string
): Promise<LodestoneLinkRecord | null> {
	const [row] = await db
		.select()
		.from(lodestoneLinks)
		.where(eq(lodestoneLinks.userId, userId))
		.limit(1);
	return row ?? null;
}

/** Create or replace the person's link; a new address or token resets nothing else. */
export async function upsertLodestoneLink(
	db: Db,
	values: {
		readonly userId: string;
		readonly baseUrl: string;
		readonly tokenCiphertext: string;
		readonly calendarId: string;
	}
): Promise<void> {
	await db
		.insert(lodestoneLinks)
		.values(values)
		.onConflictDoUpdate({
			target: lodestoneLinks.userId,
			set: {
				baseUrl: values.baseUrl,
				tokenCiphertext: values.tokenCiphertext,
				calendarId: values.calendarId
			}
		});
}

/** Unlink. The date links stay, so linking again does not add the same dates twice. */
export async function deleteLodestoneLink(db: Db, userId: string): Promise<number> {
	const removed = await db
		.delete(lodestoneLinks)
		.where(eq(lodestoneLinks.userId, userId))
		.returning({ userId: lodestoneLinks.userId });
	return removed.length;
}

export async function markLodestoneSynced(db: Db, userId: string, at: string): Promise<void> {
	await db
		.update(lodestoneLinks)
		.set({ lastSyncedAt: at })
		.where(eq(lodestoneLinks.userId, userId));
}

export async function listLodestoneEventLinks(db: Db, userId: string): Promise<LodestoneLinkRow[]> {
	const rows = await db
		.select({
			lodestoneEventId: lodestoneEventLinks.lodestoneEventId,
			eventId: lodestoneEventLinks.eventId,
			direction: lodestoneEventLinks.direction
		})
		.from(lodestoneEventLinks)
		.where(eq(lodestoneEventLinks.userId, userId));
	return rows.map((row) => ({ ...row, direction: row.direction === 'out' ? 'out' : 'in' }));
}

export async function saveLodestoneEventLink(
	db: Db,
	values: {
		readonly userId: string;
		readonly lodestoneEventId: string;
		readonly eventId: string;
		readonly direction: 'in' | 'out';
	}
): Promise<void> {
	await db
		.insert(lodestoneEventLinks)
		.values(values)
		.onConflictDoUpdate({
			target: [lodestoneEventLinks.userId, lodestoneEventLinks.lodestoneEventId],
			set: { eventId: values.eventId, direction: values.direction }
		});
}

/** A calendar's yearly all-day master rows (birthday candidates), mirrors excluded. */
export async function listYearlyAllDayEvents(db: Db, calendarId: string): Promise<EventRow[]> {
	return await db
		.select()
		.from(events)
		.where(
			and(
				eq(events.calendarId, calendarId),
				eq(events.allDay, true),
				eq(events.recurrenceFrequency, 'yearly'),
				isNull(events.mirrorOf)
			)
		);
}
