import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * POST /api/mcp — MCP Streamable HTTP (stateless, JSON responses). Auth is the
 * hooks Bearer seam (hooks.server.test.ts pins 401 + WWW-Authenticate); these
 * tests pin the protocol surface and that every tool runs through the REAL
 * REST handler, with only the db actions below scripted.
 */
// SAFETY: scripted rows, shifted one per db.select() in call order.
const state = vi.hoisted(() => ({ selectQueue: [] as unknown[][] }));

// oxlint-disable-next-line anti-slop/no-module-mocking -- scripted drizzle stub (the REST toggle's pre-read); real-Postgres harness tracked in docs/issues/002.
vi.mock('$lib/server/db', () => ({
	db: {
		select: () => ({
			from: () => ({ where: () => Promise.resolve(state.selectQueue.shift() ?? []) })
		})
	}
}));
// oxlint-disable-next-line anti-slop/no-module-mocking -- pins the Bearer seam for the hooks → endpoint composition test.
vi.mock('$lib/server/db/actions/apiTokens', () => ({ getUserForApiToken: vi.fn() }));
// oxlint-disable-next-line anti-slop/no-module-mocking -- scripted seams; the rest of the module stays real.
vi.mock('$lib/server/db/actions/tasks', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/server/db/actions/tasks')>()),
	getTasksForUser: vi.fn(),
	getMutableTask: vi.fn(),
	toggleTaskComplete: vi.fn()
}));
// oxlint-disable-next-line anti-slop/no-module-mocking -- scripted seam; reads familyMembers.
vi.mock('$lib/server/db/actions/families', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/server/db/actions/families')>()),
	getUserFamilyId: vi.fn(async () => 'fam-1')
}));
// oxlint-disable-next-line anti-slop/no-module-mocking -- scripted seam; reads user settings.
vi.mock('$lib/server/utils/userTimezone', () => ({
	getUserZone: vi.fn(async () => 'UTC'),
	zonedNow: vi.fn()
}));
// oxlint-disable-next-line anti-slop/no-module-mocking -- scripted seam; reads phone focus sessions.
vi.mock('$lib/server/db/actions/taskfocusSessions', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/server/db/actions/taskfocusSessions')>()),
	withPhoneFocus: vi.fn(async (_userId: string, rows: unknown[]) => rows)
}));
// oxlint-disable-next-line anti-slop/no-module-mocking -- scripted seam; writes notifications.
vi.mock('$lib/server/db/actions/notifications', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/server/db/actions/notifications')>()),
	createNotification: vi.fn()
}));
// oxlint-disable-next-line anti-slop/no-module-mocking -- scripted seam; reads calendars + families.
vi.mock('$lib/server/services/calendarData', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/server/services/calendarData')>()),
	listCalendarsForUser: vi.fn(async () => [{ id: 'cal-me', name: 'Personal Calendar' }])
}));
// oxlint-disable-next-line anti-slop/no-module-mocking -- scripted seam; reads user settings.
vi.mock('$lib/server/db/actions/userSettings', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/server/db/actions/userSettings')>()),
	getUserSettings: vi.fn(async () => null)
}));
// oxlint-disable-next-line anti-slop/no-module-mocking -- scripted seams; read/write groceries.
vi.mock('$lib/server/db/actions/groceries', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/server/db/actions/groceries')>()),
	getOpenGroceries: vi.fn(async () => [{ id: 'g1', name: 'Milk' }]),
	checkGroceryItem: vi.fn(async () => true),
	uncheckGroceryItem: vi.fn(async () => true)
}));

// oxlint-disable-next-line anti-slop/no-module-mocking -- scripted seams; read/write events.
vi.mock('$lib/server/db/actions/events', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/server/db/actions/events')>()),
	getEvent: vi.fn(),
	updateEventById: vi.fn(async (id: string) => ({ id }))
}));
// oxlint-disable-next-line anti-slop/no-module-mocking -- scripted seam; reads calendar memberships.
vi.mock('$lib/server/db/actions/calendarScope', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/server/db/actions/calendarScope')>()),
	getAccessibleCalendarIds: vi.fn(async () => ['cal-me'])
}));
// oxlint-disable-next-line anti-slop/no-module-mocking -- fire-and-forget push fan-out.
vi.mock('$lib/server/services/eventsChangedNudge', () => ({ nudgeEventsChanged: vi.fn() }));

import { GET, POST } from './+server';
import { handle } from '../../../hooks.server';
import { getUserForApiToken } from '$lib/server/db/actions/apiTokens';
import { getMutableTask, getTasksForUser, toggleTaskComplete } from '$lib/server/db/actions/tasks';
import { listCalendarsForUser } from '$lib/server/services/calendarData';
import { getEvent, updateEventById } from '$lib/server/db/actions/events';
import { checkGroceryItem, uncheckGroceryItem } from '$lib/server/db/actions/groceries';
import { clearRateLimitState } from '$lib/server/utils/rateLimit';
import type { JsonBody } from '$lib/server/mcp/routeBridge';

