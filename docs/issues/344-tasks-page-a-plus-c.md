# 344 — Tasks page: prototype C top + prototype A list (web + Android)

Status: in-progress

Owner, 2026-12: "For the tasks, I want to use prototype A plus C: use the prototype top from C and the task list from A." Prototype: `src/routes/(calendar)/calendar/tasks/prototype/+page.svelte` (`?v=a`, `?v=c`). Owner add-on: "make sure the mobile app reflects what the changes to the task list look like."

## Done

- Quick-add detail chips (C): Today / Tomorrow / Weekend, who it is for (You, each member, Family), the priority cycle (Normal → High → Low), ↻ Weekly. Each chip is a fallback the typed phrase overrides (`@name`, `!priority`, a cadence) — `tasks.quickadd.rules.ts`, `tasks.quickadd.state.svelte.ts`.
- Fix: the due shortcuts mutated the clock's Date in place (`setQuickDate`).
- Web C top: the shared header (👪 Tasks, open · completed), C's quick-add card (dashed +, one line, round Add, chip row) keeping the parse preview, paste-a-list, date picker, More, ? tips and Smart tasks; C's filter section — people chips (Anyone / Mine / Created by me / each member), status chips with counts, category chips, due chips; search, #tag, sort and scope behind C's "Filters" chip; "Reset filters" — `ui/TaskQuickAdd.svelte`, `ui/TaskFilters.svelte`.
- Web A list: Top 3 strip, Today / Upcoming / Later columns with hints and "N open", A's row (round check, title, priority · due · recurring · who markers, red-tinted late rows, struck-through done rows) plus the real facts (focus, event, category, tags, pending handoff) and actions (accept/decline, focus, ⋯ menu: edit / skip / inactive / focus on desktop / select, delete); A's empty states — `ui/TaskList.svelte`, `ui/TaskRow.svelte`, `tasks.overview.rules.ts`. Optimistic completion now shows on the row itself; one-off completion toasts carry Undo (the prototype's toast).
- Tests: `tasks.overview.rules.test.ts`, `tasks.page.state.test.ts`, `ui/TasksScreen.svelte.test.ts`.

## Needs doing

- Android port.

Assumptions: "the task list from A" includes A's Top 3 strip; the status chips (All / Overdue / Today / Up next / Done, #332's one Done filter) stay as a chip row instead of C's "Show done" checkbox; C's swipe gestures and Snooze are not carried (C's list was not chosen); the row actions reveal on hover with a fine pointer and stay visible on touch.
