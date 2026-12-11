# 343 — Grocery store field: type-ahead drop-down with "Add new"

Status: done

Prod report (2026-11-17): "allow setting store from drop-down that searches past as
type and then add new if not exists".

## Done

- Not on test before this: the web store field was a free-text input with a native
  `<datalist>` (open-list stores only, filtered against the whole comma list, shown
  unreliably on mobile); Android's store field had no suggestions at all.
- Web: `ui/GroceryStorePicker.svelte` (ARIA combobox) on the add form and the
  row's inline store editor. Type-ahead over the family's previously used stores
  (#341's history) on the comma segment being typed (prefix → word-start →
  anywhere), chosen stores excluded, "Add “<typed>”" when no exact match; tap or
  arrows + Enter picks (Enter only picks while an option is active, so the add form
  still submits), Escape closes. Logic in `groceries.stores.rules.ts`
  (`groceryStoreOptions`, `groceryStoreInputWith`); state `storeOptions`,
  `editStoreOptions`, `pickStore`, `pickEditStore`.
- Android: `GrocerySource.stores()` (`GET /api/groceries?scope=&stores=1`, both
  scopes on load), `GroceryStoreOptions.kt` (port of the rules, mirrored table in
  `GroceryStorePickerTest.kt`), `StoreOptionList` under the add form's store field
  and the inline store editor; `GroceriesUiTest` covers pick + Add.

## Needs doing

- Nothing.
