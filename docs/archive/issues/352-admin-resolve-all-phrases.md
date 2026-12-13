# 352 — Admin: resolve all open unmatched phrases at once

Status: done

Owner: "resolve all in bug reports and phrases in the admin pages". Bug
reports already had it (#340); this adds the same to `/admin/nlp`.

## Done

- `POST /api/admin/nlp/resolve` (`feedback.resolveUnmatchedPhrasesEndpoint`):
  body `{ ids? }`; no `ids` = every open phrase, listed `ids` = only those
  still open. One `UPDATE … WHERE resolved = false`; answers
  `{success, count, ids}`.
- `POST /api/admin/nlp/reopen` (`reopenUnmatchedPhrasesEndpoint`): the Undo;
  body `{ ids }` (non-empty), reopens only resolved rows.
- Both `auth: 'admin'` plus the service-level `actor.isAdmin` gate.
- `/admin/nlp`: "Resolve all open (N)" via kernel/ui `ConfirmAction` asking
  "Resolve all N open phrases?"; optimistic (rows + export text move at
  once), per-row Resolve held while in flight, toast "Resolved N phrases" with
  Undo → "Reopened N phrases"; refusal rolls back with the server's copy.
- No "Resolve selected" for phrases (not asked for).
- No DDL.
- Tests: `feedback.http.db.test.ts`, `feedback.register.state.test.ts`,
  `feedback.rules.test.ts`, `AdminPhraseRegister.svelte.test.ts`.

## Needs doing

- Android admin screen has no bulk action (apps/android untouched).
