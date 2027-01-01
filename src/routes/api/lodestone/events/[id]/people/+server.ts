/** GET/PUT /api/lodestone/events/[id]/people — who is tagged on an Event (#366). */
import { getEventPeopleEndpoint, setEventPeopleEndpoint } from '$lib/domains/calendar/index.server';

export const GET = getEventPeopleEndpoint.handler;
export const PUT = setEventPeopleEndpoint.handler;
