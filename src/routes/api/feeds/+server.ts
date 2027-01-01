/** GET/POST /api/feeds — ICS feed subscriptions (migration 031). */
import { addFeedEndpoint, listFeedsEndpoint } from '$lib/domains/calendar/index.server';

export const GET = listFeedsEndpoint.handler;
export const POST = addFeedEndpoint.handler;
