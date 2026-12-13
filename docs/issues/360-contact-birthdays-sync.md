# 360 — Android: birthdays from and to phone contacts

Status: done (on-device check open)
Roles: feature · android
Source: owner request 2026-12-13 ("Sync bdays from and to contacts").

## Model

No new column. A **birthday** in FamilyPlanz is an Event that is all-day, repeats yearly (interval 1) and is titled like one person's birthday: `Sam's birthday` (also read: `Sam’s bday`, `James' birthday`, `Sam birthday`, `Birthday: Sam`, a leading emoji). Imports write `<Name>'s birthday`. The series starts on the birth date when the contact has a year, else on that day in 2000 (a leap year, so 29 Feb works). The web reads the same convention in `calendar.birthday.rules.ts` (#361).

## Done

- `READ_CONTACTS` + `WRITE_CONTACTS` in the manifest, asked at runtime from a **Contact birthdays** card under Settings › Phone calendar (same four permission states as the calendar card). Nothing is read until a button is tapped.
- **Add contact birthdays to FamilyPlanz**: contacts' `TYPE_BIRTHDAY` rows (`YYYY-MM-DD`, `--MM-DD`, `YYYYMMDD`, `M/D[/YYYY]`) go out as one yearly all-day VEVENT each through `/api/import/preview` → `/commit` into the picked calendar. Skipped: contacts imported before (lookup key → event id, persisted), names that already have a FamilyPlanz birthday, a second contact with the same name.
- **Add FamilyPlanz birthdays to contacts**: one year of `GET /api/events` (62-day chunks), birthdays picked out by the rule above, matched to a contact by full name (case, accents, punctuation ignored). A birthday row is added only when the contact has none; a different day already on the contact is reported, never overwritten; two contacts sharing the name are reported, not guessed; birthdays that came from contacts are not written back.
- Inline result with counts plus conflicts, unmatched names and errors.
- Pure logic JVM-tested: `BirthdayModelTest`, `BirthdayPlannerTest`, `BirthdaySyncTest` (`apps/android/app/src/test/kotlin/com/familyplanz/app/birthdays/`).

## Needs doing

- On-device check: Google contacts with and without a birth year; a contact on a read-only account.
- The Compose card and `AndroidContactsGateway` were not compiled in the cloud container (no Android SDK); run `gradlew :app:testDebugUnitTest detekt` on the dev box.
