/**
 * MCP → `/api` bridge. Every MCP tool is a thin adapter over an existing
 * `/api/*` endpoint, invoked in-process as the token owner. One code path
 * means the MCP surface can never drift from the REST contract: the same
 * zod contract, the same service authorization, the same Alerts and pushes.
 *
 * The event carries the MCP request's own `ctx`, `actor` and `user`, so the
 * endpoint builder sees exactly what a Bearer `/api` call would see.
 *
 * Doc: ./README.md#mcp-server
 */
import { isHttpError, type RequestEvent } from '@sveltejs/kit';
import type { Actor } from '$lib/kernel/ctx/actor';
import type { Ctx } from '$lib/kernel/ctx/ctx.server';
import type { JsonValue } from '$lib/kernel/validation/validators';

/** Any route handler; each `+server.ts` narrows its own params, so `never` admits them all. */
export type McpRouteHandler = (event: never) => Response | Promise<Response>;

/** Who the bridged call runs as: the MCP request's own locals. */
export type McpCaller = {
	readonly ctx: Ctx;
	readonly actor: Actor;
	readonly user: App.Locals['user'];
	/** Origin of the incoming MCP request; only used to build absolute URLs. */
	readonly origin: string;
};

export type McpRouteCall = {
	readonly method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
	/** A literal path, or [base, ...ids]: each id is URL-encoded as one segment. */
	readonly path: string | readonly string[];
	readonly params?: Readonly<Record<string, string>>;
	readonly query?: Readonly<Record<string, string | undefined>>;
	readonly body?: Readonly<Record<string, JsonValue | undefined>>;
};

export type McpRouteResult = { readonly status: number; readonly body: JsonValue };

function buildPath(path: string | readonly string[]): string {
	if (typeof path === 'string') return path;
	const [base, ...ids] = path;
	return [base, ...ids.map((id) => encodeURIComponent(id))].join('/');
}

async function readBody(res: Response): Promise<JsonValue> {
	const text = await res.text();
	if (!text) return null;
	try {
		// SAFETY: JSON.parse only ever produces JsonValue-shaped data.
		return JSON.parse(text) as JsonValue;
	} catch {
		return text;
	}
}

// `/api` handlers never read cookies on a Bearer request; an inert jar keeps an
// accidental read harmless and any write a no-op.
const inertCookies = {
	get: () => undefined,
	getAll: () => [],
	set: () => {},
	delete: () => {},
	serialize: () => ''
};

export async function callMcpRoute(
	handler: McpRouteHandler,
	caller: McpCaller,
	call: McpRouteCall
): Promise<McpRouteResult> {
	const url = new URL(buildPath(call.path), caller.origin);
	for (const [key, value] of Object.entries(call.query ?? {})) {
		if (value !== undefined) url.searchParams.set(key, value);
	}
	const method = call.method ?? 'GET';
	const request = new Request(url, {
		method,
		headers: { 'content-type': 'application/json', accept: 'application/json' },
		body: call.body === undefined || method === 'GET' ? undefined : JSON.stringify(call.body)
	});
	const event = {
		request,
		url,
		params: { ...call.params },
		locals: { ctx: caller.ctx, actor: caller.actor, user: caller.user, session: null },
		route: { id: null },
		cookies: inertCookies,
		fetch,
		getClientAddress: () => '127.0.0.1',
		platform: undefined,
		setHeaders: () => {},
		isDataRequest: false,
		isSubRequest: true,
		isRemoteRequest: false,
		tracing: { enabled: false, root: undefined, current: undefined }
	};

	try {
		// SAFETY: the event carries every field the `/api` endpoints read (request,
		// url, params, locals); the rest are inert stand-ins.
		const res = await handler(event as unknown as RequestEvent as never);
		return { status: res.status, body: await readBody(res) };
	} catch (thrown) {
		if (isHttpError(thrown)) {
			return { status: thrown.status, body: { error: thrown.body.message } };
		}
		throw thrown;
	}
}
