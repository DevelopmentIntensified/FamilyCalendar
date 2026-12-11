# 333 — Tasks page: prototype C top + prototype A list (web + Android)

Status: in-progress

Owner, 2026-12: "For the tasks, I want to use prototype A plus C: use the prototype top from C and the task list from A." Prototype: `src/routes/(calendar)/calendar/tasks/prototype/+page.svelte` (`?v=a`, `?v=c`). Owner add-on: "make sure the mobile app reflects what the changes to the task list look like."

## Done

- Quick-add detail chips (C): Today / Tomorrow / Weekend, who it is for (You, each member, Family), the priority cycle (Normal → High → Low), ↻ Weekly. Each chip is a fallback the typed phrase overrides (`@name`, `!priority`, a cadence) — `tasks.quickadd.rules.ts`, `tasks.quickadd.state.svelte.ts`.
- Fix: the due shortcuts mutated the clock's Date in place (`setQuickDate`).

## Needs doing

- C top: header, quick-add card, people / status / category chip rows, the other filters (search, #tag, sort, scope) in C's chip language.
- A list: Top 3, Today / Upcoming / Later columns, A's row (check, title, markers), done rows struck through.
- Android port.
