# budget

**domain** — The person's Budget app as Family Planz sees it: connect with a token, read the bills, mark one paid, and the Bills page.

Domain words come from [CONTEXT.md](../../../../CONTEXT.md); use them exactly. Architecture rules: [docs/architecture/rules.md](../../../../docs/architecture/rules.md).

## Purpose

- Owns: the `budget_connections` table (migration 035: address and sealed token per person), the calls to Budget's `/api/integrations/bills`, and the `/calendar/bills` page.
- The bills themselves stay in Budget; nothing is copied here. A Bill in an entity link is a Budget bill id (`ruleId:yyyy-MM`).
- Budget keeps its own 9 AM reminders. Family Planz sends none for bills.
- Does not own: the local parked `bills` table, or anything about budgets beyond bills.

## Files

| file                                                               | role      | what it does — and why it exists                                                     | tested by                                                            |
| ------------------------------------------------------------------ | --------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| [index.ts](index.ts)                                               | entry     | Public isomorphic interface: types and pure rules.                                   | —                                                                    |
| [index.server.ts](index.server.ts)                                 | entry     | Public server interface: services and handlers.                                      | —                                                                    |
| [ui/index.ts](ui/index.ts)                                         | entry     | Public components: `BillsScreen`.                                                    | —                                                                    |
| [budget.rules.ts](budget.rules.ts)                                 | rules     | Bill id parsing, cents, address and token shape, id windows, grouping, totals.       | [budget.rules.test.ts](budget.rules.test.ts)                         |
| [budget.contract.ts](budget.contract.ts)                           | contract  | Request bodies, the wire shape Budget must answer with, error copy.                  | [budget.http.db.test.ts](budget.http.db.test.ts)                     |
| [budget.repo.server.ts](budget.repo.server.ts)                     | repo      | `budget_connections` reads and writes.                                               | [budget.repo.db.test.ts](budget.repo.db.test.ts)                     |
| [budget.client.service.server.ts](budget.client.service.server.ts) | service   | Seals the token at rest (AES-256-GCM) and talks to Budget over the http port.        | [budget.client.service.db.test.ts](budget.client.service.db.test.ts) |
| [budget.service.server.ts](budget.service.server.ts)               | service   | Connect (tries the token first), disconnect, list, look up by id, mark paid.         | [budget.service.db.test.ts](budget.service.db.test.ts)               |
| [budget.http.server.ts](budget.http.server.ts)                     | http      | `/api/budget`, `/api/budget/bills`, `/api/budget/bills/[id]/paid` and the page load. | [budget.http.db.test.ts](budget.http.db.test.ts)                     |
| [budget.api.ts](budget.api.ts)                                     | api       | Typed browser calls for those routes.                                                | [budget.state.test.ts](budget.state.test.ts)                         |
| [budget.state.svelte.ts](budget.state.svelte.ts)                   | state     | Connect form, bill list, optimistic mark-paid with rollback.                         | [budget.state.test.ts](budget.state.test.ts)                         |
| [ui/BillsScreen.svelte](ui/BillsScreen.svelte)                     | component | The Bills page in Budget's look on Family Planz's page colours.                      | —                                                                    |

## Public interface

- `index.server.ts`: `connectBudget`, `disconnectBudget`, `getBudgetConnection`, `listBudgetBills`, `getBudgetBillsByIds`, `markBudgetBillPaid`, the `/api/budget` handlers and `budgetPageLoad`.
- `ui/index.ts`: `BillsScreen` (`connection`, optional `billExtras` snippet).

## How to test

- Whole module: `npm run test:mod -- budget`.
- Pure rules and state: `budget.rules.test.ts`, `budget.state.test.ts`.
- Database with a scripted Budget (`ctx.http.reply`): the `*.db.test.ts` files.

## Invariants

- The token is sealed at rest and never returned — `budget.service.db.test.ts › tries the token first…`.
- Only https addresses (http only for localhost) and `lbt_` tokens are accepted — `budget.service.db.test.ts › refuses a bad address…`.
- An unreachable or disconnected Budget gives an empty id lookup, never an error, so a link just shows nothing — `budget.service.db.test.ts › answers empty…`.

## Depends on

- May import: identity and kernel only.
- Owns tables: `budget_connections`.
- Calls: Budget's `GET /api/integrations/bills` and `POST /api/integrations/bills/{id}/paid` over `ctx.http`.
- Called by: `links` (the Bill end of a link) and the `/calendar/bills` route.
