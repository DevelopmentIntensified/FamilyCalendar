/**
 * app http: the infrastructure endpoints the routes re-export — the cleanup
 * cron, the daily tasks-sweep cron (also the ICS feed refresh), the reminder cron, the health probe and the MCP server
 * (`/api/mcp`, whose tools live in ./mcpTools.server.ts). No domain rules live
 * here; the cleanup is `runRetention` (./retention.server.ts), the sweep is
 * tasks' `sweepOverdueTaskCursors`, and the probe is the kernel's 1s-bounded
 * `pingDb`.
 *
 * Auth is the legacy route's: every cron requires `CRON_SECRET` (Vercel sends
 * `Authorization: Bearer <secret>`; a manual scheduler may use
 * `x-cron-secret`), and health is public by design — an uptime monitor cannot
 * sign in. The health body is the only thing it says: `{ok, db}` — no PII, no
 * stack, no connection detail — and it always answers 200, because "the
 * database is down" is the answer, not an error.
 *
 * Doc: ./README.md#public-interface
 */
import { pingDb } from '$lib/kernel/db/database.server';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { endpoint, ok, reply } from '$lib/kernel/http/endpoint.server';
import { refreshAllFeeds } from '$lib/domains/calendar/index.server';
import { sweepOverdueTaskCursors } from '$lib/domains/tasks/index.server';
import { createMcpServer } from './mcpTools.server';
import { runReminderSweep } from './reminders.server';
import { runRetention } from './retention.server';

/** `GET|POST /api/cron/cleanup`: run every retention prune; 401 without the secret. */
export const cleanupCronEndpoint = endpoint({
	auth: 'cron',
	handle: async ({ ctx }) => ok({ success: true, ...(await runRetention(ctx)) })
});

/**
 * `GET|POST /api/cron/tasks-sweep`: the daily Recurring Task cursor sweep
 * (Q-092), tasks' bounded, idempotent `sweepOverdueTaskCursors`; 401 without
 * the secret. The body is the sweep's counts; the same counts are logged.
 */
export const tasksSweepCronEndpoint = endpoint({
	auth: 'cron',
	handle: async ({ ctx }) => {
		const { scanned, pinned } = await sweepOverdueTaskCursors(ctx);
		ctx.log.info('tasks_cursor_sweep', { scanned, pinned });
		// The daily feed refresh rides this cron (Vercel Hobby allows two); the body stays the
		// sweep's wire, the feed counts are logged only.
		const feeds = await refreshAllFeeds(ctx);
		ctx.log.info('feeds_refresh', feeds);
		return ok({ success: true, scanned, pinned });
	}
});

/**
 * `GET|POST /api/cron/reminders`: send the Event reminders due in the last
 * half hour as browser push (`runReminderSweep`); 401 without the secret.
 * Meant to run every few minutes; repeat runs send nothing twice.
 */
export const remindersCronEndpoint = endpoint({
	auth: 'cron',
	handle: async ({ ctx }) => {
		const report = await runReminderSweep(ctx);
		ctx.log.info('reminder_sweep', report);
		return ok({ success: true, ...report }, { 'cache-control': 'no-store' });
	}
});

/** `GET /api/health`: the 1s-bounded database ping, public, nothing else in the body. */
export const healthEndpoint = endpoint({
	auth: 'public',
	handle: async ({ ctx }) => {
		const dbUp = (await pingDb(ctx.db)) === 'up';
		return ok({ ok: dbUp, db: dbUp ? 'up' : 'down' }, { 'cache-control': 'no-store' });
	}
});

// --- MCP server (`/api/mcp`, docs/guides/mcp.md) ------------------------------
//
// Streamable HTTP in stateless JSON mode: one McpServer + transport per request,
// nothing held between requests (Vercel serverless). Personal API tokens only:
// the pipeline resolves the Bearer token into `locals.actor` (`via: 'token'`);
// a cookie session or no credentials get 401 + the RFC 6750 challenge MCP
// clients key off. The limit is per token owner, not per IP.

export const MCP_RATE_LIMIT = 120;
export const MCP_RATE_WINDOW_MS = 60_000;

/** RFC 6750 §3: a request without a token gets the bare Bearer challenge. */
export const MCP_BEARER_CHALLENGE = 'Bearer realm="FamilyPlanz"';

/** A JSON-RPC error envelope with no request id (the transport never ran). */
function rpcError(status: number, message: string, headers: HeadersInit): Response {
	return reply(status, { jsonrpc: '2.0', id: null, error: { code: -32000, message } }, headers);
}

/** `POST /api/mcp`. */
export const mcpEndpoint = endpoint({
	auth: 'optional',
	handle: async ({ ctx, actor, event }) => {
		if (!actor || actor.via !== 'token') {
			return reply(401, { error: 'Unauthorized' }, { 'www-authenticate': MCP_BEARER_CHALLENGE });
		}
		if (!ctx.limiter.allow(`mcp:${actor.id}`, MCP_RATE_LIMIT, MCP_RATE_WINDOW_MS)) {
			return rpcError(429, 'Too many requests. Try again shortly.', {
				'retry-after': String(MCP_RATE_WINDOW_MS / 1000)
			});
		}

		const server = createMcpServer({
			ctx,
			actor,
			user: event.locals.user,
			origin: event.url.origin
		});
		const transport = new WebStandardStreamableHTTPServerTransport({
			sessionIdGenerator: undefined,
			enableJsonResponse: true
		});
		await server.connect(transport);
		try {
			return await transport.handleRequest(event.request);
		} finally {
			void server.close();
		}
	}
});

/** `GET|DELETE /api/mcp`: a stateless server has no standalone SSE stream and no session to end. */
export const mcpMethodNotAllowedEndpoint = endpoint({
	auth: 'public',
	handle: async () => rpcError(405, 'Method not allowed. Use POST.', { allow: 'POST' })
});
