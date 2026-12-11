package com.familyplanz.app.ui.calendar.model

import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * #349: a phone month cell keeps chips while two fit (72 dp cell, 24 dp disc,
 * 18 dp chips), then draws every item as one 10 dp mark in a 3×3 grid, the
 * ninth slot a "+N" token once even marks overflow. Mirrors the web's
 * `monthCellDensity` table.
 */
class MonthCellDensityTest {
	private fun items(n: Int) = (1..n).map { "r$it" }

	@Test
	fun `measures the phone cell at two chips or nine marks`() {
		assertEquals(2, NARROW_CELL_CHIPS)
		assertEquals(9, NARROW_CELL_ICONS)
	}

	@Test
	fun `chips while they fit, one mark per item after, +N past nine`() {
		// count, icons?, shown, overflow
		val table = listOf(
			listOf(0, 0, 0, 0),
			listOf(1, 0, 1, 0),
			listOf(2, 0, 2, 0),
			listOf(3, 1, 3, 0),
			listOf(6, 1, 6, 0),
			listOf(9, 1, 9, 0),
			listOf(10, 1, 8, 2),
			listOf(12, 1, 8, 4),
			listOf(40, 1, 8, 32),
		)
		table.forEach { row ->
			val count = row[0]
			val icons = row[1]
			val shown = row[2]
			val overflow = row[3]
			val plan = cellDensity(items(count))
			val label = "$count items"
			assertEquals(label, icons == 1, plan.icons)
			assertEquals(label, items(count).take(shown), plan.visible)
			assertEquals(label, overflow, plan.overflow)
		}
	}

	@Test
	fun `degrades to only a +N token when no mark fits`() {
		assertEquals(CellDensity(icons = true, visible = emptyList<String>(), overflow = 2), cellDensity(listOf("a", "b"), chips = 0, icons = 1))
	}

	@Test
	fun `says the count and the split`() {
		val table = listOf(
			Triple(0, 0, ""),
			Triple(1, 0, "Dec 5, 1 event"),
			Triple(3, 0, "Dec 5, 3 events"),
			Triple(0, 1, "Dec 5, 1 task"),
			Triple(0, 2, "Dec 5, 2 tasks"),
			Triple(1, 1, "Dec 5, 2 items: 1 event, 1 task"),
			Triple(4, 2, "Dec 5, 6 items: 4 events, 2 tasks"),
		)
		table.forEach { (events, tasks, said) -> assertEquals(said, cellSummary("Dec 5", events, tasks)) }
	}
}
