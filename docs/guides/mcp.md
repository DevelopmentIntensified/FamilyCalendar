# Family Planz MCP server

`/api/mcp` lets an AI assistant (Claude Code, Claude Desktop, any MCP client) read and change your Family Planz tasks, events, calendars and groceries, and read the Day Dashboard. It speaks MCP over **Streamable HTTP** (stateless, JSON responses) and authenticates with a **personal API token**: the same `fp_…` token the Tasks API uses ([task-api-spec.md](task-api-spec.md)).

Code lives in `app`, because it composes many domains ([src/lib/app/README.md](../../src/lib/app/README.md#mcp-server)): `appRoutes.server.ts` (endpoint, auth, rate limit), `mcpTools.server.ts` (tools), `mcpBridge.server.ts` (in-process `/api` call). Ticket: [#353](../issues/353-mcp-server.md).

## Connect

1. Sign in, open **Account → API tokens**, create a token (e.g. "Claude"), copy it. It is shown once.
2. Add the server.

Claude Code:

```sh
claude mcp add --transport http familyplanz https://www.familyplanz.com/api/mcp \
  --header "Authorization: Bearer fp_YOUR_TOKEN"
```

Test deploy: `https://test.familyplanz.com/api/mcp` (with a token from the test site).

Any client that takes a JSON config:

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

Revoke the token in Account → API tokens to cut the assistant off at its next request.

## Auth and limits

- Every request needs `Authorization: Bearer <token>`. A browser session cookie is **not** accepted on `/api/mcp`.
- No token → `401` + `WWW-Authenticate: Bearer realm="FamilyPlanz"`.
- Unknown or revoked token → `401` + `WWW-Authenticate: Bearer realm="FamilyPlanz", error="invalid_token"` (the request pipeline, for every `/api/*` path).
- Cross-site browser requests with a foreign `Origin` are refused (`403`, the existing `/api/*` origin check).
- Rate limit: 120 requests per minute per token owner → `429` + `Retry-After` (`ctx.limiter`, in-memory per instance).
- Only `POST` is served. `GET` / `DELETE` → `405` (stateless: no SSE stream, no sessions).

OAuth sign-in (connect without pasting a token) is phase 2 of [#353](../issues/353-mcp-server.md).

## Tools

Each tool runs the matching `/api` endpoint in-process as the token owner, so it sees exactly what the REST API would: same contract, same authorization, same Alerts. Errors come back as tool errors (`isError`) with the endpoint's status and sentence, e.g. `404: Task not found`.

| Tool             | `/api` call                           | Notes                                                                      |
| ---------------- | ------------------------------------- | -------------------------------------------------------------------------- |
| `list_tasks`     | `GET /api/tasks[?eventId=]`           | read-only                                                                  |
| `create_task`    | `POST /api/tasks`                     | assigning someone else sends them a pending request                        |
| `update_task`    | `PUT /api/tasks/:id`                  | only passed fields change; owner-only: visibility, reassign                |
| `complete_task`  | `PUT /api/tasks/:id {toggleComplete}` | idempotent: never un-completes; recurring → next occurrence                |
| `list_events`    | `GET /api/events?from&to`             | read-only; at most 62 days; occurrence ids `masterId~ISO`                  |
| `create_event`   | `POST /api/events`                    | default calendar: personal                                                 |
| `update_event`   | `PUT /api/events/:id`                 | `scope: this` = one occurrence; an absent recurrence keeps the stored rule |
| `delete_event`   | `DELETE /api/events/:id`              | destructive; `scope: this` cancels one occurrence                          |
| `list_calendars` | `GET /api/calendars`                  | read-only                                                                  |
| `list_groceries` | `GET /api/groceries?scope=`           | read-only; `mine` or `family`                                              |
| `add_grocery`    | `POST /api/groceries`                 | quick-add text: `2 milk`, `eggs 12`                                        |
| `toggle_grocery` | `PATCH /api/groceries/:id`            | `checked: true/false` → check / uncheck                                    |
| `get_today`      | `GET /api/dashboard[?date=]`          | read-only Day Dashboard                                                    |

Annotations: list/get tools are `readOnlyHint`; `delete_event` is `destructiveHint`; `update_*`, `complete_task`, `toggle_grocery` and `delete_event` are `idempotentHint`.

## Adding a tool

1. Find (or add) the `/api` endpoint in the owning module's `*.http.server.ts`. Authorization lives in that module's service, never in the tool.
2. Register it in `createMcpServer` (`mcpTools.server.ts`) with a zod `inputSchema`, a description an assistant can act on, and annotations; call the endpoint's `.handler` through `run()`.
3. Extend `src/lib/app/app.mcp.db.test.ts` (tool list + one call through the real endpoint).
