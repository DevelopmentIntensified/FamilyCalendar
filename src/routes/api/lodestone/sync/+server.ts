/** POST /api/lodestone/sync — pull Lodestone dates in, send birthdays back (#361). */
import { syncLodestoneEndpoint } from '$lib/domains/calendar/index.server';

export const POST = syncLodestoneEndpoint.handler;
