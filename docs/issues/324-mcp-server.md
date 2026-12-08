# 324 — Authentication-protected MCP server (`/api/mcp`)

Status: in-progress
Roles: enhancement
Source: owner request 2026-12-08 (MCP server over the REST API, token auth, OAuth later).

Phase 1 (personal API token) is done on branch `feature/mcp-server`; the
ticket stays in-progress for phase 2 (OAuth 2.1).

## Done

- `POST /api/mcp`: MCP Streamable HTTP, stateless + JSON responses
  (`WebStandardStreamableHTTPServerTransport`, `@modelcontextprotocol/sdk`), Vercel-serverless safe.
- Auth: personal API token (`Authorization: Bearer fp_…`) only; session cookies refused.
  No/invalid token → 401 + `WWW-Authenticate: Bearer realm="FamilyPlanz"[, error="invalid_token"]`
  (`src/hooks.server.ts`). Bad-token 401s on the rest of `/api/*` gain the same challenge.
- 14 tools, each run through the matching REST handler in-process
  (`src/lib/server/mcp/routeBridge.ts`): list/create/update/complete task,
  list/create/update/delete event (62-day cap), list_calendars, list/add/toggle grocery,
  list_meals, get_today. zod input schemas, read-only/destructive/idempotent annotations.
- `complete_task` idempotent (never un-completes; new `getMutableTask` seam).
  `update_event` keeps a stored recurrence rule when the patch sends none.
- Rate limit 120 req/min per token owner → 429 + Retry-After.
- Tests: `src/routes/api/mcp/server.test.ts`, `src/lib/server/mcp/routeBridge.test.ts`,
  `src/hooks.server.test.ts` (/api/mcp block), `familyTaskSeam.test.ts` (getMutableTask).
- Docs: `docs/guides/mcp.md` (connect: `claude mcp add --transport http …`).

## Needs doing

- Phase 2 OAuth 2.1 (discovery, DCR, PKCE, consent page, user-bound tokens):
  `docs/plans/mcp-oauth-plan.md`. Needs owner-run DDL (`026_oauth.sql`).
- REST quirk found (not changed): `PUT /api/events/:id` with no recurrence keys
  clears a series' rule (`normalizeEventRecurrence(body)`); MCP works around it.
- Optional: mention MCP on the Account → API tokens section.
