# Status

Short rollup of active work. The full history up to 2026-11-11 is in [archive/STATUS-2026-11-11.md](archive/STATUS-2026-11-11.md).

## Website and server

- **v2 rewrite** on branch `rewrite/v2`. Progress: [rewrite/LEDGER.md](rewrite/LEDGER.md), or run `npm run census` for the live numbers. Design: [architecture/README.md](architecture/README.md).
- Open tickets from before the rewrite are archived. The items the rewrite must honour (security, data integrity, owner decisions) are in [rewrite/carryover.md](rewrite/carryover.md).
- [#334](issues/334-guest-login-without-logout.md) done: a guest (Anonymous Account) can log in without logging out (Log in in menus, guest notice, /login copy; merge offered after via /merge-guest).
- [#344](archive/issues/344-tasks-page-a-plus-c.md) Tasks page: prototype C top + prototype A list, web + Android (done); bug reports [#346](archive/issues/346-tasks-multi-select.md) multi-select, [#347](archive/issues/347-tasks-focus-button-web.md) web focus button, [#348](archive/issues/348-tasks-filter-category-due.md) category + due filters (done); [#345](issues/345-tasks-inactive.md) inactive tasks: code done web + Android, `sql/migrations/026-task-inactive.sql` still to apply.
- [#350](archive/issues/350-tasks-toolbar-tidy.md) Tasks toolbar tidy-up: one control row (people menu, Select, Filters · N), one status row, category/due/search/#tag/scope/sort in the Filters panel, removable summary chips, count once, Top 3 titles get the width; web + Android (done).
- [#332](issues/332-test-site-regression-sweep.md) test.familyplanz.com regression sweep: crash, titles, series-edit data loss, QA + WCAG 2.2 AA fixes; owner decisions open.
- [#333](issues/333-calendar-view-icons-key-fab.md) Calendar view-switch icons + Key strip clear of the + button (done).
- [#340](issues/340-admin-resolve-all-bug-reports.md) Admin bug register: "Resolve all open" + resolve selected, with confirm and Undo (done; owner confirmed bug reports, 2026-12-13).
- [#352](archive/issues/352-admin-resolve-all-phrases.md) Admin unmatched-phrases register: "Resolve all open" with confirm and Undo, same as bug reports (done).
- [#336](archive/issues/336-create-sheet-touch-scroll.md) Create New Event sheet scrolls on mobile touch again (nested form scroller removed) — done 2026-12-11.
- [#337](archive/issues/337-day-sheet-legacy-rows.md) Day actions sheet: legacy event rows restored, larger tap targets, padded heading — done 2026-12-11.
- [#341](issues/341-grocery-store-field-no-options.md) Grocery store field offers the family's previously used stores, not only open items' (done).
- [#342](issues/342-grocery-colour-500-prod.md) Grocery family colour 500 on prod: fixed on test by fd7ea7e, ships with the next merge to main (done).
- [#343](issues/343-grocery-store-combobox.md) Grocery store field is a type-ahead drop-down with "Add new", web + Android (done).
- [#354](issues/354-month-desktop-busy-days.md) Desktop month grid: a busy day keeps the first items as chips (2 at md, 3 at lg) and turns the last row into clickable marks with hover titles, then `+N`; nothing squashes (done).
- [#349](issues/349-month-dense-day-marks.md) Phone month grid: a busy day (3+ items) draws one kind mark per item in its calendar colour, 3×3 then `+N`; cell name says the count. Web + Android (done).
- [#351](archive/issues/351-android-launcher-icon.md) Android launcher icon: production orange mark generated from the brand geometry, inside the 66dp safe zone, with a real themed (monochrome) icon; was the test-teal tile, clipped by round masks (done).

- [#353](issues/353-mcp-server.md) MCP server `/api/mcp` (from PR #5, ported to v2): Streamable HTTP over personal API tokens, 13 tools through the real `/api` endpoints, 401 + `WWW-Authenticate`, 120/min per owner. Phase 2 (OAuth 2.1) open.

## Performance (active tickets)

- [#325](issues/325-calendar-share-target-under-1s-mobile-repeat.md) Calendar month + share-target under 1 s on mobile repeat: server-render the grid and the Quick Add modal, then remove the ADR 0010 §6 exception.

## Android (active tickets)

- [#210](issues/210-native-android-app.md) Native Android app: delta-sync call, Play submission, real-device drive.
- [#280](issues/280-task-categories-taskfocus.md) Task categories ↔ TaskFocus: TaskFocus-side sync.
- [#293](issues/293-phone-focus-sessions.md) Phone focus sessions: Android lane L3.
- [#294](issues/294-android-shell-theme.md) Android shell/theme: owner review of screenshots.
- [#309](issues/309-android-event-form-controls.md) Android event form controls: location suggestions.
- [#323](issues/323-android-phone-calendar-sync.md) Phone calendar sync (Settings › Phone calendar import/export): on-device check still open.
- [#360](issues/360-contact-birthdays-sync.md) Contact birthdays (Settings › Phone calendar): import contact birthdays as yearly events, add FamilyPlanz birthdays to contacts; on-device check open.
- [#361](issues/361-lodestone-link.md) Two-way Lodestone link (Account › Calendar): Lodestone dates onto a calendar, birthdays back to Lodestone; needs lodestone PR 6 deployed.
- [#365](issues/365-ics-feeds-document-links.md) ICS feed subscriptions (Account › Calendar) and document links on events and tasks; needs the leases app's feed for an end-to-end check.
- [#366](issues/366-nextcloud-connection.md) Nextcloud connection (app password) and file picker for document links on web and Android; needs a real Nextcloud for an end-to-end check.
