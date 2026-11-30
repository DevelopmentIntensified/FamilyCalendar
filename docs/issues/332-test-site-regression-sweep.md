# 332 — test.familyplanz.com regression sweep (2026-11-30)

Status: in-progress

## Done

- /family/invitations crashed (each_key_duplicate): kernel `Breadcrumbs` keyed crumbs by label; a guest with no family got "Family › Family". Keyed by index; the no-family crumb is dropped.
- Same hazard fixed in `FamilyHubBreadcrumbs` (a family named "Family", or with no name, crashed /family/[id]), event-detail guests (same-name guests), Stats rows.
- Empty `<title>` on /calendar, /calendar/tasks, /calendar/notifications, /calendar/import, /claim, /merge-guest, /account/verify-email, /family, /family/invitations, /family/tasks, /family/[id], /calendar/event/[id]. All now "<Page> - Family Planz"; /about, set-new-password and groceries brought to the same form.
- Pricing: Lifetime note said "Less than $1/month over 10 years" ($150/120 = $1.25) → "About $1.25/month over 10 years".
- Marketing footer: Privacy link added; "FamilyPlanz" → "Family Planz".
- Marketing mobile menu: Escape closes it; hamburger carries `aria-expanded`.
- Pricing Family CTA used primary-500; now primary-600 like every other primary button.

## Needs doing

- Calendar/dashboard and tasks/family/account interactive QA findings (in progress).
