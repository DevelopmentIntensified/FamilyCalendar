-- 029 — Task lists (batches). A list is a named container of Tasks with its own
-- due date, shown as one row or expanded. Idempotent and additive: a new table,
-- a nullable tasks.list_id (ON DELETE SET NULL, so deleting a list frees its
-- Tasks, never removes them), and two indexes. Clients that never send a list
-- see no change; a Task with no list is in the main list as before.
CREATE TABLE IF NOT EXISTS "task_lists" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "title" text NOT NULL,
  "due_date" timestamp with time zone,
  "display_mode" text DEFAULT 'single' NOT NULL,
  "archived_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "task_lists_user_idx" ON "task_lists" ("user_id");
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "list_id" text REFERENCES "task_lists"("id") ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS "tasks_list_idx" ON "tasks" ("list_id");
