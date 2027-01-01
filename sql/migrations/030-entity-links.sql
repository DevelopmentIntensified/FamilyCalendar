-- 030 — Entity links. One generic table joins a Task to an Event, a Bill or a
-- Grocery Item (later documents and contacts). Idempotent and additive: a new
-- table, two indexes and four delete triggers; nothing existing changes.
--
-- A row is an UNORDERED pair stored in canonical order (a_kind,a_id <= b_kind,b_id),
-- so the unique index holds for either direction. The ends are polymorphic (no
-- foreign key), so an AFTER DELETE trigger on each owning table removes that
-- table's link rows: deleting one side drops the link and never the other side.
CREATE TABLE IF NOT EXISTS "entity_links" (
  "id" text PRIMARY KEY NOT NULL,
  "a_kind" text NOT NULL,
  "a_id" text NOT NULL,
  "b_kind" text NOT NULL,
  "b_id" text NOT NULL,
  "created_by" text REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "entity_links_pair_uq" ON "entity_links" ("a_kind", "a_id", "b_kind", "b_id");
CREATE INDEX IF NOT EXISTS "entity_links_b_idx" ON "entity_links" ("b_kind", "b_id");

CREATE OR REPLACE FUNCTION "entity_links_cleanup"() RETURNS trigger AS $$
BEGIN
  DELETE FROM "entity_links"
  WHERE ("a_kind" = TG_ARGV[0] AND "a_id" = OLD."id")
     OR ("b_kind" = TG_ARGV[0] AND "b_id" = OLD."id");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "entity_links_task_cleanup" ON "tasks";
CREATE TRIGGER "entity_links_task_cleanup" AFTER DELETE ON "tasks"
  FOR EACH ROW EXECUTE FUNCTION "entity_links_cleanup"('task');
DROP TRIGGER IF EXISTS "entity_links_event_cleanup" ON "events";
CREATE TRIGGER "entity_links_event_cleanup" AFTER DELETE ON "events"
  FOR EACH ROW EXECUTE FUNCTION "entity_links_cleanup"('event');
DROP TRIGGER IF EXISTS "entity_links_bill_cleanup" ON "bills";
CREATE TRIGGER "entity_links_bill_cleanup" AFTER DELETE ON "bills"
  FOR EACH ROW EXECUTE FUNCTION "entity_links_cleanup"('bill');
DROP TRIGGER IF EXISTS "entity_links_grocery_item_cleanup" ON "grocery_items";
CREATE TRIGGER "entity_links_grocery_item_cleanup" AFTER DELETE ON "grocery_items"
  FOR EACH ROW EXECUTE FUNCTION "entity_links_cleanup"('grocery_item');
