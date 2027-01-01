/**
 * links contract: the request shapes and wire rows of `/api/links`.
 *
 * Doc: ./README.md#invariants
 */
import { z } from '$lib/kernel/validation/validators';
import { LINK_KINDS } from './links.rules';

export const LINK_KIND_INVALID = 'Unknown link kind';
export const LINK_ID_REQUIRED = 'id is required';
export const LINK_SAME_ENTITY = 'An item cannot be linked to itself';
export const LINK_NEEDS_TASK = 'A link needs a task on one side';
export const LINK_TWO_TASKS =
	'Link a task to an event, a bill or a shopping item, not to another task';
export const LINK_NOT_FOUND = 'Link not found';
export const LINK_TASK_FORBIDDEN = 'No access to this task';
export const LINK_TOO_MANY = 'Too many links on one item';

const Kind = z.enum(LINK_KINDS, { error: LINK_KIND_INVALID });
const Id = z.string({ error: LINK_ID_REQUIRED }).trim().min(1, { error: LINK_ID_REQUIRED });

/** `GET /api/links?kind=&id=`: the links of one item. */
export const LinkListQuery = z.object({ kind: Kind, id: Id });
export type LinkListQuery = z.infer<typeof LinkListQuery>;

/** `POST /api/links`: the two ends, in either order. */
export const LinkCreateBody = z.object({
	aKind: Kind,
	aId: Id,
	bKind: Kind,
	bId: Id
});
export type LinkCreateBody = z.infer<typeof LinkCreateBody>;

export const LinkRouteParams = z.object({ id: z.string() });
export type LinkRouteParams = z.infer<typeof LinkRouteParams>;

/** The resolved other end of a link, as the UI draws a chip. */
export type LinkEndWire = {
	kind: (typeof LINK_KINDS)[number];
	id: string;
	title: string;
	/** Due date, event start or null. */
	at: string | null;
	/** Task completed, item checked off, bill paid. */
	done: boolean;
	amountCents: number | null;
};

/** One link seen from one of its ends: the link id and the OTHER end. */
export type LinkWire = { id: string; other: LinkEndWire };
export type LinkListResponse = { links: LinkWire[] };
