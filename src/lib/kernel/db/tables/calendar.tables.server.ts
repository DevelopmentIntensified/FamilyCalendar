/**
 * Calendar tables: calendars, events (with their family-mirror origin),
 * per-occurrence exception overrides and event attendance/RSVP rows.
 *
 * Definitions moved verbatim out of the legacy `src/lib/server/db/schema.ts`
 * (task K-04); `calendar` owns them (scripts/arch/registry.mjs TABLE_OWNERS).
 * Ids come from the kernel id port (rule R5).
 *
 * Doc: src/lib/kernel/README.md#database
 */
import {
	boolean,
	index,
	integer,
	pgTable,
	primaryKey,
	text,
	timestamp,
	uniqueIndex
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { systemIds } from '../../ids/ids';
import { users } from './identity.tables.server';
import { families } from './family.tables.server';

export const calendars = pgTable('calendars', {
	id: text('id')
		.notNull()
		.primaryKey()
		.$defaultFn(() => systemIds.id()),
	ownerId: text('owner_id').references(() => users.id, { onDelete: 'cascade' }),
	familyId: text('family_id').references(() => families.id, { onDelete: 'cascade' }),
	createdAt: timestamp('created_at').defaultNow().notNull()
});

export type CalendarRow = typeof calendars.$inferSelect;
export type NewCalendarRow = typeof calendars.$inferInsert;

export const eventAttendance = pgTable(
	'eventAttendance',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID())
			.default(sql`gen_random_uuid()::text`),
		eventId: text('event_id')
			.notNull()
			.references(() => events.id, { onDelete: 'cascade' }),
		userId: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
		name: text('name'), // For non-user attendees
		status: text('status').default('undecided'),
		// Family invitations distinguish members who are expected to attend
		// (required) from those who may choose (optional). Guests are always
		// optional. Uninvited members have no row at all.
		inviteType: text('invite_type').default('optional')
	},
	(table) => ({
		// Unique constraint for user attendees
		userUnique: uniqueIndex('event_attendance_user_unique')
			.on(table.eventId, table.userId)
			.where(sql`user_id IS NOT NULL`),
		// Unique constraint for named attendees
		nameUnique: uniqueIndex('event_attendance_name_unique')
			.on(table.eventId, table.name)
			.where(sql`name IS NOT NULL`)
	})
);

export type EventAttendanceRow = typeof eventAttendance.$inferSelect;
export type NewEventAttendanceRow = typeof eventAttendance.$inferInsert;

