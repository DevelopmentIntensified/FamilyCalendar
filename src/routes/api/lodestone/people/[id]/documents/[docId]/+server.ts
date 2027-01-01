/** DELETE /api/lodestone/people/[id]/documents/[docId] (#366). */
import { removePersonDocumentEndpoint } from '$lib/domains/calendar/index.server';

export const DELETE = removePersonDocumentEndpoint.handler;
