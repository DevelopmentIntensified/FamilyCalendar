/**
 * calendar lodestone http: the four `/api/lodestone` handlers over the
 * two-way Lodestone link (#361). Signed-in people only; the token goes in,
 * never out.
 *
 * Doc: ./README.md#lodestone-link
 */
import { endpoint, ok } from '$lib/kernel/http/endpoint.server';
import { z } from '$lib/kernel/validation/validators';
import {
	getLodestoneLink,
	removeLodestoneLink,
	saveLodestoneLink,
	syncLodestone
} from './calendar.lodestone.service.server';

const LodestoneLinkBody = z.object(
	{
		baseUrl: z.string().max(500).optional().default(''),
		token: z.string().max(500).nullable().optional(),
		calendarId: z.string().max(200).optional().default('')
	},
	{ error: 'Invalid JSON' }
);

/** `GET /api/lodestone`: the link (no token) and the calendars it may write into. */
export const getLodestoneLinkEndpoint = endpoint({
	auth: 'user',
	handle: async ({ ctx, actor }) => ok(await getLodestoneLink(ctx, actor))
});

/** `PUT /api/lodestone`: link or relink after trying the token against Lodestone. */
export const saveLodestoneLinkEndpoint = endpoint({
	auth: 'user',
	body: LodestoneLinkBody,
	rateLimit: {
		scope: 'lodestone-link',
		limit: 10,
		windowMs: 60_000,
		message: 'Too many tries. Wait a minute.'
	},
	handle: async ({ ctx, actor, body }) =>
		ok(
			await saveLodestoneLink(ctx, actor, {
				baseUrl: body.baseUrl,
				token: body.token,
				calendarId: body.calendarId
			})
		)
});

/** `DELETE /api/lodestone`: unlink. Events already added stay. */
export const removeLodestoneLinkEndpoint = endpoint({
	auth: 'user',
	handle: async ({ ctx, actor }) => ok(await removeLodestoneLink(ctx, actor))
});

/** `POST /api/lodestone/sync`: one run both ways. */
export const syncLodestoneEndpoint = endpoint({
	auth: 'user',
	rateLimit: {
		scope: 'lodestone-sync',
		limit: 6,
		windowMs: 60_000,
		message: 'Syncing too often. Wait a minute.'
	},
	handle: async ({ ctx, actor }) => ok(await syncLodestone(ctx, actor))
});
