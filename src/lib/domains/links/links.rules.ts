/**
 * links rules: the closed set of link kinds, the unordered-pair canonical form
 * the table stores, and which pairs may be linked.
 *
 * A link is always anchored on a Task: Task <-> Event, Task <-> Bill,
 * Task <-> Grocery Item. Pairs that do not involve a Task are refused until a
 * later kind (document, contact) widens the rule in this one place.
 *
 * Doc: ./README.md#invariants
 */

export const LINK_KINDS = ['task', 'event', 'bill', 'grocery_item'] as const;
export type LinkKind = (typeof LINK_KINDS)[number];

export function isLinkKind(value: unknown): value is LinkKind {
	return typeof value === 'string' && LINK_KINDS.some((kind) => kind === value);
}

/** One end of a link. */
export type LinkRef = { readonly kind: LinkKind; readonly id: string };

/** An unordered pair in the order the table stores it (smaller end first). */
export type LinkPair = { readonly a: LinkRef; readonly b: LinkRef };

function compareRef(x: LinkRef, y: LinkRef): number {
	if (x.kind !== y.kind) return x.kind < y.kind ? -1 : 1;
	if (x.id === y.id) return 0;
	return x.id < y.id ? -1 : 1;
}

/** The one stored order of a pair, so (A,B) and (B,A) are the same row. */
export function canonicalPair(x: LinkRef, y: LinkRef): LinkPair {
	return compareRef(x, y) <= 0 ? { a: x, b: y } : { a: y, b: x };
}

export type PairRefusal = 'same_entity' | 'needs_task' | 'two_tasks';

/** Why a pair cannot be linked, or `null` when it can. */
export function pairRefusal(x: LinkRef, y: LinkRef): PairRefusal | null {
	if (x.kind === y.kind && x.id === y.id) return 'same_entity';
	if (x.kind !== 'task' && y.kind !== 'task') return 'needs_task';
	if (x.kind === 'task' && y.kind === 'task') return 'two_tasks';
	return null;
}

/** The end of a stored pair that is NOT `self` (a Task link has exactly one other end). */
export function otherEnd(pair: LinkPair, self: LinkRef): LinkRef {
	return pair.a.kind === self.kind && pair.a.id === self.id ? pair.b : pair.a;
}

/** The Task end of a pair that is anchored on one. */
export function taskEnd(pair: LinkPair): LinkRef | null {
	if (pair.a.kind === 'task') return pair.a;
	if (pair.b.kind === 'task') return pair.b;
	return null;
}

export function refKey(ref: LinkRef): string {
	return `${ref.kind}:${ref.id}`;
}

/** Most links one entity may carry; the list read is capped at the same number. */
export const MAX_LINKS_PER_ENTITY = 100;
