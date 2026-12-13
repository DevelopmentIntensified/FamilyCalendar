/**
 * `POST /api/mcp` against real Postgres: the token-only gate and its RFC 6750
 * challenge, the per-owner rate limit, the JSON-RPC surface (initialize,
 * tools/list) and that each tool runs through the REAL `/api` endpoint as the
 * token owner — rows written by one tool are read back by another, and the
 * endpoint's own refusals surface as `isError` results.
 *
 * Doc: ./README.md#mcp-server
 */
import { describe, expect } from 'vitest';
import { eq } from 'drizzle-orm';
import { actorFromUser } from '$lib/kernel/ctx/actor';
import type { Db } from '$lib/kernel/db/database.server';
import { tasks } from '$lib/kernel/db/tables.server';
import { invoke } from '$lib/kernel/testing/invokeHandlers.server';
import { seedUser } from '$lib/kernel/testing/seedRows.server';
import { rollbackTest } from '$lib/kernel/testing/testDb.server';
import type { JsonValue } from '$lib/kernel/validation/validators';
import { goldenCtx } from './testing/goldenCtx.server';
import { GET, POST } from '../../routes/api/mcp/+server';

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
	'list_tasks',
	'toggle_grocery',
	'update_event',
	'update_task'
];

type RpcBody = {
	result?: {
		tools?: { name: string; annotations?: Record<string, boolean> }[];
		serverInfo?: { name: string };
		content?: { type: string; text: string }[];
		isError?: boolean;
	};
	error?: { code: number; message: string };
};

async function harness(db: Db) {
	const ctx = goldenCtx({ db });
	const person = await seedUser(db, { firstName: 'Mia', lastName: 'Lee' });
	const actor = actorFromUser(person, 'token');
	let rpcId = 0;

	async function rpc(method: string, params?: { [key: string]: JsonValue }): Promise<RpcBody> {
		rpcId += 1;
		const res = await invoke(POST, {
			ctx,
			actor,
			user: person,
			method: 'POST',
			path: '/api/mcp',
			headers: { accept: 'application/json, text/event-stream' },
			body: { jsonrpc: '2.0', id: rpcId, method, ...(params ? { params } : {}) }
		});
		expect(res.status).toBe(200);
		// SAFETY: the transport answers a JSON-RPC envelope in JSON mode.
		return res.body as RpcBody;
	}

	async function callTool(name: string, args: { [key: string]: JsonValue }) {
		const body = await rpc('tools/call', { name, arguments: args });
		const result = body.result ?? {};
		const text = result.content?.[0]?.text ?? '';
		const isError = result.isError ?? false;
		return { isError, text, data: isError ? null : JSON.parse(text) };
	}

	return { ctx, person, actor, rpc, callTool };
}

describe('POST /api/mcp — auth gate', () => {
	rollbackTest('answers 401 + bare Bearer challenge without a token', async (db) => {
		const ctx = goldenCtx({ db });
		const res = await invoke(POST, { ctx, actor: null, method: 'POST', body: {} });
		expect(res.status).toBe(401);
		expect(res.body).toEqual({ error: 'Unauthorized' });
		expect(res.headers.get('www-authenticate')).toBe('Bearer realm="FamilyPlanz"');
	});

	rollbackTest('refuses a cookie session: the endpoint is token-only', async (db) => {
		const ctx = goldenCtx({ db });
		const person = await seedUser(db);
		const res = await invoke(POST, {
			ctx,
			actor: actorFromUser(person, 'session'),
			method: 'POST',
			body: {}
		});
		expect(res.status).toBe(401);
		expect(res.headers.get('www-authenticate')).toBe('Bearer realm="FamilyPlanz"');
	});

	rollbackTest('answers 429 with retry-after once the owner is over the limit', async (db) => {
		const ctx = { ...goldenCtx({ db }), limiter: { allow: () => false } };
		const person = await seedUser(db);
		const res = await invoke(POST, {
			ctx,
			actor: actorFromUser(person, 'token'),
			method: 'POST',
			body: { jsonrpc: '2.0', id: 1, method: 'tools/list' }
		});
		expect(res.status).toBe(429);
		expect(res.headers.get('retry-after')).toBe('60');
		expect(res.body).toMatchObject({ jsonrpc: '2.0', error: { code: -32000 } });
	});

	rollbackTest('GET answers 405 with allow: POST', async (db) => {
		const res = await invoke(GET, { ctx: goldenCtx({ db }), method: 'GET' });
		expect(res.status).toBe(405);
		expect(res.headers.get('allow')).toBe('POST');
	});
});

