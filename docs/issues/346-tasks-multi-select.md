# 346 — Tasks: multi-select and bulk edit

Status: in-progress

Source: prod bug report on `/calendar/tasks` — "Need multiple task select and edit with the new ui". Not on `origin/test`: no select mode, no bulk endpoint (only `DELETE /api/tasks/completed`).

## Done

- State: `TasksPageState` select mode (`toggleSelected`, `selectAllShown`, `exitSelect`) and bulk actions — `bulkPatch` (due, assignee, priority, category, inactive), `bulkComplete` (open ones only, optimistic), `bulkDelete`. One existing `PUT`/`DELETE /api/tasks/[id]` per task, so every per-task permission rule still applies; the toast names how many landed and which failed, and the failures stay selected.

## Needs doing

- Android: the same.

Assumption: no new bulk endpoint — a family list is tens of tasks, the per-task route keeps one permission path, and Android reuses it unchanged.

Web UI done: "Select" beside the count, the ⋯ menu's "Select", a long press on a row (500 ms), per-row checkboxes, and `ui/TaskBulkBar.svelte` (Select all, ✓ Done, Inactive, Active, Delete with confirm, Due, Who, Priority, Category).
