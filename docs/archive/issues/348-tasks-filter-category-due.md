# 348 — Tasks: filter by category and by due

Status: done

Source: prod bug report on `/calendar/tasks` — "Need to be able to filter by category, and filter by due." Neither existed on `origin/test`: the list had owner, scope, tag, search and the time chips (All / Overdue / Today / Up next / Done), but no category axis and no due window past "Up next".

## Done

- Web rules: `matchesTaskCategory` (`all`, a name case/space-insensitive, `''` = uncategorized) and `matchesTaskDue` (`any`, overdue, today, tomorrow, this week, later, no date) in `tasks.overview.rules.ts`; wired in `TasksPageState` (`setCategoryFilter`, `setDueFilter`, part of `anyFilterActive` and `resetFilters`).

- Android: `TaskQuery.category` / `.due` (and `.member` for the people chips) applied in `applyTaskQuery`; category and due chip strips in `TaskFilters` (`TaskOverviewTest`, `TaskOverviewUiTest`). The phone's category chips list only categories some task wears.

## Needs doing

- Nothing.

Web UI done: category chips (All, each category, Uncategorized) and due chips (Any date, Overdue, Today, Tomorrow, This week, Later, No date) in the C top section (`ui/TaskFilters.svelte`).