const USER = { id: 'user-1' };
let rpcId = 0;

function rpcRequest(method: string, params?: JsonBody): Request {
	rpcId += 1;
	return new Request('https://www.familyplanz.com/api/mcp', {
		method: 'POST',
		headers: {
			'content-type': 'application/json',
			accept: 'application/json, text/event-stream',
			authorization: 'Bearer fp_good'
		},
		body: JSON.stringify({ jsonrpc: '2.0', id: rpcId, method, params })
	});
}

function eventFor(request: Request, user: { id: string } | null = USER) {
	// SAFETY: test double — the endpoint reads request, url and locals only.
	return {
		request,
		url: new URL(request.url),
		locals: { user, session: null }
	} as never;
}

type RpcBody = {
	result?: {
		tools?: { name: string; annotations?: Record<string, boolean> }[];
		serverInfo?: { name: string };
		content?: { type: string; text: string }[];
		isError?: boolean;
	};
	error?: { code: number; message: string };
};

async function rpc(method: string, params?: JsonBody): Promise<RpcBody> {
	const res = await POST(eventFor(rpcRequest(method, params)));
	expect(res.status).toBe(200);
	return res.json();
}

async function callTool(name: string, args: JsonBody) {
	const body = await rpc('tools/call', { name, arguments: args });
	const result = body.result!;
	const text = result.content?.[0]?.text ?? '';
	return { isError: result.isError ?? false, text, data: result.isError ? null : JSON.parse(text) };
}

beforeEach(() => {
	vi.clearAllMocks();
	clearRateLimitState();
	state.selectQueue = [];
});

const EXPECTED_TOOLS = [
	'add_grocery',
	'complete_task',
	'create_event',
	'create_task',
	'delete_event',
	'get_today',
	'list_calendars',
	'list_events',
	'list_groceries',
	'list_meals',
	'list_tasks',
	'toggle_grocery',
	'update_event',
	'update_task'
];

describe('POST /api/mcp — protocol', () => {
	it('answers initialize with server info and the tools capability', async () => {
		const body = await rpc('initialize', {
			protocolVersion: '2025-06-18',
			capabilities: {},
			clientInfo: { name: 'test', version: '0' }
		});
		expect(body.result?.serverInfo?.name).toBe('familyplanz');
	});

	it('lists every tool with annotations', async () => {
		const body = await rpc('tools/list');
		const tools = body.result?.tools ?? [];
		expect(tools.map((t) => t.name).sort()).toEqual(EXPECTED_TOOLS);
		const byName = new Map(tools.map((t) => [t.name, t]));
		expect(byName.get('list_tasks')?.annotations?.readOnlyHint).toBe(true);
		expect(byName.get('get_today')?.annotations?.readOnlyHint).toBe(true);
		expect(byName.get('delete_event')?.annotations?.destructiveHint).toBe(true);
		expect(byName.get('create_task')?.annotations?.readOnlyHint).toBe(false);
		expect(byName.get('complete_task')?.annotations?.idempotentHint).toBe(true);
	});

	it('rejects a caller with no authenticated user (defence in depth behind the hook)', async () => {
		const res = await POST(eventFor(rpcRequest('tools/list'), null));
		expect(res.status).toBe(401);
		expect(res.headers.get('www-authenticate')).toContain('Bearer');
	});

	it('GET is 405 (stateless server: no SSE stream)', async () => {
		const res = await GET(eventFor(new Request('https://www.familyplanz.com/api/mcp')));
		expect(res.status).toBe(405);
		expect(res.headers.get('allow')).toBe('POST');
	});

	it('rate-limits per token owner with 429', async () => {
		let last: Response | null = null;
		for (let i = 0; i < 121; i++) last = await POST(eventFor(rpcRequest('tools/list')));
		expect(last?.status).toBe(429);
		expect(last?.headers.get('retry-after')).toBeTruthy();
		// Another user keeps their own budget.
		const other = await POST(eventFor(rpcRequest('tools/list'), { id: 'user-2' }));
		expect(other.status).toBe(200);
	});

	it('composes with the hooks Bearer seam: good token → tools/list', async () => {
		// SAFETY: partial row/event double — the code under test reads only these fields.
		vi.mocked(getUserForApiToken).mockResolvedValue(USER as never);
		const request = rpcRequest('tools/list');
		const event = {
			url: new URL(request.url),
			request,
			cookies: { get: () => undefined, set: () => {} },
			locals: { user: null, session: null }
		};
		// SAFETY: partial row/event double — the code under test reads only these fields.
		const res = await handle({ event: event as never, resolve: (e) => POST(e as never) });
		expect(res.status).toBe(200);
		const body: RpcBody = await res.json();
		expect(body.result?.tools?.length).toBe(EXPECTED_TOOLS.length);
	});
});

