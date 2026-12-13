# 354 — Desktop month grid: busy days keep titles, then a row of marks

Status: done

Owner ask (2026-12): crowded desktop month cells look cramped; follow the phone's
strategy (#349) while keeping events visible and clickable.

## Done

- Found on test before this: a desktop cell (92px at md, 104px at lg) leaves 44/56px
  under the 28px disc, but the cell drew up to 3 event chips + 2 task chips + a
  `+N more` line. Flex let every chip shrink, so 4+ items overlapped (chips 6-13px
  tall, titles clipped).
- Rule (`calendarPage.grid.rules.ts` `monthCellWideLayout`, `MONTH_CELL_WIDE_CHIP_ROWS
  = { md: 2, lg: 3 }`, `monthCellMarkSlots`): events then tasks, one list. While every
  item fits as an 18px chip, all chips. Past that, the first `rows - 1` stay chips and
  the last chip row becomes a row of 16px marks (calendar's kind glyph in the row's
  calendar colour, a light tint of it behind). Marks per row = the measured chip-area
  width / 18px (ResizeObserver; 4 when unmeasured). When marks overflow, the last slot
  is a `+N` button that opens the day's list.
- Every mark is a button: `title` = the item's title (hover), `aria-label` = the chip's
  tooltip (or `Due task: …`), click opens that event/task, never the day.
- Chips are `shrink-0`: nothing squashes; the fixed-height cell clips instead.
- Selection mode keeps the old chips + `+N more` (each event must stay selectable).
  Phones are unchanged (#349).
- The Key's busy-day line mentions the desktop behaviour.
- Tests: rule table + slot math (`calendarPage.grid.rules.test.ts`), `MonthCell.svelte.test.ts`
  (#354 block: chips while they fit, mark row, md vs lg, mark open targets, `+N`,
  no-shrink, Selection).

## Needs doing

- Android tablets: `model/MonthLayout.kt` has no wide-cell rule yet (only the phone one).
