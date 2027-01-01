-- 031 — ICS feed subscriptions and document links. Idempotent and additive:
-- three new tables, no existing table changes.
-- ics_feeds: a calendar feed URL (an .ics the person does not own, such as the
-- McKinney Ave leases app) subscribed onto one of their calendars. The URL can
-- carry a secret token, so it is only ever returned to its owner.
-- ics_feed_events: which feed entry (by its UID) is which Event, so a sync
-- updates in place. event_id goes NULL when the Event is deleted, so the entry
-- stays out until the feed drops it.
-- document_links: a plain link (any URL: Nextcloud, Drive, Paperless ...) with
-- a title, attached to an event or a task. Nothing is fetched or stored but the
-- URL, so the same table later backs provider pickers.
CREATE TABLE IF NOT EXISTS "ics_feeds" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE,
	"calendar_id" text NOT NULL REFERENCES "calendars" ("id") ON DELETE CASCADE,
	"name" text NOT NULL,
	"url" text NOT NULL,
	"last_synced_at" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "ics_feeds_user_idx" ON "ics_feeds" ("user_id");

CREATE TABLE IF NOT EXISTS "ics_feed_events" (
	"feed_id" text NOT NULL REFERENCES "ics_feeds" ("id") ON DELETE CASCADE,
	"uid" text NOT NULL,
	"event_id" text REFERENCES "events" ("id") ON DELETE SET NULL,
	PRIMARY KEY ("feed_id", "uid")
);
CREATE INDEX IF NOT EXISTS "ics_feed_events_event_idx" ON "ics_feed_events" ("event_id");

CREATE TABLE IF NOT EXISTS "document_links" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE,
	"target_kind" text NOT NULL,
	"target_id" text NOT NULL,
	"url" text NOT NULL,
	"title" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "document_links_target_idx" ON "document_links" ("target_kind", "target_id");
