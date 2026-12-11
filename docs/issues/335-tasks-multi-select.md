# 335 — Tasks: multi-select and bulk edit

Status: in-progress

Source: prod bug report on `/calendar/tasks` — "Need multiple task select and edit with the new ui". Not on `origin/test`: no select mode, no bulk endpoint (only `DELETE /api/tasks/completed`).

## Done

- State: `TasksPageState` select mode (`toggleSelected`, `selectAllShown`, `exitSelect`) and bulk actions — `bulkPatch` (due, assignee, priority, category, inactive), `bulkComplete` (open ones only, optimistic), `bulkDelete`. One existing `PUT`/`DELETE /api/tasks/[id]` per task, so every per-task permission rule still applies; the toast names how many landed and which failed, and the failures stay selected.

## Needs doing

- Web UI: a "Select" control, per-row checkboxes (long-press on touch enters select mode), the bulk bar.
- Android: the same.

Assumption: no new bulk endpoint — a family list is tens of tasks, the per-task route keeps one permission path, and Android reuses it unchanged.
