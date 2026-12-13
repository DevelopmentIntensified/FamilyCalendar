/** GET/PUT/DELETE /api/lodestone — the two-way Lodestone link (#361). */
import {
	getLodestoneLinkEndpoint,
	removeLodestoneLinkEndpoint,
	saveLodestoneLinkEndpoint
} from '$lib/domains/calendar/index.server';

export const GET = getLodestoneLinkEndpoint.handler;
export const PUT = saveLodestoneLinkEndpoint.handler;
export const DELETE = removeLodestoneLinkEndpoint.handler;
