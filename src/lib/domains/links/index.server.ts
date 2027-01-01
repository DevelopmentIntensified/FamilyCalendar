/**
 * links — public server interface: the services and the `/api/links` handlers.
 * Rank 11: it calls `family`, `calendar`, `tasks` and `groceries` through their
 * entries and declares no port.
 *
 * Doc: ./README.md#public-interface
 */
export { addLink, listLinks, removeLink } from './links.service.server';
export { createLinkEndpoint, deleteLinkEndpoint, listLinksEndpoint } from './links.http.server';
