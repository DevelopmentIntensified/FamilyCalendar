package com.familyplanz.app.ui.groceries

/*
 * The store picker's pure logic, ported from
 * src/lib/domains/groceries/groceries.stores.rules.ts: the family's previously
 * used stores (server-ranked via `GET /api/groceries?stores=1`) merged with the
 * open list's, the type-ahead options for the comma segment being typed, and
 * "Add '<typed>'" for a new shop (prod reports 2026-11-17 / 2026-12-06).
 */

/** How many options the picker lists at once. */
const val STORE_OPTION_LIMIT = 8

/** What the store field offers for what is typed: matches best first, and a new name to add. */
data class StoreOptions(val query: String, val matches: List<String>, val add: String?)

private const val TIER_PREFIX = 0
private const val TIER_WORD = 1
private const val TIER_ANYWHERE = 2
private const val TIER_NONE = -1

private fun isShop(store: String): Boolean = store.trim().let { it.isNotEmpty() && it != NO_STORE_LABEL }

/** History first, then any store the page knows that the history does not; one per shop key. */
fun mergeStores(history: List<String>, page: List<String>): List<String> {
	val seen = mutableSetOf<String>()
	return (history + page).filter { isShop(it) && seen.add(storeKey(it)) }.map { it.trim() }
}

private fun splitInput(value: String): Pair<List<String>, String> {
	val parts = value.split(',')
	return parts.dropLast(1).map { it.trim() }.filter { it.isNotEmpty() } to parts.last().trim()
}

private fun tier(store: String, queryKey: String): Int {
	val key = storeKey(store)
	return when {
		key.startsWith(queryKey) -> TIER_PREFIX
		key.split(Regex("\\s+")).any { it.startsWith(queryKey) } -> TIER_WORD
		key.contains(queryKey) -> TIER_ANYWHERE
		else -> TIER_NONE
	}
}

/** Known stores matching the segment being typed (prefix, word-start, anywhere), minus chosen ones, plus Add. */
fun storeOptions(known: List<String>, value: String, limit: Int = STORE_OPTION_LIMIT): StoreOptions {
	val (chosen, query) = splitInput(value)
	val chosenKeys = chosen.map(::storeKey).toSet()
	val available = known.filter { storeKey(it) !in chosenKeys }
	if (query.isEmpty()) return StoreOptions(query, available.take(limit), null)
	val queryKey = storeKey(query)
	val matches = available
		.map { it to tier(it, queryKey) }
		.filter { it.second != TIER_NONE }
		.sortedBy { it.second }
		.map { it.first }
		.take(limit)
	val exact = known.any { storeKey(it) == queryKey }
	val add = query.takeIf { !exact && queryKey !in chosenKeys && isShop(it) }
	return StoreOptions(query, matches, add)
}

/** The field's value once [store] is picked for the segment being typed. */
fun storeInputWith(value: String, store: String): String = (splitInput(value).first + store.trim()).joinToString(", ")
