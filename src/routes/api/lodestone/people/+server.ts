/** GET /api/lodestone/people — everyone in Lodestone, for the tag picker (#366). */
import { listLodestonePeopleEndpoint } from '$lib/domains/calendar/index.server';

export const GET = listLodestonePeopleEndpoint.handler;
