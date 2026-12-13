# 361 — Two-way Lodestone link (dates in, birthdays out)

Status: done (needs Lodestone #6 deployed, then an end-to-end check)
Roles: feature · web · server
Source: owner request 2026-12-13 ("Work with lodestone too for events"); owner picked the two-way option.

Lodestone is the owner's personal CRM (`DevelopmentIntensified/lodestone`). Rules and behaviour: [calendar README › Lodestone link](../../src/lib/domains/calendar/README.md#lodestone-link).

## Done

- Lodestone side: `GET /api/agent/events` lists dates with their people (name, aliases); contact cards carry `aliases` ([lodestone PR 6](https://github.com/DevelopmentIntensified/lodestone/pull/6)).
- Migration `028-lodestone-links.sql`: `lodestone_links` (one per person, sealed token, target calendar, last sync) and `lodestone_event_links` (Lodestone date ↔ Event, `in`/`out`, event id nulled on delete).
- `GET/PUT/DELETE /api/lodestone`, `POST /api/lodestone/sync` (calendar domain). Token tried before saving, AES-256-GCM at rest, never returned.
- Sync pulls every Lodestone date into the linked calendar (yearly when recurring, one-person birthdays as "<Name>'s birthday"), refreshes later changes in place, never re-adds one deleted here; then sends this calendar's birthdays to the exactly-matching Lodestone person who has none (`create_event`, idempotency key per Event).
- Account › Calendar: Lodestone card (address, token, calendar, Save / Sync now / Unlink, inline result).
- Tests: rules (34), repo, service (scripted Lodestone over `ctx.http`), http, state.

## Needs doing

- Merge and deploy Lodestone PR 6, make an agent token there (contacts:read + contacts:write), link on test.familyplanz.com, Sync now.
- Android has no Lodestone card yet (link it on the web; the dates reach the phone like any Event).
- Sync is manual; a daily cron run could follow.
