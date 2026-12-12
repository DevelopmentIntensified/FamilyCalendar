# 349 — Phone month grid: busy days become one mark per item

Status: done

Owner idea (2026-12): "On mobile, the more events on a day, we shrink events to
colored icons so we can still see how many and what types they are."

## Done

- Found on test before this: the phone month cell (72px tall, 51.7px wide at 412px)
  left 33.7x24px under the 28px disc. One chip fit; a second was squashed (3 chips at
  6-7px each), and from 4 items the 32px `+N more` button ate the whole chip area
  (0px), so a busy day showed nothing readable. Desktop cells are unchanged.
- Density rule (`calendarPage.grid.rules.ts` `monthCellDensity`,
  `MONTH_CELL_NARROW_CAPACITY = { chips: 2, icons: 9 }`): below md and outside
  Selection mode the cell padding drops to 4px top/bottom and the disc to 24px, which
  leaves 33.7x38px. Two glyph chips (18-20px plus a 2px gap) fit, so a day with up to
  2 items keeps chips. From 3 items EVERY item becomes a mark: calendar's 10px kind
  glyph (`CalendarMark`) in the row's calendar colour (`calendarChipRowOf` →
  `chipSurfaceStyle`; a due task stays uncoloured), 3 per row with 2px gaps (34px),
  3 rows (34px). From 10 items: 8 marks + a `+N` token in the ninth slot.
- Accessibility: marks are `aria-hidden`; on a phone the cell's name appends the count
  (`monthCellSummary`): `Open 12-05-2026 — Dec 5, 6 items: 4 events, 2 tasks`. The tap
  still opens the Day actions sheet. The phone `+N more` button no longer shows outside
  Selection mode (the sheet's "View this day's events" covers it).
- Selection mode keeps chips (each event must stay selectable); md+ month, week, day and
  list views are unchanged.
- The Key adds one line: "Busy days show one mark per item on a phone — the same shapes
  and colours, with +N for any that do not fit."
- Android: same rule in `model/MonthLayout.kt` (`cellDensity`, `cellSummary`,
  `NARROW_CELL_CHIPS = 2`, `NARROW_CELL_ICONS = 9`; JVM `MonthCellDensityTest`), and
  `CalendarMonthGrid.kt` draws `ChipKindMark`s 3×3 (4dp vertical padding, 24dp disc),
  hidden from TalkBack, with the summary in the cell's content description.
- Tests: rule tables (web + Android), `MonthCell.svelte.test.ts` (chips vs marks, kinds
  and colours, aria summary, +N, tap, Selection, desktop), the Key line in
  `CalendarViews.svelte.test.ts`.

## Needs doing

- Nothing. Follow-up if wanted: tint an overdue task's mark red (its chip turns red;
  the mark stays slate-400 because `CalendarMark` owns the glyph class).
