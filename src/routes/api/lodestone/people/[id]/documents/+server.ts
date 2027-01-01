/** GET/POST /api/lodestone/people/[id]/documents — documents linked to a person in Lodestone (#366). */
import {
	addPersonDocumentEndpoint,
	listPersonDocumentsEndpoint
} from '$lib/domains/calendar/index.server';

export const GET = listPersonDocumentsEndpoint.handler;
export const POST = addPersonDocumentEndpoint.handler;
