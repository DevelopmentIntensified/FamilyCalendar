# 334 — Guest must log out before they can log in

Status: done

Source: in-app bug report 2026-10-28 (test.familyplanz.com): "[Account] Shouldn't have to logout of guest account to login".

## Evidence (origin/test, v2 domains layout)

Server side already lets an Anonymous Account log in: `/login` load (`src/lib/domains/access/access.pages.http.server.ts` `loginPage`, `isLoggedIn: isRegisteredPerson(actor)`) shows the form to a guest, and the login flows stash the guest for `/merge-guest` and swap the session. The block was the UI: a guest session counts as signed in for the shell, so no Log in entry ever renders.

- `src/lib/screens/shell/ui/ShellNavbar.svelte:47` / `ShellMobileMenu.svelte` `isLoggedIn = user !== null` (true for a guest) → profile menu / mobile menu with only Logout; "Sign In" lives in the signed-out branch.
- `src/lib/screens/shell/ui/ShellProfileMenu.svelte`: no Log in row for a guest.
- `src/lib/domains/marketing/ui/MarketingProfileMenu.svelte` / `MarketingMobileMenu.svelte`: same on marketing pages.
- Guest countdown (`src/lib/screens/shell/ui/ShellNotices.svelte`) only offered Claiming (`/claim`).

Only way to reach a login form: Logout (drops the guest session) → `/login`.

## Done

- Shell + marketing profile menus and mobile menus: guest gets "Log in to my account" → `/login` (registered users unchanged). Tests: `ShellProfileMenu.svelte.test.ts`, `ShellMobileMenu.svelte.test.ts`, `MarketingHeader.svelte.test.ts`.
- Guest countdown notice (normal + urgent): "Already have an account? Log in". Test: `ShellGroupFrame.svelte.test.ts`.
- `/login` load adds `isGuest`; `LoginScreen` shows a guest "Log in to your existing account. Afterwards we'll ask whether to merge the guest calendar…" and "Back to my guest calendar" instead of "Start planning — no account needed". Tests: `LoginScreen.svelte.test.ts`, `access.pages.http.db.test.ts` (Docker Postgres).
- e2e: `e2e/login/GuestLogin.test.ts`.
- Guest data: unchanged existing flow — login stashes the guest, `/merge-guest` offers merge or skip (CONTEXT.md: never silent merge).

## Needs doing

(none)
