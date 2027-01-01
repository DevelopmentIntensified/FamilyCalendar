/** GET/POST /api/events/[id]/links — document links on an event (migration 031). */
import { addEventLinkEndpoint, listEventLinksEndpoint } from '$lib/domains/calendar/index.server';

export const GET = listEventLinksEndpoint.handler;
export const POST = addEventLinkEndpoint.handler;
