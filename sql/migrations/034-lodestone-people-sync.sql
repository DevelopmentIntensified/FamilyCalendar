-- 034 — People on events and edit/delete sync with Lodestone. Idempotent and
-- additive: one new table, two new columns; nothing existing changes.
-- event_people: a Lodestone person tagged on an Event, by Lodestone contact id
-- (never by name; the name is only a label so the chip reads without a call).
-- Deleting the Event removes its rows.
-- lodestone_event_links.fingerprint: a hash of the date as both sides last
-- agreed on it (title, day, notes, yearly, people). NULL on a link made before
-- this migration (a birthday sent by the #361 push): those are never edited or
-- deleted through the link. An 'out' link with a fingerprint whose event_id is
-- NULL means the Event was deleted here and the Lodestone date is still to go.
CREATE TABLE IF NOT EXISTS "event_people" (
	"event_id" text NOT NULL REFERENCES "events" ("id") ON DELETE CASCADE,
	"user_id" text NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE,
	"contact_id" text NOT NULL,
	"name" text NOT NULL,
	PRIMARY KEY ("event_id", "contact_id")
);
CREATE INDEX IF NOT EXISTS "event_people_user_idx" ON "event_people" ("user_id");

ALTER TABLE "lodestone_event_links" ADD COLUMN IF NOT EXISTS "fingerprint" text;
