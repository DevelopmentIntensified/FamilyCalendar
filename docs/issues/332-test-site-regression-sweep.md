# 332 — test.familyplanz.com regression sweep (2026-11-30)

Status: in-progress

## Done

- /family/invitations crashed (each_key_duplicate): kernel `Breadcrumbs` keyed crumbs by label; a guest with no family got "Family › Family". Keyed by index; the no-family crumb is dropped.
- Same hazard fixed in `FamilyHubBreadcrumbs` (a family named "Family", or with no name, crashed /family/[id]), event-detail guests (same-name guests), Stats rows.
- Empty `<title>` on /calendar, /calendar/tasks, /calendar/notifications, /calendar/import, /claim, /merge-guest, /account/verify-email, /family, /family/invitations, /family/tasks, /family/[id], /calendar/event/[id]. All now "<Page> - Family Planz"; /about, set-new-password and groceries brought to the same form.
- Pricing: Lifetime note said "Less than $1/month over 10 years" ($150/120 = $1.25) → "About $1.25/month over 10 years".
- Marketing footer: Privacy link added; "FamilyPlanz" → "Family Planz".
- Marketing mobile menu: Escape closes it; hamburger carries `aria-expanded`.
- Pricing Family CTA used primary-500; now primary-600 like every other primary button.

- Calendar: whole-series edit from a later occurrence re-anchored the master (data loss) — server applies only the delta; edits keep recurrenceByDay/interval/count/until/reminder; series card dates from the master; ?edit opens the form; start change keeps duration; week grid gutter aligned; Day toggle; 12h hour labels; dev notes removed from series card/import; print/list/dashboard spacing; edit sheet footer pinned.
- Account/family/tasks/groceries: ads consent written OFF on sign-up; UTC time zone option; email-invite failure deletes the minted code and toasts; placeholder emails hidden; dev notes rewritten as user copy (archive, stats, account, family); grocery Move only with a family; recurrence preview wording; navbar Escape + aria-current; "Free" plan wording; report-bug required fields.
- Accessibility (WCAG 2.2 AA, `.claude/skills/accessibility`): primary-600 #dd5822 -> #c2491b (4.93:1); marketing terracotta and amber CTAs darkened; text-slate-400 -> 500 app-wide (not dark mockups); calendar + archive h1; heading order; one <main id="main"> per page; app skip link; Toaster no longer a duplicate landmark / nested live region; scroll-padding under fixed chrome; week grid keyboard scrollable; login aria-invalid; nav labels and aria-expanded.

- Owner follow-ups (2026-11-30): fake claims + testimonials removed from marketing; public changelog brought up to date; task quick-add Enter submits (Shift+Enter newline); "Done" only in the time filter group, counts consistent, recurring check-offs listed; self-assigned tasks out of the Assignments card, "waiting" counts pending only; quick-add parses `!high`/`!!`/`!low`/"important" and consumes "by/before/on/due" before a date (70-row phrase table + 10 pipeline rows).
- Android port (`TaskQuickAdd.kt`): bang tokens, `important`/`not important`/medium-normal keywords, due prepositions consumed with the date, "by the 15th", `priorityStated` on the result. `TaskQuickAddPhraseTableTest.kt` mirrors the web phrase table plus the `normal priority`/`priority: medium` keywords (74 rows + roster + clamp); shared vectors 145, all green. Run on plain JVM (embedded kotlinc + JUnit) — the cloud box has no Android SDK and Maven Central 404s through its proxy, so `gradlew testDebugUnitTest` still wants a local/CI run.

## Needs doing

- Owner decision (consent): live `userSettings.showAdsAsEvents` column DEFAULT is still `true` (sql/migrations 001/003). Code now writes false explicitly, but `ALTER TABLE "userSettings" ALTER COLUMN "showAdsAsEvents" SET DEFAULT false;` plus a data fix for existing rows that were silently opted in needs owner sign-off.
- Email invites on test fail at the provider (Resend refused; check RESEND_API_KEY / NOREPLYEMAIL on the preview env).
- Not fixed: chunk-404 after deploy has no reload fallback; one shared Toaster host instead of per-screen.
