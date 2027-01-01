# 363 — Link tasks to events, bills and shopping

Status: in-progress

Source: owner 2027-01-01 — tasks tied to events and vice versa, to bills and to shopping; plan step 2 (task lists thread owns 029/032).

## Decisions

- One generic `entity_links` table (migration 030), unordered pair in canonical order, always a Task on one side. `tasks.eventId` (the event checklist) stays as is.
- Deleting either item removes the link through database triggers; a link never deletes an item.
- Bills are parked (no code, no UI): a Bill end is supported by the API and shown as a chip, but no screen creates or lists Bills yet.

## Done

- Server: migration `030-entity-links.sql`, `/api/links` (GET, POST, DELETE), tasks `listReadableTasks`, groceries `listReadableGroceryItems`, 19 tests.
- Web: the "Linked" block in the task sheet and on the event page (chips, unlink, picker for events and shopping items, or Tasks).

- Checking off a shopping item completes a linked open Task once ALL its linked items are checked (groceries' optional `groceryLinks` port, wired in `app/ports.server.ts`; never reopens, skips recurring).
- Linked tasks on the shopping page (🔗 on each item).
- A Task's due date can follow its Event's start (migration 033, `PATCH /api/links/[id]`, 📅 toggle on the chip; calendar's optional `eventLinks` port moves it when the Event start changes).

## Needs doing

- Side effect: marking a Bill paid completing its Task (Bills are parked).
- Android: same DTO and a Linked row (needs the owner's PC build).
- Link counts on Task rows, and the Task list's `?linked=` reads for TaskFocus.
