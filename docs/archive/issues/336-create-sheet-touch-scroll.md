# 336 — Create New Event sheet does not scroll on mobile

Status: done

Owner, Android Chrome (~412px), test.familyplanz.com: "I can't scroll down to
see the time or any of the other extra details on mobile."

## Root cause

`CalendarEventForm.svelte` put `min-h-0 flex-1 overflow-y-auto
overscroll-contain` on its `<form>`. The form sits inside kernel `Sheet`'s body,
which is already the scroller (`min-h-0 flex-1 overflow-y-auto`). The body is
not a flex column, so the form's height was never bounded: it was a scroll
container that could not scroll, and `overscroll-behavior: contain` stopped
every touch swipe (and a wheel over it) from chaining up to the body. Same bug
in the edit form (`CalendarEventModal`), which uses the same form.

## Done

- Form is no longer a scroll container; the Sheet body is the one scroller.
- Sheet panel pads `env(safe-area-inset-bottom)` on mobile so the pinned footer
  clears the gesture bar (`viewport-fit=cover` is on).
- Tests: `CalendarEventModal.svelte.test.ts` (create + edit form not a nested
  scroller), `Sheet.svelte.test.ts` (dvh-bounded panel, body scroller,
  safe-area), `e2e/mobile/SheetScroll.test.ts` (real CDP touch swipe on Pixel 7
  reaches Start Time and Location, footer below the last field).
- Verified in Chromium Pixel 7 emulation: before, touch swipes left
  `scrollTop` at 0; after, the body scrolls to the end.

## Needs doing

- Nothing.
