/** Entity links (030): GET the links of one item, POST a new link. */
import { createLinkEndpoint, listLinksEndpoint } from '$lib/domains/links/index.server';

export const GET = listLinksEndpoint.handler;
export const POST = createLinkEndpoint.handler;
