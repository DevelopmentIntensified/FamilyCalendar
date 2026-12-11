# 334 — Guest must log out before they can log in

Status: in-progress

Source: in-app bug report 2026-10-28 (test.familyplanz.com): "[Account] Shouldn't have to logout of guest account to login".

## Evidence

Server side already lets an Anonymous Account log in (#241: `/login` load + `/login/password`, `/login/email/code`, `/login/email/callback` treat a guest as signed out, stash the guest for `/merge-guest`, swap the session). The block is the UI: a guest session counts as logged in for the shell, so no Log in entry is ever rendered.

- `src/routes/(calendar)/calendar/+layout.svelte:140`, `account/+layout.svelte:11`, `(family)/+layout.svelte:19` render `<Navbar isLoggedIn={true}>`; `(marketing)/+layout.server.ts:19` `isLoggedIn: !!event.locals.user` (true for guests).
- `src/lib/components/Navbar.svelte:98` / `NavbarMobileMenu.svelte:88`: logged in → profile menu with only Logout; the "Sign In" link lives in the signed-out branch.
- `src/lib/components/NavbarProfileMenu.svelte`: no Log in item for guests.
- Guest banner (`calendar/+layout.svelte:247`) only offers Claiming (`/claim`).

Only way to reach a login form: Logout (drops the guest session) → `/login`.

## Needs doing

- Guest profile menu (desktop) + mobile menu: "Log in" link to `/login`.
- Guest banner: "Already have an account? Log in".
- `/login` for a guest: say the guest calendar can be merged after sign-in; swap "Start planning — no account needed" for "Back to my guest calendar".
