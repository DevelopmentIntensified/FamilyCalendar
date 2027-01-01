/** One link: DELETE removes it (never either item). */
import { deleteLinkEndpoint, patchLinkEndpoint } from '$lib/domains/links/index.server';

export const PATCH = patchLinkEndpoint.handler;
export const DELETE = deleteLinkEndpoint.handler;
