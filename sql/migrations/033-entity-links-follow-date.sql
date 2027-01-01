-- 033 — A Task <-> Event link may make the Task's due date follow the Event's start.
-- Additive and idempotent: one boolean, default false, so every existing link is unchanged.
ALTER TABLE "entity_links" ADD COLUMN IF NOT EXISTS "follow_date" boolean DEFAULT false NOT NULL;
