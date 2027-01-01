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
import { and, asc, eq, inArray, isNotNull, isNull } from 'drizzle-orm';
import type { Db } from '$lib/kernel/db/database.server';
import {
	eventPeople,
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
			direction: lodestoneEventLinks.direction,
			fingerprint: lodestoneEventLinks.fingerprint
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
		readonly fingerprint?: string | null;
	}
): Promise<void> {
	await db
		.insert(lodestoneEventLinks)
		.values(values)
		.onConflictDoUpdate({
			target: [lodestoneEventLinks.userId, lodestoneEventLinks.lodestoneEventId],
			set: {
				eventId: values.eventId,
				direction: values.direction,
				...(values.fingerprint === undefined ? {} : { fingerprint: values.fingerprint })
			}
		});
}

export async function setLodestoneLinkFingerprint(
	db: Db,
	userId: string,
	lodestoneEventId: string,
	fingerprint: string
): Promise<void> {
	await db
		.update(lodestoneEventLinks)
		.set({ fingerprint })
		.where(
			and(
				eq(lodestoneEventLinks.userId, userId),
				eq(lodestoneEventLinks.lodestoneEventId, lodestoneEventId)
			)
		);
}

export async function deleteLodestoneEventLink(
	db: Db,
	userId: string,
	lodestoneEventId: string
): Promise<void> {
	await db
		.delete(lodestoneEventLinks)
		.where(
			and(
				eq(lodestoneEventLinks.userId, userId),
				eq(lodestoneEventLinks.lodestoneEventId, lodestoneEventId)
			)
		);
}

// --- people on events (migration 034) ---------------------------------------

export interface EventPersonRow {
	readonly contactId: string;
	readonly name: string;
}

export async function listEventPeople(db: Db, eventId: string): Promise<EventPersonRow[]> {
	return await db
		.select({ contactId: eventPeople.contactId, name: eventPeople.name })
		.from(eventPeople)
		.where(eq(eventPeople.eventId, eventId))
		.orderBy(asc(eventPeople.name));
}

/** People for many Events at once, keyed by event id. */
export async function listPeopleByEvents(
	db: Db,
	eventIds: readonly string[]
): Promise<Map<string, EventPersonRow[]>> {
	const out = new Map<string, EventPersonRow[]>();
	if (eventIds.length === 0) return out;
	const rows = await db
		.select({
			eventId: eventPeople.eventId,
			contactId: eventPeople.contactId,
			name: eventPeople.name
		})
		.from(eventPeople)
		.where(inArray(eventPeople.eventId, [...eventIds]));
	for (const row of rows) {
		const list = out.get(row.eventId) ?? [];
		list.push({ contactId: row.contactId, name: row.name });
		out.set(row.eventId, list);
	}
	return out;
}

export async function replaceEventPeople(
	db: Db,
	values: {
		readonly eventId: string;
		readonly userId: string;
		readonly people: readonly EventPersonRow[];
	}
): Promise<void> {
	await db.delete(eventPeople).where(eq(eventPeople.eventId, values.eventId));
	if (values.people.length === 0) return;
	await db.insert(eventPeople).values(
		values.people.map((person) => ({
			eventId: values.eventId,
			userId: values.userId,
			contactId: person.contactId,
			name: person.name
		}))
	);
}

/** Every Event of this person that has someone tagged, as master rows (mirrors excluded). */
export async function listTaggedEvents(db: Db, userId: string): Promise<EventRow[]> {
	return await db
		.select({ event: events })
		.from(eventPeople)
		.innerJoin(events, eq(events.id, eventPeople.eventId))
		.where(and(eq(eventPeople.userId, userId), isNull(events.mirrorOf)))
		.groupBy(events.id)
		.then((rows) => rows.map((row) => row.event));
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

/**
 * Whether an edit or delete of an Event may need to reach Lodestone: this
 * person has people tagged on some Event, or a date this link sent before.
 */
export async function hasPeopleSyncWork(db: Db, userId: string): Promise<boolean> {
	const [tagged] = await db
		.select({ id: eventPeople.eventId })
		.from(eventPeople)
		.where(eq(eventPeople.userId, userId))
		.limit(1);
	if (tagged) return true;
	const [sent] = await db
		.select({ id: lodestoneEventLinks.lodestoneEventId })
		.from(lodestoneEventLinks)
		.where(
			and(
				eq(lodestoneEventLinks.userId, userId),
				eq(lodestoneEventLinks.direction, 'out'),
				isNotNull(lodestoneEventLinks.fingerprint)
			)
		)
		.limit(1);
	return Boolean(sent);
}
