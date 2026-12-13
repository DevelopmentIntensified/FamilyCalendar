package com.familyplanz.app.ui.groceries

import org.junit.Assert.assertEquals
import org.junit.Test

/** Mirrors src/lib/domains/groceries/groceries.stores.rules.test.ts (merge, options, pick). */
class GroceryStorePickerTest {
	private val known = listOf("Costco", "Aldi", "Trader Joe’s", "Walmart", "Whole Foods")

	@Test
	fun merge_puts_history_first_then_page_stores_once_each() {
		assertEquals(listOf("Aldi", "Lidl"), mergeStores(listOf("Aldi", "Lidl"), emptyList()))
		assertEquals(listOf("Costco"), mergeStores(emptyList(), listOf("Costco")))
		assertEquals(listOf("Aldi", "Costco"), mergeStores(listOf("Aldi"), listOf("Costco", "aldi")))
		assertEquals(listOf("Aldi"), mergeStores(listOf("Aldi"), listOf(" ", "Any store")))
	}

	private data class Row(val value: String, val matches: List<String>, val add: String?)

	@Test
	fun options_table() {
		listOf(
			Row("", known, null),
			Row("   ", known, null),
			Row("Al", listOf("Aldi", "Walmart"), "Al"),
			Row("aLD", listOf("Aldi"), "aLD"),
			Row("foods", listOf("Whole Foods"), "foods"),
			Row("w", listOf("Walmart", "Whole Foods"), "w"),
			Row("o", listOf("Costco", "Trader Joe’s", "Whole Foods"), "o"),
			Row("Kroger", emptyList(), "Kroger"),
			Row("aldi", listOf("Aldi"), null),
			Row("  Corner Shop ", emptyList(), "Corner Shop"),
			Row("Costco, Wa", listOf("Walmart"), "Wa"),
			Row("Costco, ", listOf("Aldi", "Trader Joe’s", "Walmart", "Whole Foods"), null),
			Row("Kroger, kroger", emptyList(), null),
			Row("Any store", emptyList(), null),
		).forEach { row ->
			val options = storeOptions(known, row.value)
			assertEquals("matches for '${row.value}'", row.matches, options.matches)
			assertEquals("add for '${row.value}'", row.add, options.add)
		}
	}

	@Test
	fun options_rank_prefix_then_word_start_then_anywhere_and_cap() {
		assertEquals(
			listOf("Farm Shop", "Bakery Fresh", "Taffy Town"),
			storeOptions(listOf("Taffy Town", "Bakery Fresh", "Farm Shop"), "f").matches,
		)
		val many = (0 until 20).map { "Shop $it" }
		assertEquals(STORE_OPTION_LIMIT, storeOptions(many, "").matches.size)
	}

	@Test
	fun picking_replaces_only_the_segment_being_typed() {
		assertEquals("Aldi", storeInputWith("", "Aldi"))
		assertEquals("Aldi", storeInputWith("Al", "Aldi"))
		assertEquals("Costco, Aldi", storeInputWith("Costco, Al", "Aldi"))
		assertEquals("Costco, Aldi", storeInputWith("Costco,", "Aldi"))
		assertEquals("Costco, Walmart", storeInputWith(" Costco ,  Wal", "Walmart"))
		assertEquals("Costco, Aldi", storeInputWith("Costco,, Al", "Aldi"))
	}
}
