# 341 — Grocery store field shows nothing to choose from

Status: done

Prod report (2026-12-06): "item search on store not showing items to choose from".

## Done

- Root cause: the store field's suggestions came only from stores on OPEN items
  (prod `src/routes/(calendar)/calendar/groceries/+page.svelte:129`; test
  `groceries.list.state.svelte.ts` `knownStores = groceryStoreNames(allItems)`).
  Check everything off (or start a fresh list) and the field had nothing to offer,
  although Store Memory and checked-off items remember every shop. The native
  `<datalist>` also filtered on the whole comma list and shows unreliably on mobile
  (that half is #343). Present on test before this fix.
- Server: `listGroceryStoreUses` (repo: Store Memory counts + every item's stores,
  checked-off included, per scope), `listGroceryKnownStores` (service, ranked by
  `rankGroceryStores`), `GET /api/groceries?scope=&stores=1` → `{ stores }`, and a
  fourth page-load leg `knownStores` (both scopes, degrades to `[]`).
- Page state: `knownStores` = history first, then shops only the open list knows;
  stores written this session stay pickable after their item leaves.
- Tests: `groceries.stores.rules.test.ts`, repo/service/http db tests,
  `groceries.list.state.test.ts`, `GrocerySideRail.svelte.test.ts`.
- Android: the store field had no suggestions at all; ported with #343.

## Needs doing

- Nothing. Prod picks this up with the next test → main merge.
