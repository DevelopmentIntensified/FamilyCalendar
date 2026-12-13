# 333 — Calendar view-switch icons + Key strip clear of the + button

Status: done

Owner feedback (mobile screenshot of /calendar, Android Chrome ~412px): the
Month/Week/Day switch showed three near-identical filled squares and a ≡; the
Key strip at the bottom looked covered by the floating + button.

## Done

- `CalendarToolbar.svelte`: Month/Week/Day/List now use distinct outlined icons
  in the toolbar's own style (24px viewBox, stroke 2, currentColor): one
  calendar frame with a dot grid (month), seven-day columns (week), one block
  (day); a bulleted list (list). Each button keeps `aria-pressed`, gains
  `title="<View> view"`, and its hit area is stretched to 44px tall with an
  `after:` overlay so the bar stays 40px (#326/#327). Only place these icons
  render (grep).
- `CalendarKeyStrip.svelte`: dropped the mobile `pb-24 pr-24` gutter that
  squeezed the claim into a narrow column with the + button parked on the
  card; the key is a plain full-width card. The page's bottom reserve
  (`CalendarPage` `pb-24` + shell main `pb-28` = 208px > the button's 160px
  footprint) lets it scroll fully clear: at 412x915 and 360x780 the key's
  bottom ends 81px above the button at full scroll (Playwright).
- Tests: `CalendarToolbar.svelte.test.ts` (distinct outlined icon + name +
  pressed state + 44px hit area per view), `CalendarViews.svelte.test.ts`
  (key full width, page keeps its bottom reserve).

## Needs doing

- Nothing. A fixed FAB can still pass over any content mid-scroll (inherent);
  revisit if the owner wants the FAB to hide while scrolling.
