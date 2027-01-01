/** POST /api/feeds/[id]/sync — read the feed again. */
import { syncFeedEndpoint } from '$lib/domains/calendar/index.server';

export const POST = syncFeedEndpoint.handler;
