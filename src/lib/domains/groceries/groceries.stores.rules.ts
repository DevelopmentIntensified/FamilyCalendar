/**
 * groceries store picker rules: the stores a family has used before, ranked,
 * and what the store field offers while someone types into it.
 *
 * A Store is free text, so "the family's stores" is whatever the history says:
 * Store Memory rows (with their confirm counts) plus every store on an item,
 * open or checked off. Two spellings of one shop (trim + lowercase) are one
 * store, drawn in its most used spelling.
 *
 * The field is a comma list (first = primary, rest = alternates); only the
 * LAST segment is the one being typed, and stores already chosen earlier in
 * the list are never offered again.
 *
 * Doc: ./README.md#invariants
 */
import { groceryStoreKey } from './groceries.colours.rules';
import { NO_STORE_LABEL } from './groceries.items.rules';

/** How many options the picker lists at once. */
export const GROCERY_STORE_OPTION_LIMIT = 8;

/** One piece of history: a store spelling and how often it was used. */
export type GroceryStoreUse = { readonly store: string; readonly count: number };

/** What the store field offers for what has been typed so far. */
export type GroceryStoreOptions = {
	/** The segment being typed, trimmed. */
	readonly query: string;
	/** Known stores that match, best first. */
	readonly matches: string[];
	/** The typed name to offer as "Add '<name>'", or null when it is already known/chosen/blank. */
	readonly add: string | null;
};

function isShop(store: string): boolean {
	const trimmed = store.trim();
	return trimmed !== '' && trimmed !== NO_STORE_LABEL;
}

/** Previously used stores, most used first, ties alphabetical; one entry per shop. */
export function rankGroceryStores(entries: readonly GroceryStoreUse[]): string[] {
	const byKey = new Map<string, { total: number; spellings: Map<string, number> }>();
	for (const entry of entries) {
		if (!isShop(entry.store)) continue;
		const key = groceryStoreKey(entry.store);
		const spelling = entry.store.trim();
		const slot = byKey.get(key) ?? { total: 0, spellings: new Map<string, number>() };
		slot.total += entry.count;
		slot.spellings.set(spelling, (slot.spellings.get(spelling) ?? 0) + entry.count);
		byKey.set(key, slot);
	}
	return [...byKey.values()]
		.map((slot) => ({
			total: slot.total,
			name: [...slot.spellings.entries()].reduce((best, next) =>
				next[1] > best[1] ? next : best
			)[0]
		}))
		.sort((a, b) => b.total - a.total || a.name.toLowerCase().localeCompare(b.name.toLowerCase()))
		.map((store) => store.name);
}

/** History first, then any store on the page the history does not know yet. */
export function mergeGroceryStores(history: readonly string[], page: readonly string[]): string[] {
	const seen = new Set<string>();
	const merged: string[] = [];
	for (const store of [...history, ...page]) {
		if (!isShop(store)) continue;
		const key = groceryStoreKey(store);
		if (seen.has(key)) continue;
		seen.add(key);
		merged.push(store.trim());
	}
	return merged;
}

function splitStoreInput(value: string): { chosen: string[]; query: string } {
	const parts = value.split(',');
	const query = (parts.pop() ?? '').trim();
	const chosen = parts.map((part) => part.trim()).filter(Boolean);
	return { chosen, query };
}

/** 0 = prefix, 1 = a later word starts with it, 2 = anywhere, -1 = no match. */
function matchTier(store: string, queryKey: string): number {
	const key = groceryStoreKey(store);
	if (key.startsWith(queryKey)) return 0;
	if (key.split(/\s+/).some((word) => word.startsWith(queryKey))) return 1;
	if (key.includes(queryKey)) return 2;
	return -1;
}

/**
 * The options for a typed store field: known stores matching the segment
 * being typed (prefix, then word-start, then anywhere; known order within a
 * tier), minus stores already chosen; plus "Add" for a new name.
 */
export function groceryStoreOptions(
	known: readonly string[],
	value: string,
	limit: number = GROCERY_STORE_OPTION_LIMIT
): GroceryStoreOptions {
	const { chosen, query } = splitStoreInput(value);
	const chosenKeys = new Set(chosen.map(groceryStoreKey));
	const available = known.filter((store) => !chosenKeys.has(groceryStoreKey(store)));
	if (!query) return { query, matches: available.slice(0, limit), add: null };

	const queryKey = groceryStoreKey(query);
	const matches = available
		.map((store, index) => ({ store, index, tier: matchTier(store, queryKey) }))
		.filter((option) => option.tier >= 0)
		.sort((a, b) => a.tier - b.tier || a.index - b.index)
		.map((option) => option.store)
		.slice(0, limit);
	const exact = known.some((store) => groceryStoreKey(store) === queryKey);
	const add = !exact && !chosenKeys.has(queryKey) && isShop(query) ? query : null;
	return { query, matches, add };
}

/** The field's value once `store` is picked for the segment being typed. */
export function groceryStoreInputWith(value: string, store: string): string {
	const { chosen } = splitStoreInput(value);
	return [...chosen, store.trim()].join(', ');
}
