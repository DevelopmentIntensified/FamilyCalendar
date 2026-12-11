package com.familyplanz.app.ui.gesture

import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.text.TextLayoutResult
import com.familyplanz.app.data.FamilyRosterDto
import com.familyplanz.app.data.RosterMemberDto
import com.familyplanz.app.data.ApiResult
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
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
		scrollTo("task-menu")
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
	fun the_toolbar_is_one_control_row_and_one_status_row() {
		launchWith(task("t1", "Homework", category = "School"), task("t2", "Laundry"))
		scrollTo("task-control-row")
		rule.onNodeWithTag("people-chip").assertExists()
		rule.onNodeWithTag("select-mode").assertExists()
		rule.onNodeWithTag("filters-toggle").assertExists()
		rule.onNodeWithTag("chips-status").assertExists()
		listOf("chips-people", "chips-category", "chips-due", "filter-summary").forEach { tag ->
			assertTrue("$tag should be gone", rule.onAllNodesWithTag(tag).fetchSemanticsNodes().isEmpty())
		}
	}

	@Test
	fun the_task_count_shows_once_in_the_header() {
		launchWith(task("t1", "Homework"), task("t2", "Laundry"))
		host.waitForText("2 tasks open", substring = true)
		assertTrue(rule.onAllNodesWithText("2 tasks").fetchSemanticsNodes().isEmpty())
	}

	@Test
	fun the_people_menu_narrows_the_list_to_one_member() {
		host.repo.roster = FamilyRosterDto(
			familyId = "fam-1",
			members = listOf(RosterMemberDto("u2", "Maya", "R")),
		)
		launchWith(task("t1", "Homework", assignedTo = "u2", status = "accepted"), task("t2", "Laundry"))
		tap("people-chip")
		host.waitFor { rule.onAllNodesWithTag("people-option-u2").fetchSemanticsNodes().isNotEmpty() }
		rule.onNodeWithTag("people-option-any").assertExists()
		rule.onNodeWithTag("people-option-mine").assertExists()
		rule.onNodeWithTag("people-option-created").assertExists()
		rule.onNodeWithTag("people-option-u2").performClick()
		host.waitFor { rule.onAllNodesWithText("Laundry").fetchSemanticsNodes().isEmpty() }
		rule.onNodeWithTag("people-chip").assert(hasText("Maya", substring = true))
	}

	@Test
	fun the_filters_sheet_applies_category_and_due_then_summary_chips_remove_them() {
		launchWith(
			task("t1", "Homework", category = "School", dueDate = today.toString()),
			task("t2", "Laundry", category = "Home"),
		)
		tap("filters-toggle")
		host.waitFor { rule.onAllNodesWithTag("filters-sheet").fetchSemanticsNodes().isNotEmpty() }
		assertTrue(rule.onAllNodesWithTag("due-overdue").fetchSemanticsNodes().isEmpty())
		assertTrue(rule.onAllNodesWithTag("due-today").fetchSemanticsNodes().isEmpty())
		rule.onNodeWithTag("category-filter-school").performScrollTo().performClick()
		rule.onNodeWithTag("filters-apply").performScrollTo().performClick()
		host.waitFor { rule.onAllNodesWithTag("filters-sheet").fetchSemanticsNodes().isEmpty() }
		host.waitFor { rule.onAllNodesWithText("Laundry").fetchSemanticsNodes().isEmpty() }
		scrollTo("filter-summary")
		rule.onNodeWithTag("summary-category").assert(hasText("School", substring = true))
		rule.onNodeWithTag("filters-toggle").assert(hasText("Filters \u00b7 1", substring = true))

		rule.onNodeWithTag("summary-category").performClick()
		scrollToText("Laundry")
		assertTrue(rule.onAllNodesWithTag("filter-summary").fetchSemanticsNodes().isEmpty())

		tap("filters-toggle")
		host.waitFor { rule.onAllNodesWithTag("filters-sheet").fetchSemanticsNodes().isNotEmpty() }
		rule.onNodeWithTag("due-none").performScrollTo().performClick()
		rule.onNodeWithTag("filters-apply").performScrollTo().performClick()
		host.waitFor { rule.onAllNodesWithText("Homework").fetchSemanticsNodes().isEmpty() }
		tap("summary-reset")
		scrollToText("Homework")
	}

	/** Native graphics: the legacy Robolectric canvas does not measure text, so overflow would be noise. */
	@Test
	@GraphicsMode(GraphicsMode.Mode.NATIVE)
	@Config(qualifiers = "w380dp-h1600dp-xhdpi")
	fun a_top_three_title_gets_the_width_instead_of_a_few_words() {
		val long = "Take out the recycling \u2014 the big one by the garage"
		launchWith(task("t1", long, dueDate = today.toString(), priority = "high"))
		scrollTo("top-three")
		val layouts = mutableListOf<TextLayoutResult>()
		rule.onNodeWithTag("top-title-t1").performSemanticsAction(SemanticsActions.GetTextLayoutResult) { it(layouts) }
		val layout = layouts.single()
		assertEquals(long, layout.layoutInput.text.text)
		assertTrue("title should not be cut: ${layout.lineCount} lines", !layout.hasVisualOverflow)
		assertTrue(layout.lineCount <= 2)
		rule.onNodeWithTag("top-meta-t1").assertExists()
	}
}
