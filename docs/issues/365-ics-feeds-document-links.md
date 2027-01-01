# 365 — ICS feed subscriptions and document links

Status: done, Android build unchecked (needs the McKinney Ave leases app to publish its feed, then an end-to-end check)
Roles: feature · web · server
Source: owner roadmap 2027-01-01 step 3 ("leases … sync with my calendar", "some way of referencing different cloud docs"); owner confirmed leases stays a separate app with an ICS feed.

Rules and behaviour: [calendar README › ICS feeds and document links](../../src/lib/domains/calendar/README.md#ics-feeds-and-document-links).

## Done

- Migration `031-ics-feeds-document-links.sql` (additive): `ics_feeds`, `ics_feed_events` (feed UID ↔ Event), `document_links`.
- `/api/feeds` (list, subscribe, unsubscribe, sync). Feed read once before saving; sync matches by UID, adds, updates in place, removes dropped entries, keeps a deleted one out.
- `/api/events/[id]/links` and `/api/tasks/[id]/links`: titled http(s) links, 20 per target.
- Account › Calendar: Calendar feeds card. Event sheet and task detail: Documents list.
- Tests: rules, repo, service, http (events and tasks), state.
- Daily refresh: `refreshAllFeeds` runs inside the existing `/api/cron/tasks-sweep` (Vercel Hobby allows two crons; self-host cron already calls it). Longest-unsynced first, 100 per run; runs on production deployments only.
- Android: Documents section on the event sheet and the task edit dialog (`DocumentLinksSection`, `DocumentLinkSource`); wire contract test `DocumentLinkContractTest` (run green on a scratch JVM project; the Compose part is not compile-checked here, owner's PC build is the gate).

## Needs doing

- Leases app: publish a private `.ics` feed (lease start/end, rent due, renewal, inspections); subscribe to it on test.familyplanz.com.
- Android: build on the PC, check the Documents section on an event and a task.
- Nextcloud/Paperless pickers build on `document_links`.
