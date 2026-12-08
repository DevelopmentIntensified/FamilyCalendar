# FamilyPlanz MCP server

`/api/mcp` lets an AI assistant (Claude Code, Claude Desktop, any MCP client)
read and change your FamilyPlanz tasks, events, groceries and meals. It speaks
MCP over **Streamable HTTP** (stateless, JSON responses) and authenticates with
a **personal API token**: the same `fp_…` token the Tasks API uses
(`docs/guides/task-api-spec.md`).

Code: `src/routes/api/mcp/+server.ts` (endpoint), `src/routes/api/mcp/tools.ts`
(tools), `src/lib/server/mcp/routeBridge.ts` (MCP → REST bridge),
`src/hooks.server.ts` (Bearer auth + 401 challenge).

## Connect

1. Sign in, open **Account → API tokens**, create a token (e.g. "Claude"), copy
   it. It is shown once.
2. Add the server.

Claude Code:

```sh
claude mcp add --transport http familyplanz https://www.familyplanz.com/api/mcp \
  --header "Authorization: Bearer fp_YOUR_TOKEN"
```

Test deploy: `https://test.familyplanz.com/api/mcp` (a token from the test site).

Any client that takes a JSON config (Claude Desktop via a remote-MCP bridge,
Cursor, etc.):

```json
{
	"mcpServers": {
		"familyplanz": {
			"type": "http",
			"url": "https://www.familyplanz.com/api/mcp",
			"headers": { "Authorization": "Bearer fp_YOUR_TOKEN" }
		}
	}
}
```

Smoke test with curl:

```sh
curl -s https://www.familyplanz.com/api/mcp \
  -H "Authorization: Bearer fp_YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

Revoke the token in Account → API tokens to cut the assistant off at its next
request.

## Auth and limits

- Every request needs `Authorization: Bearer <token>`. A browser session cookie
  is **not** accepted on `/api/mcp`.
- No / non-Bearer credentials → `401` + `WWW-Authenticate: Bearer realm="FamilyPlanz"`.
- Unknown or revoked token → `401` + `WWW-Authenticate: Bearer realm="FamilyPlanz", error="invalid_token"`.
- Cross-site browser requests carrying a foreign `Origin` are refused (`403`,
  the existing `/api/*` origin check).
- Rate limit: 120 requests per minute per token owner → `429` + `Retry-After`
  (in-memory, per server instance, like the other limiters in
  `src/lib/server/utils/rateLimit.ts`).
- Only `POST` is served. `GET` / `DELETE` → `405` (stateless: no SSE stream, no
  sessions).
- Tokens are never logged.

OAuth sign-in (so clients can connect without pasting a token) is planned:
`docs/plans/mcp-oauth-plan.md`.

## Tools

Each tool runs the matching REST handler in-process as the token owner, so it
sees exactly what the REST API would: same validation, same permission checks,
same notifications. Errors come back as tool errors (`isError`) with the REST
status and message, e.g. `403: Calendar not accessible`.

| Tool             | REST call                             | Notes                                                                               |
| ---------------- | ------------------------------------- | ----------------------------------------------------------------------------------- |
| `list_tasks`     | `GET /api/tasks[?eventId=]`           | read-only                                                                           |
| `create_task`    | `POST /api/tasks`                     | assigning someone else sends them a pending request                                 |
| `update_task`    | `PUT /api/tasks/:id`                  | only passed fields change; owner-only: visibility, reassign                         |
| `complete_task`  | `PUT /api/tasks/:id {toggleComplete}` | idempotent: never un-completes; recurring → next occurrence                         |
| `list_events`    | `GET /api/events?from&to`             | read-only; at most 62 days; occurrence ids `masterId~ISO`                           |
| `create_event`   | `POST /api/events`                    | default calendar: personal                                                          |
| `update_event`   | `PUT /api/events/:id`                 | `scope: this` = one occurrence; keeps the stored recurrence rule unless one is sent |
| `delete_event`   | `DELETE /api/events/:id`              | destructive; `scope: this` cancels one occurrence                                   |
| `list_calendars` | `GET /api/calendars`                  | read-only                                                                           |
| `list_groceries` | `GET /api/groceries?scope=`           | read-only; `mine` or `family`                                                       |
| `add_grocery`    | `POST /api/groceries`                 | quick-add text: `2 milk`, `eggs 12`                                                 |
| `toggle_grocery` | `PATCH /api/groceries/:id`            | `checked: true/false` → check / uncheck                                             |
| `list_meals`     | `GET /api/meals?date=`                | read-only                                                                           |
| `get_today`      | `GET /api/dashboard[?date=]`          | read-only Day Dashboard                                                             |

Annotations: list/get tools are `readOnlyHint`; `delete_event` is
`destructiveHint`; `update_*`, `complete_task`, `toggle_grocery`,
`delete_event` are `idempotentHint`.

## Adding a tool

1. Find (or add) the REST handler under `src/routes/api/` — permission checks
   live there and in `src/lib/server/db/actions/*`, never in the tool.
2. Register it in `createMcpServer` (`tools.ts`) with a zod `inputSchema`, a
   description an assistant can act on, and annotations; call it through `run()`.
3. Extend `src/routes/api/mcp/server.test.ts` (tool list + one call).
