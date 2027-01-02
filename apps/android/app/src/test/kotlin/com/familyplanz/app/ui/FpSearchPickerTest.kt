package com.familyplanz.app.ui

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The search picker's filtering and "Create" rule (the composable is layout over these). */
class FpSearchPickerTest {
	private val items = listOf(
		PickerItem("a", "Research Paper: Outline"),
		PickerItem("b", "Launch survey"),
		PickerItem("c", "Read: Erickson: Chapter 24"),
	)

	@Test
	fun `filters case-insensitively and keeps everything for a blank query`() {
		assertEquals(listOf("b"), filterPickerItems(items, "SURV").map { it.id })
		assertEquals(3, filterPickerItems(items, "  ").size)
	}

	@Test
	fun `caps the suggestions`() {
		val many = (1..20).map { PickerItem("$it", "Task $it") }
		assertEquals(8, filterPickerItems(many, "").size)
		assertEquals(3, filterPickerItems(many, "", limit = 3).size)
	}

	@Test
	fun `Create is offered only for text no item matches exactly`() {
		assertTrue(canCreatePickerItem(items, "Buy balloons"))
		assertFalse(canCreatePickerItem(items, "launch survey"))
		assertFalse(canCreatePickerItem(items, "   "))
	}
}
