-- 028 — lodestone_links + lodestone_event_links: the two-way Lodestone link (#361).
-- Idempotent. Additive; no existing table changes.
-- lodestone_links: one per person: their Lodestone address, the agent token
-- (AES-256-GCM, key derived from the server's session secret; never sent back
-- to the browser) and the FamilyPlanz calendar dates land in.
-- lodestone_event_links: which Lodestone date is which Event. direction 'in'
-- came from Lodestone, 'out' is a FamilyPlanz birthday the link added there.
-- event_id goes NULL when the Event is deleted, so that date stays out.
CREATE TABLE IF NOT EXISTS "lodestone_links" (
	"user_id" text PRIMARY KEY NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE,
	"base_url" text NOT NULL,
	"token_ciphertext" text NOT NULL,
	"calendar_id" text NOT NULL REFERENCES "calendars" ("id") ON DELETE CASCADE,
	"last_synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "lodestone_event_links" (
	"user_id" text NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE,
	"lodestone_event_id" text NOT NULL,
	"event_id" text REFERENCES "events" ("id") ON DELETE SET NULL,
	"direction" text NOT NULL,
	PRIMARY KEY ("user_id", "lodestone_event_id")
);

CREATE INDEX IF NOT EXISTS "lodestone_event_links_event_idx" ON "lodestone_event_links" ("event_id");
