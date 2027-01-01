/** DELETE /api/feeds/[id] — unsubscribe; its events stay. */
import { removeFeedEndpoint } from '$lib/domains/calendar/index.server';

export const DELETE = removeFeedEndpoint.handler;