export const events = pgTable(
	'events',
	{
		id: text('id')
			.notNull()
			.primaryKey()
			.$defaultFn(() => systemIds.id()),
		calendarId: text('calendar_id').references(() => calendars.id, { onDelete: 'cascade' }),
		ownerId: text('owner_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		title: text('title').notNull(),
		start: timestamp('start', {
			withTimezone: true,
			mode: 'string'
		}).notNull(),
		end: timestamp('end', {
			withTimezone: true,
			mode: 'string'
		}),
		description: text('description'),
		location: text('location'),
		allDay: boolean('all_day').default(false).notNull(),
		recurrenceFrequency: text('recurrence_frequency'),
		recurrenceInterval: integer('recurrence_interval'),
		recurrenceByDay: text('recurrence_by_day').array(),
		recurrenceCount: integer('recurrence_count'),
		recurrenceUntil: timestamp('recurrence_until', {
			withTimezone: true,
			mode: 'string'
		}),
		reminderMinutes: integer('reminder_minutes'),
		// Family-mirror origin: set on the syncEventsToFamilyCalendar copy so the
		// master row can be found and propagated/deleted (issue 014). Nullable,
		// no default: inserts that omit it store NULL (masters + legacy rows).
		// Type-level optionality for writers comes from the CalendarEvent alias.
		mirrorOf: text('mirror_of').references((): AnyPgColumn => events.id, {
			onDelete: 'cascade'
		}),
		created_at: timestamp('created_at').defaultNow().notNull()
	},
	(table) => ({
		mirrorOfIdx: index('events_mirror_of_idx').on(table.mirrorOf),
		calendarIdIdx: index('events_calendar_id_idx').on(table.calendarId),
		calendarIdStartIdx: index('events_calendar_id_start_idx').on(table.calendarId, table.start)
	})
);

export type EventRow = typeof events.$inferSelect;
export type NewEventRow = typeof events.$inferInsert;

export const eventExceptions = pgTable('event_exceptions', {
	id: text('id')
		.notNull()
		.primaryKey()
		.$defaultFn(() => systemIds.id()),
	eventId: text('event_id')
		.notNull()
		.references(() => events.id, { onDelete: 'cascade' }),
	originalDate: timestamp('original_date', {
		withTimezone: true,
		mode: 'string'
	}).notNull(),
	isCancelled: boolean('is_cancelled').default(false).notNull(),
	title: text('title'),
	description: text('description'),
	location: text('location'),
	start: timestamp('start', {
		withTimezone: true,
		mode: 'string'
	}),
	end: timestamp('end', {
		withTimezone: true,
		mode: 'string'
	}),
	allDay: boolean('all_day'),
	createdAt: timestamp('created_at').defaultNow().notNull()
});

export type EventExceptionRow = typeof eventExceptions.$inferSelect;
export type NewEventExceptionRow = typeof eventExceptions.$inferInsert;

/**
 * The two-way Lodestone link (#361, migration 028): one row per person, the
 * agent token stored encrypted (calendar.lodestone.service.server.ts).
 */
export const lodestoneLinks = pgTable('lodestone_links', {
	userId: text('user_id')
		.primaryKey()
		.references(() => users.id, { onDelete: 'cascade' }),
	baseUrl: text('base_url').notNull(),
	tokenCiphertext: text('token_ciphertext').notNull(),
	calendarId: text('calendar_id')
		.notNull()
		.references(() => calendars.id, { onDelete: 'cascade' }),
	lastSyncedAt: timestamp('last_synced_at', { withTimezone: true, mode: 'string' }),
	createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
});

export type LodestoneLinkRecord = typeof lodestoneLinks.$inferSelect;

/** Which Lodestone date is which Event; `eventId` goes null when the Event is deleted. */
export const lodestoneEventLinks = pgTable(
	'lodestone_event_links',
	{
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		lodestoneEventId: text('lodestone_event_id').notNull(),
		eventId: text('event_id').references(() => events.id, { onDelete: 'set null' }),
		direction: text('direction').notNull(),
		/** The date as both sides last agreed on it (migration 034); null on a pre-033 birthday link. */
		fingerprint: text('fingerprint')
	},
	(table) => ({
		pk: primaryKey({ columns: [table.userId, table.lodestoneEventId] }),
		eventIdx: index('lodestone_event_links_event_idx').on(table.eventId)
	})
);

/** A Lodestone person tagged on an Event (migration 034), by Lodestone contact id. */
export const eventPeople = pgTable(
	'event_people',
	{
		eventId: text('event_id')
			.notNull()
			.references(() => events.id, { onDelete: 'cascade' }),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		contactId: text('contact_id').notNull(),
		name: text('name').notNull()
	},
	(table) => ({
		pk: primaryKey({ columns: [table.eventId, table.contactId] }),
		userIdx: index('event_people_user_idx').on(table.userId)
	})
);

export type EventPersonRecord = typeof eventPeople.$inferSelect;

/**
 * An ICS feed subscribed onto one calendar (migration 031). The URL may hold a
 * secret token: returned only to its owner (calendar.feeds.service.server.ts).
 */
export const icsFeeds = pgTable(
	'ics_feeds',
	{
		id: text('id')
			.notNull()
			.primaryKey()
			.$defaultFn(() => systemIds.id()),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		calendarId: text('calendar_id')
			.notNull()
			.references(() => calendars.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		url: text('url').notNull(),
		lastSyncedAt: timestamp('last_synced_at', { withTimezone: true, mode: 'string' }),
		lastError: text('last_error'),
		createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
	},
	(table) => ({ userIdx: index('ics_feeds_user_idx').on(table.userId) })
);

export type IcsFeedRecord = typeof icsFeeds.$inferSelect;

/** Which feed entry (by UID) is which Event; `eventId` goes null when the Event is deleted. */
export const icsFeedEvents = pgTable(
	'ics_feed_events',
	{
		feedId: text('feed_id')
			.notNull()
			.references(() => icsFeeds.id, { onDelete: 'cascade' }),
		uid: text('uid').notNull(),
		eventId: text('event_id').references(() => events.id, { onDelete: 'set null' })
	},
	(table) => ({
		pk: primaryKey({ columns: [table.feedId, table.uid] }),
		eventIdx: index('ics_feed_events_event_idx').on(table.eventId)
	})
);

/** A plain link with a title attached to an event or a task (migration 031). */
export const documentLinks = pgTable(
	'document_links',
	{
		id: text('id')
			.notNull()
			.primaryKey()
			.$defaultFn(() => systemIds.id()),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		targetKind: text('target_kind').notNull(),
		targetId: text('target_id').notNull(),
		url: text('url').notNull(),
		title: text('title').notNull(),
		createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
	},
	(table) => ({ targetIdx: index('document_links_target_idx').on(table.targetKind, table.targetId) })
);

export type DocumentLinkRecord = typeof documentLinks.$inferSelect;

/** A person's Nextcloud: address, username and a sealed app password (migration 036). */
export const nextcloudConnections = pgTable('nextcloud_connections', {
	userId: text('user_id')
		.primaryKey()
		.references(() => users.id, { onDelete: 'cascade' }),
	baseUrl: text('base_url').notNull(),
	username: text('username').notNull(),
	passwordCiphertext: text('password_ciphertext').notNull(),
	lastCheckedAt: timestamp('last_checked_at', { withTimezone: true, mode: 'string' }),
	createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
});

export type NextcloudConnectionRecord = typeof nextcloudConnections.$inferSelect;
