import { describe, it, expect } from 'vitest';
import { json, error, type RequestHandler } from '@sveltejs/kit';
import { callRoute } from './routeBridge';

// SAFETY: test double — callRoute only forwards the user into locals.
const user = { id: 'user-1' } as NonNullable<App.Locals['user']>;

describe('callRoute (MCP → REST handler bridge)', () => {
	it('runs the handler as the token owner with no session', async () => {
		const handler: RequestHandler = async ({ locals }) =>
			json({ userId: locals.user?.id, session: locals.session });

		const out = await callRoute(handler, { user, origin: 'https://x.test', path: '/api/tasks' });

		expect(out).toEqual({ status: 200, body: { userId: 'user-1', session: null } });
	});

	it('passes method, path, query, params and JSON body through', async () => {
		const handler: RequestHandler = async ({ request, url, params }) =>
			json({
				method: request.method,
				path: url.pathname,
				lastSegment: url.pathname.split('/').pop(),
				from: url.searchParams.get('from'),
				param: params.id,
				body: await request.json()
			});

		const out = await callRoute(handler, {
			user,
			origin: 'https://x.test',
			method: 'PUT',
			path: '/api/tasks/t-9',
			params: { id: 't-9' },
			query: { from: '2026-12-01', skip: undefined },
			body: { title: 'Milk' }
		});

		expect(out.body).toEqual({
			method: 'PUT',
			path: '/api/tasks/t-9',
			lastSegment: 't-9',
			from: '2026-12-01',
			param: 't-9',
			body: { title: 'Milk' }
		});
	});

	it('url-encodes path ids so a crafted id cannot walk to another route', async () => {
		const handler: RequestHandler = async ({ url }) => json({ path: url.pathname });

		const out = await callRoute(handler, {
			user,
			origin: 'https://x.test',
			path: ['/api/tasks', '../me'],
			params: { id: '../me' }
		});

		expect(out.body).toEqual({ path: '/api/tasks/..%2Fme' });
	});

	it('returns error statuses and bodies unchanged', async () => {
		const handler: RequestHandler = async () => json({ error: 'Task not found' }, { status: 404 });

		const out = await callRoute(handler, { user, origin: 'https://x.test', path: '/api/tasks/x' });

		expect(out).toEqual({ status: 404, body: { error: 'Task not found' } });
	});

	it('maps a thrown SvelteKit HttpError to its status + message', async () => {
		const handler: RequestHandler = async () => error(403, 'Nope');

		const out = await callRoute(handler, { user, origin: 'https://x.test', path: '/api/x' });

		expect(out).toEqual({ status: 403, body: { error: 'Nope' } });
	});
});
