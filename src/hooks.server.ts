import {
	createBlankSessionCookie,
	createSessionCookie,
	session,
	sessionCookieName,
	setSessionCookie
} from '$lib/server/auth';
import { redirect, type Handle } from '@sveltejs/kit';
import { createAnonymousUser, touchLastActiveAt } from '$lib/server/db/actions/users';
import { getUserForApiToken } from '$lib/server/db/actions/apiTokens';
import { runMigrations } from '$lib/server/db/migrations/runner';
import { createBugReport } from '$lib/server/db/actions/bugReports';
import { buildAutoBugReport, shouldFileAutoReport } from '$lib/server/services/autoBugReport';

// Apply pending SQL migrations once per cold start, in the background, on
// whichever environment this code deploys (test or prod). Idempotent + locked.
if (!process.env.DATABASE_DISABLE_MIGRATIONS) {
	void runMigrations();
}

const adminProtectedRoutes = ['admin'];
const protectedRoutes = ['calendar', 'account', 'claim', ...adminProtectedRoutes];

const LAST_ACTIVE_TOUCH_MS = 60 * 60 * 1000;

// Segment-based match: '/disclaimer' must not match 'claim', and any path
// containing 'calendar' as a substring must not match either.
function matchesRoute(pathname: string, routes: string[]): boolean {
	const segments = pathname.split('/');
	for (let i = 0; i < routes.length; i++) {
		if (segments.includes(routes[i])) return true;
	}
	return false;
}

function isAdminRoute(pathname: string): boolean {
	return matchesRoute(pathname, adminProtectedRoutes);
}

/**
 * 401 for the Bearer surface. RFC 6750 §3: a request with no credentials gets
 * a bare challenge; a rejected token gets `error="invalid_token"`. MCP clients
 * (docs/guides/mcp.md) key off this header.
 */
function bearerUnauthorized(invalidToken: boolean): Response {
	const challenge = invalidToken
		? 'Bearer realm="FamilyPlanz", error="invalid_token"'
		: 'Bearer realm="FamilyPlanz"';
	return new Response(JSON.stringify({ error: 'Unauthorized' }), {
		status: 401,
		headers: { 'content-type': 'application/json', 'www-authenticate': challenge }
	});
}

/** The MCP endpoint (docs/guides/mcp.md) is token-only: no cookie session, ever. */
function isMcpPath(pathname: string): boolean {
	return pathname === '/api/mcp' || pathname.startsWith('/api/mcp/');
}

const sessionHandle: Handle = async ({ event, resolve }) => {
	// Personal API tokens (TaskFocus): `Authorization: Bearer` on /api/*
	// authenticates as the token owner with no session. Invalid token →
	// 401 JSON (never a redirect). No Bearer header → cookie path below,
	// untouched. Permission checks in the routes keep working unchanged.
	if (event.url.pathname.startsWith('/api/')) {
		const auth = event.request.headers.get('authorization');
		if (auth?.startsWith('Bearer ')) {
			const user = await getUserForApiToken(auth.slice('Bearer '.length).trim());
			if (!user) return bearerUnauthorized(true);
			event.locals.user = user;
			event.locals.session = null;
			return resolve(event);
		}
		if (isMcpPath(event.url.pathname)) return bearerUnauthorized(false);
	}

	const cookieValue = event.cookies.get(sessionCookieName);
	if (!cookieValue) {
		event.locals.user = null;
		event.locals.session = null;
		// Admin routes must never be served anonymously — gate BEFORE the
		// anonymous-account fallback below, otherwise POSTs would run ahead
		// of the (admin) layout's role check.
		if (isAdminRoute(event.url.pathname)) {
			return redirect(302, '/login');
		}
		// Only create the anonymous account for document navigations (GET +
		// text/html Accept). Prefetches, API calls and other non-HTML requests
		// skip creation — otherwise parallel first requests each create a
		// user+session while only one cookie survives, orphaning the data
		// created under the lost session. They get a 302/401 naturally or the
		// user retries after the document request sets the cookie.
		const isDocumentNavigation =
			event.request.method === 'GET' &&
			(event.request.headers.get('accept')?.includes('text/html') ?? false);
		if (isDocumentNavigation && matchesRoute(event.url.pathname, protectedRoutes)) {
			// Anonymous Account: silently create a server-side account with a
			// placeholder email (better-auth anonymous model) so the app is
			// usable immediately.
			const anonUser = await createAnonymousUser();
			const anonSession = await session.createSession(anonUser.id);
			setSessionCookie(event.cookies, await createSessionCookie(anonSession));
			event.locals.user = anonUser;
			event.locals.session = anonSession;
			return resolve(event);
		}
		return resolve(event);
	}

	const { session: sessionRow, user } = await session.validateSession(cookieValue);
	if (sessionRow?.fresh) {
		setSessionCookie(event.cookies, await createSessionCookie(sessionRow));
	}
	if (!sessionRow) {
		// Blank-cookie cascade: overwrite the dead cookie so we stop seeing it.
		setSessionCookie(event.cookies, createBlankSessionCookie());
	}
	if (sessionRow && user) {
		// Inactivity Window: any authenticated request counts as activity,
		// throttled to one write per hour.
		const lastActive = user.lastActiveAt ? new Date(user.lastActiveAt).getTime() : 0;
		if (Date.now() - lastActive > LAST_ACTIVE_TOUCH_MS) {
			await touchLastActiveAt(user.id);
		}
	}
	event.locals.user = user;
	event.locals.session = sessionRow;
	if (isAdminRoute(event.url.pathname) && !event.locals.user?.roles?.includes('admin')) {
		return redirect(302, '/login');
	}
	return resolve(event);
};

