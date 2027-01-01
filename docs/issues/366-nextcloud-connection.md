# 366 — Nextcloud connection and file picker

Status: done on web and server; Android compiled only by the owner's PC gate
Roles: feature · web · android · server
Source: owner roadmap 2027-01-01 ("calendar also needs next cloud integration for documents").

Rules and behaviour: [calendar README › Nextcloud](../../src/lib/domains/calendar/README.md#nextcloud).

## Done

- Migration `036-nextcloud-connections.sql` (additive): `nextcloud_connections`.
- `/api/nextcloud` (connect, read, disconnect) and `/api/nextcloud/browse`. App-password sign-in, sealed at rest; kept behind a small client so OAuth can replace it.
- Outbound guard: internal addresses refused on the public site, allowed when `ALLOW_PRIVATE_NETWORKS=1` (self-host compose). DNS-resolution check, no redirects. Feed subscriptions now use it too.
- Account › Calendar: Nextcloud card. Documents list: "From Nextcloud" picker, shown only when connected.
- Android: picker in the Documents section (`NextcloudPicker`); wire contract tests.

## Needs doing

- Owner: confirm app password vs OAuth (app password built, easy to swap).
- Connect a real Nextcloud on test and pick a file end to end.
- Android: PC gate run, then check the picker on a device.
