-- 037 — A task list is also a Task row (362): it shows in the main list, takes an
-- assignee, priority, category, visibility, repeat and reminders like any Task.
-- Additive and idempotent. `tasks.is_list` marks the row; `task_lists.task_id` ties the
-- list to it. Existing lists get a backing Task (same title and date, private to owner).
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "is_list" boolean NOT NULL DEFAULT false;
ALTER TABLE "task_lists" ADD COLUMN IF NOT EXISTS "task_id" text REFERENCES "tasks"("id") ON DELETE CASCADE;
CREATE UNIQUE INDEX IF NOT EXISTS "task_lists_task_id_idx" ON "task_lists" ("task_id");

DO $$
DECLARE
  l record;
  new_id text;
BEGIN
  FOR l IN SELECT * FROM "task_lists" WHERE "task_id" IS NULL LOOP
    new_id := substr(md5(random()::text || l."id"), 1, 15);
    INSERT INTO "tasks" ("id", "title", "due_date", "user_id", "assigned_to", "assignment_status",
                         "visibility", "is_list", "archived_at", "completed_at")
    VALUES (new_id, l."title", l."due_date", l."user_id", l."user_id", 'accepted',
            'private', true, l."archived_at", l."archived_at");
    UPDATE "task_lists" SET "task_id" = new_id WHERE "id" = l."id";
  END LOOP;
END $$;
