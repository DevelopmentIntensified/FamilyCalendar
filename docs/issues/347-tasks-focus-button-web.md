# 347 — Tasks: the focus (play) button does nothing on the web

Status: in-progress

Source: prod bug report on `/calendar/tasks` — "Fix task focus to work when focus is clicked in family planz". Not fixed on `origin/test`.

## Diagnosis

- The row's play button called `TasksPageState.toggleFocus`, which only POSTed a **device command** to `/api/taskfocus/commands` (#079) — a request for the TaskFocus *desktop* app to start its clock.
- With no desktop running (the usual case on a phone or another computer) nothing ever starts: the row showed "Focusing" for the 4 s settle, then the re-read dropped the optimistic override and the row went back to idle. The click looked dead. `tasks.page.state.test.ts` even asserted that revert.
- The page load never carried the caller's own focus sessions (#293's overlay was on `GET /api/tasks` only), so the web could neither show nor stop a session.

## Done

- The play button now times focus **on the web**: `POST /api/taskfocus/sessions {taskId, startedAt}` opens a session (the phone's #293 channel), stop is `PATCH …/sessions/[id] {endedAt}`. One session at a time: starting another task stops the running one first. Toasts name the task. `tasks.page.state.svelte.ts`, `tasks.api.ts`.
- The page load paints `phoneFocusMinutes` / `phoneFocusStartedAt` / `phoneFocusSessionId` on the rows (`tasks.http.server.ts`; the overlay names the open session — `summarizePhoneFocus`). Test: `tasks.page.http.db.test.ts`.
- The desktop path stays: `focusOnDesktop` (and a desktop-run focus still stops through the desktop).

## Needs doing

- Android: confirm its row control uses the session channel (it should, per #293).

Web UI done: the row's play/stop reads the session (`phoneFocusStartedAt` before the desktop's `focusStartedAt`), the focus chip adds web/phone minutes to the desktop's.
