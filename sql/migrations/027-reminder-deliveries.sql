-- 027 — reminder_deliveries: one row per event reminder push already sent.
-- Idempotent. Additive; no existing table changes.
-- The reminder sweep (/api/cron/reminders) claims a row before it sends, so a
-- reminder goes out once per person and occurrence even when the scheduler
-- fires twice or windows overlap. Rows go with the user (ON DELETE CASCADE);
-- the sweep prunes rows whose fire time is more than two days old.
CREATE TABLE IF NOT EXISTS "reminder_deliveries" (
	"user_id" text NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE,
	"occurrence_id" text NOT NULL,
	"fire_at" timestamp with time zone NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	PRIMARY KEY ("user_id", "occurrence_id", "fire_at")
);

CREATE INDEX IF NOT EXISTS "reminder_deliveries_fire_at_idx" ON "reminder_deliveries" ("fire_at");
