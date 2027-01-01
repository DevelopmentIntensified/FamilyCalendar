-- 036 — Nextcloud connection. Idempotent and additive: one new table.
-- nextcloud_connections: one per person. Their Nextcloud address, username and
-- an app password (AES-256-GCM, key derived from the server's session secret;
-- never sent back to the browser). Used to browse their files and link a file
-- onto an event or task as a document link; no file is copied.
CREATE TABLE IF NOT EXISTS "nextcloud_connections" (
	"user_id" text PRIMARY KEY NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE,
	"base_url" text NOT NULL,
	"username" text NOT NULL,
	"password_ciphertext" text NOT NULL,
	"last_checked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
