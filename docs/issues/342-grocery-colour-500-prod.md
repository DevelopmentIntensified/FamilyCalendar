# 342 — Setting a grocery store colour 500s on prod

Status: done

Prod reports: "[auto-filed 500] Failed to set the colour" on `/api/groceries/colours`
(2026-11-17 and 2026-12-06, same bug).

## Done

- Root cause (prod = `main`): `src/lib/server/db/actions/groceries.ts:295-301` on
  origin/main upserts a FAMILY colour with
  `onConflictDoUpdate({ target: [familyId, storeKey] })` and no `targetWhere`. The
  only unique index on those columns is the PARTIAL
  `grocery_store_colours_family_store_unique ... WHERE family_id IS NOT NULL`, so
  Postgres cannot infer the arbiter and every family-scope write throws
  `42P10 there is no unique or exclusion constraint matching the ON CONFLICT
specification` → the route's catch answers 500 "Failed to set the colour". The
  group colour picker defaults to "Everyone" (family scope) for anyone in a
  family, so most picks hit it. Personal writes were fine (they name the predicate).
- Verified read-only against prod Neon (main branch): table + both partial
  indexes exist and match the code; `grocery_store_colours` has 0 rows (no colour
  write has ever landed); `EXPLAIN` of the legacy statement reproduces 42P10, the
  same statement with `WHERE family_id IS NOT NULL` plans with arbiter
  `grocery_store_colours_family_store_unique`. Vercel runtime logs for the report
  dates are past the plan's retention, so no stack trace was available.
- Already fixed on `test`: fd7ea7e (2026-11-21, "Q-039 B family store colour
  write lands (golden first)") — `groceries.repo.server.ts › upsertGroceryColour`
  names `targetWhere` on both branches; pinned by
  `groceries.http.db.test.ts › PATCH /api/groceries/colours › writes a family
colour — #086 fixed: the upsert names its index predicate` and
  `groceries.repo.db.test.ts › upsertGroceryColour`. Re-run green 2026-12-11.
- No schema change needed (no DDL). Android calls the same `PATCH` route, so it is
  fixed by the same server change.

## Needs doing

- Prod stays broken until `test` is merged into `main` (owner's release call).
