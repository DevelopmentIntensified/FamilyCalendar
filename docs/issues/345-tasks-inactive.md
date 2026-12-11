# 345 — Tasks: inactive (parked) status

Status: in-progress

Source: prod bug report on `/calendar/tasks` — "tasks need inactive/active status where they are not completed, but don't show at top of list even if super overdue". Not on `origin/test` (no column, no flag; overdue rows always led the urgency sort).

## Done

- DDL `sql/migrations/026-task-inactive.sql` (bundled in `bundledMigrations.server.ts`, parity gate green), Drizzle `tasks.inactive`. **Not run against any database** — the parent applies it:
  `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "inactive" boolean DEFAULT false NOT NULL;`
- REST: every task wire row carries `inactive`; `PUT /api/tasks/[id]` takes `{inactive: true|false}` (non-boolean ignored) — `tasks.contract.ts`, `tasks.items.service.server.ts`, `docs/guides/task-api-spec.md`.
- Rules: an inactive open Task is never `overdue`/`today` (`taskUrgencyBucket` → `upnext`, so the Overdue chip leaves it), and `sortTaskRows` sinks it below every active open Task under every sort key, above done ones. The A columns leave it out; it sits in its own "Inactive" group (`taskInactiveRows`). Top 3 never picks it.
- State: `TasksPageState.setInactive` — optimistic, PUT, toast with Undo, re-read; rolls back on refusal.

## Needs doing

- Android: the same flag, action and sort.

Assumptions: inactive leaves the Overdue/Today counts; other screens (dashboard Top 3, board) follow `taskUrgencyBucket` and so treat it as not urgent too.

Web UI done: the row's ⋯ menu "Set inactive / Set active", the collapsible "Inactive" group under the columns, the bulk bar's Inactive/Active.
