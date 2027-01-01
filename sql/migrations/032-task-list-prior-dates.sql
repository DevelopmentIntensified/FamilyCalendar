-- 032 — Remember a Task's own due date while its list's date is applied (362).
-- Idempotent and additive. A row here means "this Task's dueDate was overwritten by
-- its list's date"; prior_due is the date it had (NULL = it had none). Leaving the
-- list (removed, list date cleared, list deleted) restores it and deletes the row.
CREATE TABLE IF NOT EXISTS "task_list_prior_dates" (
  "task_id" text PRIMARY KEY NOT NULL REFERENCES "tasks"("id") ON DELETE CASCADE,
  "prior_due" timestamp with time zone
);
