/**
 * links — public isomorphic interface: the kinds, the wire types and the pure
 * pair rules. Other modules import links ONLY through this file or
 * index.server.ts. Doc: ./README.md#public-interface
 */
export {
	LINK_KINDS,
	isLinkKind,
	canonicalPair,
	pairRefusal,
	MAX_LINKS_PER_ENTITY
} from './links.rules';
export type { LinkKind, LinkRef } from './links.rules';
export type { LinkEndWire, LinkWire, LinkListResponse } from './links.contract';
