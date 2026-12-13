# 337 — Day actions sheet: restore the legacy event rows

Status: done

Owner, Android Chrome (~412px), test.familyplanz.com: "I need the UI to just
look like it used to. It looks a bit, I don't know, small. All of the events,
and it's not easy to navigate on mobile."

## Root cause

The v2 port (`d1173f1`, `screens/calendarPage/ui/DayActionSheet.svelte`) put
the month grid's `CalendarChip` (11px text, its own button) inside each row
button, repeated "by <name>" under it, capped the list in a nested
`max-h-[30dvh] overscroll-contain` scroller, and rendered the date heading
straight into the Sheet body with no side padding.

## Done

- Rows restored from the legacy component (`d1173f1^:src/lib/components/calendar/DayActionSheet.svelte`):
  one full-width button per Event in its calendar's chip shell (colour rail /
  outline), the kind mark, the title with RSVP + attendance pills, then the
  time range and a single "by" line; chevron. No nested button.
- Larger than legacy for the owner's "small": 56px min row height, 16px title,
  14px time line; action cards 56px min, 16px labels.
- Date heading in a padded header strip (legacy `px-4 py-3`, border below);
  actions in a padded block. No inner scroller: the Sheet body scrolls it all.
- Kept everything added since: kernel Sheet (orange header, swipe, focus
  trap), the four actions, the "read the day before closing" fix.
- Tests: `DayActionSheet.svelte.test.ts` (single button, ≥44px, title size,
  time range, one "by", calendar colour, padded heading, tap opens + closes),
  `e2e/mobile/SheetScroll.test.ts` day-sheet case.

## Needs doing

- Nothing. Seen while testing, not touched: `e2e/mobile/DayTap.test.ts`
  expects an `h3` per event in DayEventsModal, which the v2 modal no longer
  renders (pre-existing failure).
