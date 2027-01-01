/**
 * calendar feeds http: `/api/feeds` (ICS feed subscriptions) and
 * `/api/events/[id]/links` (document links on an event). Signed-in people
 * only; writes are rate-limited.
 *
 * Doc: ./README.md#ics-feeds-and-document-links
 */
import { endpoint, ok } from '$lib/kernel/http/endpoint.server';
import { z } from '$lib/kernel/validation/validators';
import { CalendarEventParams } from './calendar.contract';
import {
	addEventLink,
	addFeed,
	getFeeds,
	listEventLinks,
	removeEventLink,
	removeFeed,
	syncFeed
} from './calendar.feeds.service.server';

const FeedParams = z.object({ id: z.string() });
const FeedBody = z.object(
	{
		url: z.string().max(2000).optional().default(''),
		name: z.string().max(200).optional().default(''),
		calendarId: z.string().max(200).optional().default('')
	},
	{ error: 'Invalid JSON' }
);
const EventLinkParams = z.object({ id: z.string(), linkId: z.string() });
const LinkBody = z.object(
	{
		url: z.string().max(2000).optional().default(''),
		title: z.string().max(200).optional().default('')
	},
	{ error: 'Invalid JSON' }
);

const writeLimit = {
	scope: 'calendar-feeds',
	limit: 20,
	windowMs: 60_000,
	message: 'Too many tries. Wait a minute.'
} as const;

/** `GET /api/feeds`: the person's feeds and the calendars one may land on. */
export const listFeedsEndpoint = endpoint({
	auth: 'user',
	handle: async ({ ctx, actor }) => ok(await getFeeds(ctx, actor))
});

/** `POST /api/feeds`: read the feed once, subscribe, and add its events. */
export const addFeedEndpoint = endpoint({
	auth: 'user',
	body: FeedBody,
	rateLimit: writeLimit,
	handle: async ({ ctx, actor, body }) => ok(await addFeed(ctx, actor, body))
});

/** `DELETE /api/feeds/[id]`: unsubscribe. The events already added stay. */
export const removeFeedEndpoint = endpoint({
	auth: 'user',
	params: FeedParams,
	handle: async ({ ctx, actor, params }) => ok(await removeFeed(ctx, actor, params.id))
});

/** `POST /api/feeds/[id]/sync`: read the feed again. */
export const syncFeedEndpoint = endpoint({
	auth: 'user',
	params: FeedParams,
	rateLimit: writeLimit,
	handle: async ({ ctx, actor, params }) => ok(await syncFeed(ctx, actor, params.id))
});

/** `GET /api/events/[id]/links`. */
export const listEventLinksEndpoint = endpoint({
	auth: 'user',
	params: CalendarEventParams,
	handle: async ({ ctx, actor, params }) =>
		ok({ links: await listEventLinks(ctx, actor, params.id) })
});

/** `POST /api/events/[id]/links`. */
export const addEventLinkEndpoint = endpoint({
	auth: 'user',
	params: CalendarEventParams,
	body: LinkBody,
	rateLimit: writeLimit,
	handle: async ({ ctx, actor, params, body }) =>
		ok(await addEventLink(ctx, actor, params.id, body))
});

/** `DELETE /api/events/[id]/links/[linkId]`. */
export const removeEventLinkEndpoint = endpoint({
	auth: 'user',
	params: EventLinkParams,
	handle: async ({ ctx, actor, params }) =>
		ok(await removeEventLink(ctx, actor, params.id, params.linkId))
});
