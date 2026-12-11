-- 026 — Inactive Tasks (#334).
-- Idempotent. Additive: a NOT NULL boolean with a default, so existing rows
-- and clients that never send it read `false` (active). An inactive Task is
-- neither completed nor deleted; the list sinks it below the active ones.
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "inactive" boolean DEFAULT false NOT NULL;
