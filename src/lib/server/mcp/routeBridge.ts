import { isHttpError } from '@sveltejs/kit';

/**
 * MCP → REST bridge. Every MCP tool is a thin adapter over an existing
 * `/api/*` handler, invoked in-process as the token owner. One code path
 * means the MCP surface can never drift from the REST contract: the same
 * validation, the same permission checks (getAccessibleCalendarIds,
 * canMutateTask, eventAccessFilter, ...), the same notifications.
 */

/**
 * Any route's handler. Each `+server.ts` types its event with its own route
 * id + params; `never` makes every one of them assignable here.
 */
export type RouteHandler = (event: never) => Response | Promise<Response>;

export type RouteCall = {
	user: NonNullable<App.Locals['user']>;
	/** Origin of the incoming MCP request; only used to build absolute URLs. */
	origin: string;
	method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
	/** A literal path, or [base, ...ids] — ids are URL-encoded as one segment each. */
	path: string | string[];
	params?: Record<string, string>;
	query?: Record<string, string | undefined>;
	body?: JsonBody;
};

export type RouteResult = { status: number; body: JsonValue };

export type JsonValue =
	| string
	| number
	| boolean
	| null
	| JsonValue[]
	| { [key: string]: JsonValue };

/** A JSON object body; undefined members are dropped by JSON.stringify. */
export type JsonBody = { [key: string]: JsonValue | undefined };

function buildPath(path: string | string[]): string {
	if (!Array.isArray(path)) return path;
	const [base, ...ids] = path;
	return [base, ...ids.map((id) => encodeURIComponent(id))].join('/');
}

async function readBody(res: Response): Promise<JsonValue> {
	const text = await res.text();
	if (!text) return null;
	try {
		// SAFETY: JSON.parse returns JSON values only.
		return JSON.parse(text) as JsonValue;
	} catch {
		return text;
	}
}

// Handlers in this app never read cookies on a Bearer request; an inert
// jar keeps any accidental read harmless and any write a no-op.
const inertCookies = {
	get: () => undefined,
	getAll: () => [],
	set: () => {},
	delete: () => {},
	serialize: () => ''
};

export async function callRoute(handler: RouteHandler, call: RouteCall): Promise<RouteResult> {
	const url = new URL(buildPath(call.path), call.origin);
	for (const [key, value] of Object.entries(call.query ?? {})) {
		if (value !== undefined) url.searchParams.set(key, value);
	}
	const method = call.method ?? 'GET';
	const request = new Request(url, {
		method,
		headers: { 'content-type': 'application/json', accept: 'application/json' },
		body: call.body === undefined ? undefined : JSON.stringify(call.body)
	});
	const event = {
		request,
		url,
		params: call.params ?? {},
		locals: { user: call.user, session: null },
		route: { id: null },
		cookies: inertCookies,
		fetch,
		getClientAddress: () => '127.0.0.1',
		platform: undefined,
		setHeaders: () => {},
		isDataRequest: false,
		isSubRequest: true,
		isRemoteRequest: false
	};

	try {
		// SAFETY: the event carries every field the /api handlers read
		// (request, url, params, locals); the rest are inert stand-ins.
		const res = await handler(event as never);
		return { status: res.status, body: await readBody(res) };
	} catch (thrown) {
		if (isHttpError(thrown)) {
			return { status: thrown.status, body: { error: thrown.body.message } };
		}
		throw thrown;
	}
}
