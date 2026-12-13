# 350 — Tasks: tidy the toolbar (one control row, one status row, Filters panel)

Status: done

Source: owner feedback on the Android Tasks screen at 380 dp ("Woah, let's tidy this up"): four rows of chips above the list (people, status, category, due), "2 tasks" printed twice, Overdue offered as both a status and a due chip, and the Top 3 title cut to a few words with a stray priority dot. Applies to web (mobile and desktop) and Android. Builds on #344 and #348 (branch `ui/tasks-a-plus-c`).

## Done

- Web rules (`tasks.overview.rules.ts`): `TASK_PANEL_DUE_FILTERS` (Any date, Tomorrow, This week, Later, No date — Overdue/Today live on the status row), `taskPeopleLabel`, `taskFilterSummary` (search, #tag, category, due, scope off their defaults; its length is the Filters badge), `taskFilterCategories` (managed categories plus any a task wears). `TasksPageState.filterSummary` and `clearFilter(key)`.
- Web UI: `TaskFilters.svelte` is one control row (`TaskPeopleMenu.svelte`: "👪 Anyone ▾" menu with Anyone / Mine / Created by me / each member, `menuitemradio`, arrow keys, Esc returns focus; then Select and "Filters · N"), one status row (scrolls sideways on a phone), the Filters panel in the kernel `Sheet` (bottom sheet on a phone, dialog from `sm`; focus trapped, returns to Filters) holding search, #tag, category, due, scope and sort, and one line of removable summary chips with Reset. The visible "N tasks" line under the toolbar is gone (count lives in the header card; an `sr-only` live line still announces changes). Top 3 card titles wrap to two lines, then clamp.

- Android: `TaskOverview.kt` adds `PANEL_DUE_FILTERS`, `TaskQuery.peopleLabel`, `filterSummary` / `TaskFilterChip` / `TaskFilterKey` and `clearing` (`TaskOverviewTest`); `TasksViewModel.clearFilter` behind `TaskActions.onClearFilter`. `TaskToolbar.kt` is one control row (`people-chip` "👪 Anyone ▾" dropdown with Anyone / Mine / Created by me / each member, radio semantics; `select-mode`; `filters-toggle` "Filters · N"), the status row and the `filter-summary` line (each chip clears its axis, Reset); `TaskFiltersSheet.kt` is a `ModalBottomSheet` with search, #tag, category, due, scope, sort and "Show N tasks" (focus goes back to Filters). The list's "N tasks" bar is gone (count in the header card). `TaskTopThree.kt`: the title takes the width (2 lines, then ellipsis); priority dot + word and the due chip sit inline below. `TaskOverviewUiTest` covers the control row, count once, the people menu, the sheet + summary chips and the Top 3 title (native graphics, 380 dp).

## Needs doing

- Nothing. Owner to review the screenshots.
