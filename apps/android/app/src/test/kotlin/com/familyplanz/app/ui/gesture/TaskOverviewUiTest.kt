package com.familyplanz.app.ui.gesture

import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import com.familyplanz.app.data.ApiResult
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import java.time.LocalDate

/** #344 A+C list, #345 inactive, #346 multi-select, #348 filters on the phone. */
@RunWith(RobolectricTestRunner::class)
class TaskOverviewUiTest {
	@get:Rule
	val rule = createComposeRule()

	private val host = HostHarness(rule)
	private val today = LocalDate.now()

	private fun scrollTo(tag: String) {
		rule.onNodeWithTag("tasks-list").performScrollToNode(hasTestTag(tag))
	}

	/** Bring a tagged control into the viewport, then tap it (the toolbar is taller than a phone). */
	private fun tap(tag: String) {
		rule.onNodeWithTag("tasks-list").performScrollToNode(hasTestTag(tag))
		rule.onNodeWithTag(tag).performClick()
	}

	private fun scrollToText(text: String) {
		rule.onNodeWithTag("tasks-list").performScrollToNode(hasText(text))
	}

	private fun hasList() = rule.onAllNodes(hasTestTag("tasks-list")).fetchSemanticsNodes().isNotEmpty() &&
		rule.onAllNodes(hasTestTag("tasks-header")).fetchSemanticsNodes().isNotEmpty()

	private fun launchWith(vararg tasks: com.familyplanz.app.data.TaskDto) {
		host.repo.tasks = ApiResult.Ok(tasks.toList())
		host.launch()
		host.waitFor { rule.onAllNodesWithText("Today").fetchSemanticsNodes().isNotEmpty() || hasList() }
	}

	@Test
	fun rows_sit_in_today_upcoming_later_with_a_top_three() {
		launchWith(
			task("t1", "Pay rent", dueDate = today.minusDays(2).toString()),
			task("t2", "Book dentist", dueDate = today.plusDays(3).toString()),
			task("t3", "Paint shed"),
		)
		scrollTo("top-three")
		rule.onNodeWithText("Top 3").assertExists()
		scrollToText("2 days late")
		scrollTo("column-upcoming")
		scrollToText("Book dentist")
		scrollTo("column-later")
		scrollToText("Paint shed")
	}

	@Test
	fun set_inactive_from_the_row_menu_parks_the_task_below() {
		launchWith(task("t1", "Clean garage", dueDate = today.minusDays(9).toString()))
		scrollToText("Clean garage")
		rule.onNodeWithTag("task-menu").performClick()
		rule.onNodeWithText("Set inactive").performClick()

		host.waitFor { host.repo.updates == listOf("t1" to """{"inactive":true}""") }
		host.waitForText("set inactive", substring = true)
		scrollTo("inactive-toggle")
		rule.onNodeWithText("Inactive (1)", substring = true).assertExists()
	}

	@Test
	fun select_mode_bulk_sets_priority_on_every_pick() {
		launchWith(task("t1", "Walk the dog"), task("t2", "Feed the cat"))
		scrollTo("select-mode")
		rule.onNodeWithTag("select-mode").performClick()
		host.waitFor { rule.onAllNodesWithText("0 selected").fetchSemanticsNodes().isNotEmpty() }
		rule.onNodeWithTag("bulk-select-all").performClick()
		host.waitForText("2 selected")
		rule.onNodeWithTag("bulk-priority").performClick()
		rule.onNodeWithTag("bulk-priority-high").performClick()

		host.waitFor { host.repo.updates.size == 2 }
		assertTrue(host.repo.updates.all { it.second == """{"priority":"high"}""" })
		assertEquals(setOf("t1", "t2"), host.repo.updates.map { it.first }.toSet())
		host.waitForText("Priority set to High", substring = true)
	}

	@Test
	fun category_and_due_chips_narrow_the_list() {
		launchWith(
			task("t1", "Homework", category = "School", dueDate = today.toString()),
			task("t2", "Laundry", category = "Home"),
		)
		tap("category-filter-school")
		host.waitFor { rule.onAllNodesWithText("Laundry").fetchSemanticsNodes().isEmpty() }
		tap("reset-filters")
		host.waitFor { rule.onAllNodesWithText("Uncategorized", substring = true).fetchSemanticsNodes().size == 1 }
		scrollToText("Laundry")
		tap("due-none")
		host.waitFor { rule.onAllNodesWithText("Homework").fetchSemanticsNodes().isEmpty() }
	}
}
