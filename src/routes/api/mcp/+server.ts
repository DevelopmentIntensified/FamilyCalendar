import { json } from '@sveltejs/kit';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import type { RequestHandler } from './$types';
import { rateLimit } from '$lib/server/utils/rateLimit';
import { createMcpServer } from './tools';

/**
 * POST /api/mcp — FamilyPlanz MCP server (docs/guides/mcp.md), Streamable HTTP
 * transport in stateless JSON mode: one McpServer + transport per request,
 * nothing held between requests, so it runs on Vercel serverless.
 *
 * Auth: hooks.server.ts admits /api/mcp only with a valid personal API token
 * (Bearer) and answers everything else 401 + WWW-Authenticate. The guard
 * below is defence in depth.
 */

/** Per token owner: generous for an agent session, a ceiling for a runaway loop. */
const RATE_LIMIT = 120;
const RATE_WINDOW_MS = 60_000;

export const POST: RequestHandler = async ({ request, locals, url }) => {
	const user = locals.user;
	if (!user || locals.session) {
		return json(
			{ error: 'Unauthorized' },
			{ status: 401, headers: { 'www-authenticate': 'Bearer realm="FamilyPlanz"' } }
		);
	}
	if (!rateLimit(`mcp:${user.id}`, RATE_LIMIT, RATE_WINDOW_MS)) {
		return json(
			{
				jsonrpc: '2.0',
				id: null,
				error: { code: -32000, message: 'Too many requests. Try again shortly.' }
			},
			{ status: 429, headers: { 'retry-after': String(RATE_WINDOW_MS / 1000) } }
		);
	}

	const server = createMcpServer({ user, origin: url.origin });
	const transport = new WebStandardStreamableHTTPServerTransport({
		sessionIdGenerator: undefined,
		enableJsonResponse: true
	});
	await server.connect(transport);
	try {
		return await transport.handleRequest(request);
	} finally {
		void server.close();
	}
};

/** Stateless server: no standalone SSE stream and no sessions to end. */
const methodNotAllowed: RequestHandler = () =>
	json(
		{ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Method not allowed. Use POST.' } },
		{ status: 405, headers: { allow: 'POST' } }
	);

export const GET = methodNotAllowed;
export const DELETE = methodNotAllowed;
