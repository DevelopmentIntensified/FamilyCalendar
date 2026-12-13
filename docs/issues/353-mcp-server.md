# 353 — Authentication-protected MCP server (`/api/mcp`)

Status: in-progress
Roles: enhancement
Source: owner request 2026-12-08 (MCP server over the REST API, token auth, OAuth later). First built on pre-rewrite code as PR #5 (ticket #324 there); ported to the v2 structure 2026-12-13.

Phase 1 (personal API token) is done; the ticket stays in-progress for phase 2 (OAuth 2.1).

## Done

- `POST /api/mcp`: MCP Streamable HTTP, stateless + JSON responses (`WebStandardStreamableHTTPServerTransport`, `@modelcontextprotocol/sdk`), Vercel-serverless safe. Lives in `app` (it composes many domains): `src/lib/app/appRoutes.server.ts` (endpoint), `mcpTools.server.ts` (tools), `mcpBridge.server.ts` (in-process `/api` call). The route file is wiring only.
- Auth: personal API token only (`locals.actor.via === 'token'`); a cookie session is refused. No token → 401 + `WWW-Authenticate: Bearer realm="FamilyPlanz"`; a rejected token on any `/api/*` → 401 + `error="invalid_token"` (request pipeline).
- 13 tools, each run through the matching v2 endpoint in-process as the token owner: list/create/update/complete task, list/create/update/delete event (62-day cap from calendar's `MAX_RANGE_DAYS`), list_calendars, list/add/toggle grocery, get_today. zod input schemas, read-only/destructive/idempotent annotations.
- `complete_task` never un-completes (new tasks service `getMutableTask`).
- Dropped from PR #5: `list_meals` (Meals is parked; `/api/meals` is gone) and the `update_event` recurrence workaround (v2's `PUT /api/events/[id]` keeps the stored rule when the body has no recurrence keys, Q-047).
- Rate limit 120 req/min per token owner → 429 + `Retry-After`.
- Tests: `src/lib/app/app.mcp.db.test.ts` (real Postgres), `app.requestPipeline.db.test.ts` (challenge header), `tasks.completion.service.db.test.ts` (`getMutableTask`).
- Guide: [docs/guides/mcp.md](../guides/mcp.md).

## Needs doing

- Phase 2, OAuth 2.1 (so a client connects with only the URL): RFC 9728 protected-resource metadata + RFC 8414 auth-server metadata, dynamic client registration (RFC 7591), PKCE S256, a consent page, user-bound access/refresh tokens, `resource_metadata=` in the 401 challenge. Needs owner-run DDL for client/code/grant tables (the PR #5 draft numbered it `026_oauth.sql`, which is now taken). The full draft plan is in PR #5's commit `be3bf3d` (`docs/plans/mcp-oauth-plan.md`); its code paths are pre-rewrite and need re-mapping to `identity`.
- Optional: mention MCP on the Account → API tokens section.
