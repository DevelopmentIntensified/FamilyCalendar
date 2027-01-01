-- 035 — Budget connection. One row per person who connected Family Planz to
-- their Ledger/Budget app's bills API (its address and an `lbt_` token, sealed
-- at rest). Additive and idempotent: a new table only.
CREATE TABLE IF NOT EXISTS "budget_connections" (
  "user_id" text PRIMARY KEY NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "base_url" text NOT NULL,
  "token_ciphertext" text NOT NULL,
  "last_ok_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
