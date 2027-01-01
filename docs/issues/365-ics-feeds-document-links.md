# 365 — ICS feed subscriptions and document links

Status: done (needs the McKinney Ave leases app to publish its feed, then an end-to-end check)
Roles: feature · web · server
Source: owner roadmap 2027-01-01 step 3 ("leases … sync with my calendar", "some way of referencing different cloud docs"); owner confirmed leases stays a separate app with an ICS feed.

Rules and behaviour: [calendar README › ICS feeds and document links](../../src/lib/domains/calendar/README.md#ics-feeds-and-document-links).

## Done

- Migration `031-ics-feeds-document-links.sql` (additive): `ics_feeds`, `ics_feed_events` (feed UID ↔ Event), `document_links`.
- `/api/feeds` (list, subscribe, unsubscribe, sync). Feed read once before saving; sync matches by UID, adds, updates in place, removes dropped entries, keeps a deleted one out.
- `/api/events/[id]/links` and `/api/tasks/[id]/links`: titled http(s) links, 20 per target.
- Account › Calendar: Calendar feeds card. Event sheet and task detail: Documents list.
- Tests: rules, repo, service, http (events and tasks), state.

## Needs doing

- Leases app: publish a private `.ics` feed (lease start/end, rent due, renewal, inspections); subscribe to it on test.familyplanz.com.
- Automatic refresh: sync is manual today; a cron sweep over `ics_feeds` is the next slice.
- Android: show the Documents list (web only for now).
- Nextcloud/Paperless pickers build on `document_links`.
