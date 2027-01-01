/** DELETE /api/events/[id]/links/[linkId]. */
import { removeEventLinkEndpoint } from '$lib/domains/calendar/index.server';

export const DELETE = removeEventLinkEndpoint.handler;
