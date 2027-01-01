/** One link: DELETE removes it (never either item). */
import { deleteLinkEndpoint } from '$lib/domains/links/index.server';

export const DELETE = deleteLinkEndpoint.handler;
