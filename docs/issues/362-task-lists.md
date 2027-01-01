# 362 — Task lists (batches)

Status: in-progress

Source: owner 2027-01-01 — task batch/list with a due date that sets its tasks' dates, shown as one row or expanded; check or archive the whole list; plan in the roadmap thread.

## Decisions (owner)

- The list due date wins: setting it writes that date onto every Task in the list. One list per Task.
- Checking a list checks every Task in it; archiving completes and archives them; Recurring Tasks leave the list and stay live.

## Done

- Server slice: migration `029-task-lists.sql` (additive: `task_lists`, `tasks.list_id` ON DELETE SET NULL), `/api/task-lists` (GET, POST), `/api/task-lists/[id]` (PATCH, DELETE), `/done`, `/archive`; `listId` on the Task wire; 9 db tests.

## Needs doing

- Web UI: create a list, move Tasks in, single-row or expanded display, check/archive actions with Undo.
- Android: same DTO fields and list row (needs the owner's PC build).
- TaskFocus: map a list to a Project by name (their side).
- Note: uncheck reopens every completed Task in the list (no per-list record of which ones the list completed).
