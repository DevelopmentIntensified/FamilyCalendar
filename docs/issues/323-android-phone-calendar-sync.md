# 323 — Android: import from / export to the phone calendar

Status: done
Roles: feature · android
Source: owner request 2026-12-08 (Android phone-calendar sync; setup prompt after sign-in).

## Done

- `READ_CALENDAR` + `WRITE_CALENDAR` in the manifest, asked at runtime from Settings › Phone calendar. First ask shows a rationale; a refusal after the ask with no rationale left reads as permanent and links to the app's settings page (`CalendarAccess.of`).
- Settings › **Phone calendar** (new Account rail section, `/account#phone`):
  - **Import**: tick phone calendars (`CalendarContract.Calendars`), pick the FamilyPlanz calendar (`GET /api/import`), range today → +30/60/90/180 days (default 60). Phone instances (`CalendarContract.Instances`, recurring series expanded) go out as an .ics through the existing `/api/import/preview` → `/api/import/commit` flow, in batches of 400 (server cap 500). Dedupe: the device key (`eventId@instanceStart`) → FamilyPlanz id mapping is persisted from the commit's `importedEvents` (matched on title + start); the server's own title + start dedupe catches anything the mapping missed; rows this app exported are never imported back.
  - **Export**: `GET /api/events` in ≤62-day chunks, split multi-day rows deduped by id (earliest start kept), sponsored rows skipped. Target is a writable phone calendar or the app's own local "FamilyPlanz" calendar (`ACCOUNT_TYPE_LOCAL`, app as sync adapter, FamilyPlanz id in `SYNC_DATA1`). Re-export updates rows in place via the persisted FamilyPlanz id → phone event id mapping (plus `SYNC_DATA1` on the local calendar); a row deleted on the phone is written again.
  - Inline result: imported/exported/updated/skipped counts and each error.
- One-time "Connect your phone calendar?" card in the signed-in shell (MainActivity banner slot): Connect → permission prompt → Settings › Phone calendar; either answer is persisted.
- Logic kept pure + JVM-tested: `RangeChunks`, `ExportMapper`/`ExportPlanner`, `ImportPlanner`, `IcsWriter`, `PhoneCalendarSync` (fakes), `PhoneCalendarViewModel`, `SyncCopy`, store persistence, card UI (`apps/android/app/src/test/kotlin/com/familyplanz/app/phonecal/`).
- No server changes.

## Needs doing

- On-device check (Pixel): import from a Google calendar, export to the local calendar and to a Google calendar, re-run both.
- Deleting phone rows for events removed from FamilyPlanz is not done (export only inserts/updates).
- Rows exported to someone else's calendar (a Google account) are tracked only in app storage; clearing app data loses that mapping (the next export would duplicate there; the local FamilyPlanz calendar recovers via `SYNC_DATA1`).