describe('POST /api/mcp — protocol', () => {
	rollbackTest('answers initialize with the server info', async (db) => {
		const { rpc } = await harness(db);
		const body = await rpc('initialize', {
			protocolVersion: '2025-06-18',
			capabilities: {},
			clientInfo: { name: 'test', version: '0' }
		});
		expect(body.result?.serverInfo?.name).toBe('familyplanz');
	});

	rollbackTest('lists every tool, with delete_event the only destructive one', async (db) => {
		const { rpc } = await harness(db);
		const body = await rpc('tools/list');
		const tools = body.result?.tools ?? [];
		expect(tools.map((tool) => tool.name).sort()).toEqual(EXPECTED_TOOLS);
		const destructive = tools.filter((tool) => tool.annotations?.destructiveHint);
		expect(destructive.map((tool) => tool.name)).toEqual(['delete_event']);
	});
});

describe('POST /api/mcp — tools run through the real endpoints', () => {
	rollbackTest('create_task writes a row that list_tasks reads back', async (db) => {
		const { callTool, person } = await harness(db);

		const created = await callTool('create_task', { title: 'Rake leaves', priority: 'high' });
		expect(created.isError).toBe(false);
		expect(created.data.task).toMatchObject({
			title: 'Rake leaves',
			priority: 'high',
			userId: person.id
		});

		const listed = await callTool('list_tasks', {});
		expect(listed.data.tasks.map((task: { title: string }) => task.title)).toContain('Rake leaves');
	});

	rollbackTest('complete_task checks a one-off off once and never un-completes it', async (db) => {
		const { callTool } = await harness(db);
		const created = await callTool('create_task', { title: 'Buy milk' });
		const taskId: string = created.data.task.id;

		const first = await callTool('complete_task', { taskId });
		expect(first.isError).toBe(false);
		const second = await callTool('complete_task', { taskId });
		expect(second.data).toEqual({ alreadyCompleted: true, taskId });

		const [row] = await db.select().from(tasks).where(eq(tasks.id, taskId));
		expect(row.completedAt).not.toBeNull();
	});

	rollbackTest("complete_task answers 404 for a task the caller can't touch", async (db) => {
		const { callTool } = await harness(db);
		const stranger = await seedUser(db);
		const [theirs] = await db
			.insert(tasks)
			.values({ title: 'Private', userId: stranger.id })
			.returning();

		const res = await callTool('complete_task', { taskId: theirs.id });
		expect(res).toMatchObject({ isError: true, text: '404: Task not found' });
	});

	rollbackTest(
		'surfaces an endpoint refusal as an isError result with its sentence',
		async (db) => {
			const { callTool } = await harness(db);
			const res = await callTool('update_task', { taskId: crypto.randomUUID(), title: 'x' });
			expect(res.isError).toBe(true);
			expect(res.text).toMatch(/^404: /);
		}
	);

	rollbackTest('add_grocery and toggle_grocery round-trip through list_groceries', async (db) => {
		const { callTool } = await harness(db);

		const added = await callTool('add_grocery', { scope: 'mine', input: '2 milk' });
		expect(added.isError).toBe(false);
		const itemId: string = added.data.item.id;

		const open = await callTool('list_groceries', { scope: 'mine' });
		expect(open.data.items.map((item: { id: string }) => item.id)).toContain(itemId);

		const checked = await callTool('toggle_grocery', { itemId, scope: 'mine', checked: true });
		expect(checked.isError).toBe(false);
		const after = await callTool('list_groceries', { scope: 'mine' });
		expect(after.data.items.map((item: { id: string }) => item.id)).not.toContain(itemId);
	});

	rollbackTest(
		'create_event lands on the personal calendar and list_events reads it',
		async (db) => {
			const { callTool } = await harness(db);

			const created = await callTool('create_event', {
				title: 'Piano recital',
				start: '2026-06-03T18:00:00Z',
				end: '2026-06-03T19:00:00Z'
			});
			expect(created.isError).toBe(false);

			const calendars = await callTool('list_calendars', {});
			expect(calendars.isError).toBe(false);

			const listed = await callTool('list_events', { from: '2026-06-01', to: '2026-06-07' });
			expect(listed.isError).toBe(false);
			expect(listed.data.events.map((event: { title: string }) => event.title)).toContain(
				'Piano recital'
			);
		}
	);

	rollbackTest('list_events refuses a range wider than the endpoint allows', async (db) => {
		const { callTool } = await harness(db);
		const res = await callTool('list_events', { from: '2026-01-01', to: '2026-12-31' });
		expect(res.isError).toBe(true);
		expect(res.text).toMatch(/^400: /);
	});

	rollbackTest('get_today answers the Day Dashboard for a given day', async (db) => {
		const { callTool } = await harness(db);
		const res = await callTool('get_today', { date: '2026-06-03' });
		expect(res.isError).toBe(false);
	});
});
