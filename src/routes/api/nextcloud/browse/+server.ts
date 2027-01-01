/** GET /api/nextcloud/browse?path= — one folder of the person's Nextcloud. */
import { browseNextcloudEndpoint } from '$lib/domains/calendar/index.server';

export const GET = browseNextcloudEndpoint.handler;
