# 340 — Admin: resolve all open bug reports at once

Status: done

Owner (voice): "And the admin allow, um, resolving all current tasks." — said
right after pasting the `/admin/bugs` "BUG REPORTS EXPORT" (Open: 8). Read as:
let the admin close every open bug report in one go. (Alternative reading — an
admin resolving all of a user's _tasks_ — not built.) Confirmed 2026-12-13:
the owner asked for "resolve all in bug reports and phrases"; phrases followed
in #352.

## Done

- `POST /api/admin/bugs/resolve` (`feedback.resolveBugReportsEndpoint`): body
  `{ ids? }`; no `ids` = every open report, listed `ids` = only those still
  open. One `UPDATE … WHERE resolvedAt IS NULL`, same stamps as the single
  resolve (`status='resolved'`, `resolvedAt`/`updatedAt` = `ctx.clock.now()`);
  already-resolved rows keep their old stamp. Answers `{success, count, ids}`.
- `POST /api/admin/bugs/reopen` (`reopenBugReportsEndpoint`): the Undo; body
  `{ ids }` (non-empty), reopens only resolved rows.
- Both `auth: 'admin'` (401 signed out, 403 non-admin) plus the service-level
  `actor.isAdmin` gate; `/api/admin/**` is also under the hook's admin gate.
- `/admin/bugs`: "Resolve all open (N)" via kernel/ui `ConfirmAction` asking
  "Resolve all N open bug reports?"; per-card checkboxes + "Resolve selected
  (K)". Both optimistic (rows + export text move at once), all resolve controls
  held while in flight, toast "Resolved N bug reports" with Undo → "Reopened N
  bug reports"; refusal rolls back with the server's copy.
- No DDL: the table has no `resolvedBy` column, so none is recorded.
- Tests: `feedback.http.db.test.ts` (bulk + reopen authz/scope/count),
  `feedback.register.state.test.ts` (bulk, selection, rollback, Undo),
  `feedback.rules.test.ts` (pure list moves, count label),
  `AdminBugRegister.svelte.test.ts` (confirm, cancel, selected, Undo).

## Needs doing

- Android admin screen has no bulk action (apps/android untouched).