// Security headers on every response. No CSP here on purpose — inline scripts
// would break; that's a separate task.
const securityHeaders: Handle = async ({ event, resolve }) => {
	const res = await resolve(event);
	res.headers.set('X-Frame-Options', 'DENY');
	res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
	res.headers.set('X-Content-Type-Options', 'nosniff');
	res.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
	return res;
};

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

// CSRF defense-in-depth for the JSON API: SvelteKit's built-in check only
// rejects form-encoded cross-origin POSTs, so /api/* JSON mutations rely on
// SameSite=Lax alone. Browsers always send a parseable Origin on cross-site
// requests — if it's present and its host differs from the request's host,
// reject. Absent Origin (curl, server-to-server, same-origin fetches) passes.
const apiOriginCheck: Handle = async ({ event, resolve }) => {
	const isApiMutation =
		event.url.pathname.startsWith('/api/') &&
		event.request.method !== 'GET' &&
		(MUTATING_METHODS.has(event.request.method) ||
			(event.request.headers.get('content-type')?.includes('application/json') ?? false));

	if (isApiMutation) {
		const origin = event.request.headers.get('origin');
		if (origin) {
			let originHost: string | null = null;
			try {
				originHost = new URL(origin).host;
			} catch {
				originHost = null;
			}
			if (!originHost || originHost !== event.url.host) {
				return new Response('Forbidden', { status: 403 });
			}
		}
	}
	return resolve(event);
};

// Manual composition rather than kit's `sequence()` helper: 2.70's helper
// resolves hooks through an ALS request store that only exists inside a real
// server, which breaks direct invocation (hooks.server.test.ts) and any
// non-server harness. Nesting the resolves keeps the identical order:
// security headers → API origin check → session.
export const handle: Handle = async ({ event, resolve }) =>
	securityHeaders({
		event,
		resolve: (event) =>
			apiOriginCheck({
				event,
				resolve: (event) => sessionHandle({ event, resolve })
			})
	});

// Expected 404s (bot probes like /xmlrpc.php, mistyped URLs) shouldn't
// spam the logs with stack traces — the styled error page still renders.
export const handleError = async ({
	status,
	error,
	event
}: {
	status?: number;
	error: unknown;
	event?: { url?: URL; locals?: { user?: { id?: string } | null } };
}) => {
	if (status === 404) return;
	console.error(error);
	// Unauthenticated callers get no auto-file (#153): a crash reachable
	// without a session is attacker-generated noise, not an app signal.
	// Signed-in users (including Anonymous Accounts) keep full auto-filing.
	if (!event?.locals?.user) return;
	// Truly-unexpected failures auto-file a bug report so a 500 never
	// vanishes silently. Filing never throws (and is throttled per failure),
	// so it can't break the error response itself.
	try {
		const message = error instanceof Error ? error.message : String(error);
		const path = event?.url?.pathname ?? '';
		const userId = event?.locals?.user?.id ?? null;
		const report = buildAutoBugReport({ status: status ?? 500, message, path, userId });
		if (report && shouldFileAutoReport(`${report.area}:${path}:${message.slice(0, 120)}`)) {
			await createBugReport(report);
		}
	} catch {
		// Auto-filing is best-effort by design.
	}
};
