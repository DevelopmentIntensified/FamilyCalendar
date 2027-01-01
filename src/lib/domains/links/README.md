# links

**domain** — Entity links: one generic join between a Task and an Event, a Bill or a Grocery Item, and the "Linked" block that shows and edits them.

Domain words come from [CONTEXT.md](../../../../CONTEXT.md); use them exactly. Architecture rules: [docs/architecture/rules.md](../../../../docs/architecture/rules.md).

## Purpose

- Owns: the `entity_links` table (migration 030), who may link and see a pair, and the resolved "other end" the UI draws as a chip.
- A link is an unordered pair kept in one canonical order, always with a Task on one side. Deleting either item removes its links (database triggers); a link never deletes an item.
- Does not own: the items themselves (tasks, calendar, groceries; Bills have no code, they are parked), a Task's own `eventId` (the event checklist, still tasks'), or any sync with Ledger or Lodestone.

## Files

| file                                               | role      | what it does — and why it exists                                                                                                                                                                                                                                                                                                                                      | tested by                                                      |
| -------------------------------------------------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| [index.ts](index.ts)                               | entry     | Public isomorphic interface: kinds, pair rules, wire types.                                                                                                                                                                                                                                                                                                           | —                                                              |
| [index.server.ts](index.server.ts)                 | entry     | Public server interface: services and the three `/api/links` handlers.                                                                                                                                                                                                                                                                                                | —                                                              |
| [ui/index.ts](ui/index.ts)                         | entry     | Public components: `LinkedItems`.                                                                                                                                                                                                                                                                                                                                     | —                                                              |
| [links.rules.ts](links.rules.ts)                   | rules     | The closed kind set, `canonicalPair` (A,B = B,A), which pairs are allowed (a Task on exactly one side), the per-item cap.                                                                                                                                                                                                                                             | [links.rules.test.ts](links.rules.test.ts)                     |
| [links.contract.ts](links.contract.ts)             | contract  | zod query/body for `/api/links`, the wire rows and the error copy.                                                                                                                                                                                                                                                                                                    | [links.http.db.test.ts](links.http.db.test.ts)                 |
| [links.repo.server.ts](links.repo.server.ts)       | repo      | `entity_links` reads/writes (either-side read, idempotent insert) and the read-only look at `bills` for a Bill end.                                                                                                                                                                                                                                                   | [links.repo.db.test.ts](links.repo.db.test.ts)                 |
| [links.service.server.ts](links.service.server.ts) | service   | `addLink` (idempotent; needs a mutable Task and a visible other end), `listLinks` (hides ends the viewer cannot see), `removeLink` (creator or Task editor). Each end is resolved through its owning module. `completeTasksOfCheckedItem` completes an open Task when all its linked shopping is checked (groceries' `groceryLinks` port calls it after a check-off). | [links.service.db.test.ts](links.service.db.test.ts)           |
| [links.http.server.ts](links.http.server.ts)       | http      | `GET/POST /api/links`, `DELETE /api/links/[id]`: auth, statuses, bodies.                                                                                                                                                                                                                                                                                              | [links.http.db.test.ts](links.http.db.test.ts)                 |
| [links.api.ts](links.api.ts)                       | api       | Typed browser calls for the routes plus the picker's candidate reads.                                                                                                                                                                                                                                                                                                 | [links.state.test.ts](links.state.test.ts)                     |
| [links.state.svelte.ts](links.state.svelte.ts)     | state     | The Linked block's behaviour: load, add, optimistic remove with rollback, cached candidates.                                                                                                                                                                                                                                                                          | [links.state.test.ts](links.state.test.ts)                     |
| [ui/LinkedItems.svelte](ui/LinkedItems.svelte)     | component | The chips and the "+ Link…" picker. Routes mount it through a snippet into the task sheet and the event page.                                                                                                                                                                                                                                                         | [ui/LinkedItems.svelte.test.ts](ui/LinkedItems.svelte.test.ts) |

## Public interface

- `index.ts`:
  - `LINK_KINDS`, `isLinkKind`, `canonicalPair`, `pairRefusal`, `MAX_LINKS_PER_ENTITY` — the pair rules.
  - `LinkKind`, `LinkRef`, `LinkEndWire`, `LinkWire`, `LinkListResponse` — types.
- `index.server.ts`:
  - `addLink`, `listLinks`, `removeLink`, `completeTasksOfCheckedItem` — the use-cases.
  - `setLinkFollowsDate`, `moveFollowingTasks` — a Task <-> Event link may make the Task's due date follow the Event start (migration 033); `PATCH /api/links/[id] {followDate}`.
  - `eventLinksPort` — the adapter wired into calendar's optional `eventLinks` port (an Event's start moved).
  - `groceryLinksPort` — the adapter wired into groceries' optional `groceryLinks` port.
  - `listLinksEndpoint`, `createLinkEndpoint`, `deleteLinkEndpoint` — the `/api/links` handlers.
- `ui/index.ts`:
  - `LinkedItems` — the Linked block (`kind`, `id`).

## How to test

- Whole module: `npm run test:mod -- links`.
- Pure rules: `links.rules.test.ts`. State: `links.state.test.ts` (fake api, no DOM).
- Database: `links.service.db.test.ts` and `links.repo.db.test.ts` (`rollbackTest`), including the delete triggers.
- HTTP: `links.http.db.test.ts` pins status and body.

## Invariants

- (A,B) and (B,A) are one row — `links.service.db.test.ts › is idempotent in either direction`.
- A link needs exactly one Task side — `links.rules.test.ts › pairRefusal`.
- Other people's Tasks, Events, items and Bills are not reachable through a link — `links.service.db.test.ts › keeps other people's…`.
- Deleting one side deletes the link, never the other side — `links.service.db.test.ts › deleting either side…`.

- A checked-off shopping item completes a linked Task only when ALL its linked items are checked, never reopens it, skips recurring Tasks — `links.service.db.test.ts › completeTasksOfCheckedItem`.
- A following Task takes the Event start when switched on and whenever the Event start moves; completed, recurring and listed Tasks keep their date — `links.service.db.test.ts › date follow`.

## Depends on

- May import: family, calendar, tasks, groceries (and lower ranks).
- Owns tables: `entity_links`.
- Reads (join only): `bills` (title, amount, due, paid, and its family scope).
- Calls: `getEventForViewer` (calendar), `getMutableTask` and `listReadableTasks` (tasks), `listReadableGroceryItems` (groceries), `familyIdForActor` (family).
- Called by: the two route pages that mount `LinkedItems` (`/calendar/tasks`, `/calendar/event/[id]`).