describe('POST /api/mcp — tools run the REST handlers', () => {
	it('list_calendars returns the REST payload for the token owner', async () => {
		const out = await callTool('list_calendars', {});
		expect(out.data).toEqual({ calendars: [{ id: 'cal-me', name: 'Personal Calendar' }] });
		expect(vi.mocked(listCalendarsForUser).mock.calls[0][0]).toBe('user-1');
	});

	it('list_tasks scopes to the caller (family + zone) like GET /api/tasks', async () => {
		// SAFETY: partial row/event double — the code under test reads only these fields.
		vi.mocked(getTasksForUser).mockResolvedValue([{ id: 't1', title: 'Feed the dog' }] as never);
		const out = await callTool('list_tasks', {});
		expect(out.data.tasks).toEqual([{ id: 't1', title: 'Feed the dog', eventCalendarId: null }]);
		expect(vi.mocked(getTasksForUser)).toHaveBeenCalledWith('user-1', 'fam-1', 'UTC');
	});

	it('list_events refuses a range wider than 62 days (REST validation)', async () => {
		const out = await callTool('list_events', { from: '2026-01-01', to: '2026-04-01' });
		expect(out.isError).toBe(true);
		expect(out.text).toContain('62 days');
	});

	it('create_task validates input with zod before any handler runs', async () => {
		const out = await callTool('create_task', { title: '' });
		expect(out.isError).toBe(true);
	});

	it('complete_task completes an open task via the REST toggle', async () => {
		const open = { id: 't1', userId: 'user-1', title: 'Dishes', completedAt: null };
		// SAFETY: partial row/event double — the code under test reads only these fields.
		vi.mocked(getMutableTask).mockResolvedValue(open as never);
		state.selectQueue = [[open]];
		// SAFETY: partial row/event double — the code under test reads only these fields.
		vi.mocked(toggleTaskComplete).mockResolvedValue({
			...open,
			completedAt: '2026-12-08T10:00:00.000Z'
		} as never);

		const out = await callTool('complete_task', { taskId: 't1' });

		expect(out.data.task.completedAt).toBe('2026-12-08T10:00:00.000Z');
		expect(vi.mocked(toggleTaskComplete)).toHaveBeenCalledWith('t1', 'user-1', 'UTC');
	});

	it('complete_task never un-completes an already-done one-off task', async () => {
		// SAFETY: partial row/event double — the code under test reads only these fields.
		vi.mocked(getMutableTask).mockResolvedValue({
			id: 't1',
			userId: 'user-1',
			completedAt: '2026-12-01T00:00:00.000Z',
			recurrenceFrequency: null
		} as never);

		const out = await callTool('complete_task', { taskId: 't1' });

		expect(out.data.alreadyCompleted).toBe(true);
		expect(vi.mocked(toggleTaskComplete)).not.toHaveBeenCalled();
	});

	it('complete_task on a task the caller cannot touch is a not-found error', async () => {
		vi.mocked(getMutableTask).mockResolvedValue(undefined);
		const out = await callTool('complete_task', { taskId: 'nope' });
		expect(out.isError).toBe(true);
		expect(out.text).toContain('Task not found');
	});

	it('toggle_grocery maps checked → check / uncheck ops', async () => {
		await callTool('toggle_grocery', { itemId: 'g1', scope: 'family', checked: true });
		expect(vi.mocked(checkGroceryItem)).toHaveBeenCalledWith(
			{ userId: 'user-1', familyId: 'fam-1' },
			'g1'
		);
		await callTool('toggle_grocery', { itemId: 'g1', scope: 'mine', checked: false });
		expect(vi.mocked(uncheckGroceryItem)).toHaveBeenCalledWith(
			{ userId: 'user-1', familyId: null },
			'g1'
		);
	});

	it('update_event keeps a series recurring when the patch sends no rule', async () => {
		const series = {
			id: 'event-1',
			calendarId: 'cal-me',
			ownerId: 'user-1',
			title: 'Piano',
			start: '2026-12-01T16:00:00.000Z',
			end: null,
			description: null,
			location: null,
			allDay: false,
			reminderMinutes: null,
			recurrenceFrequency: 'weekly',
			recurrenceInterval: 1,
			recurrenceByDay: ['TU'],
			recurrenceCount: null,
			recurrenceUntil: null
		};
		// SAFETY: partial row double — the PUT reads only these fields.
		vi.mocked(getEvent).mockResolvedValue(series as never);

		const out = await callTool('update_event', { eventId: 'event-1', title: 'Piano lesson' });

		expect(out.isError).toBe(false);
		expect(vi.mocked(updateEventById).mock.calls[0][1]).toMatchObject({
			title: 'Piano lesson',
			recurrenceFrequency: 'weekly',
			recurrenceByDay: ['TU']
		});
	});
});
