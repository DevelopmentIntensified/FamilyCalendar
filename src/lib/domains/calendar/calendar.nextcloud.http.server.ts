/**
 * calendar nextcloud http: `/api/nextcloud` (connect, read, disconnect) and
 * `GET /api/nextcloud/browse`. Signed-in people only; the app password goes
 * in, never out.
 *
 * Doc: ./README.md#nextcloud
 */
import { endpoint, ok } from '$lib/kernel/http/endpoint.server';
import { z } from '$lib/kernel/validation/validators';
import {
	browseNextcloud,
	getNextcloud,
	removeNextcloud,
	saveNextcloud
} from './calendar.nextcloud.service.server';

const NextcloudBody = z.object(
	{
		baseUrl: z.string().max(500).optional().default(''),
		username: z.string().max(200).optional().default(''),
		appPassword: z.string().max(500).nullable().optional()
	},
	{ error: 'Invalid JSON' }
);
const BrowseQuery = z.object({ path: z.string().max(500).optional().default('') });

/** `GET /api/nextcloud`: the connection (no password). */
export const getNextcloudEndpoint = endpoint({
	auth: 'user',
	handle: async ({ ctx, actor }) => ok(await getNextcloud(ctx, actor))
});

/** `PUT /api/nextcloud`: connect or reconnect after trying the login against Nextcloud. */
export const saveNextcloudEndpoint = endpoint({
	auth: 'user',
	body: NextcloudBody,
	rateLimit: {
		scope: 'nextcloud-link',
		limit: 10,
		windowMs: 60_000,
		message: 'Too many tries. Wait a minute.'
	},
	handle: async ({ ctx, actor, body }) => ok(await saveNextcloud(ctx, actor, body))
});

/** `DELETE /api/nextcloud`: disconnect. */
export const removeNextcloudEndpoint = endpoint({
	auth: 'user',
	handle: async ({ ctx, actor }) => ok(await removeNextcloud(ctx, actor))
});

/** `GET /api/nextcloud/browse?path=`: one folder of the person's files. */
export const browseNextcloudEndpoint = endpoint({
	auth: 'user',
	query: BrowseQuery,
	rateLimit: {
		scope: 'nextcloud-browse',
		limit: 60,
		windowMs: 60_000,
		message: 'Too many tries. Wait a minute.'
	},
	handle: async ({ ctx, actor, query }) => ok(await browseNextcloud(ctx, actor, query.path))
});
