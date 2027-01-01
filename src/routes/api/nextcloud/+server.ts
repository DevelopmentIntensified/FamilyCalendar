/** GET/PUT/DELETE /api/nextcloud — the Nextcloud connection (migration 036). */
import {
	getNextcloudEndpoint,
	removeNextcloudEndpoint,
	saveNextcloudEndpoint
} from '$lib/domains/calendar/index.server';

export const GET = getNextcloudEndpoint.handler;
export const PUT = saveNextcloudEndpoint.handler;
export const DELETE = removeNextcloudEndpoint.handler;
