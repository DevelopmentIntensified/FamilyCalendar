package com.familyplanz.app.domain.tasks

import com.familyplanz.app.domain.Task
import com.familyplanz.app.domain.TaskPriority
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate
import java.time.ZoneOffset

/** #344/#345/#348: the A+C overview's pure parts, mirroring tasks.overview.rules.ts. */
class TaskOverviewTest {
	// Wednesday 2026-11-04, noon UTC.
	private val clock = TaskClock(LocalDate.of(2026, 11, 4).atTime(12, 0).toInstant(ZoneOffset.UTC), ZoneOffset.UTC)

	@Suppress("LongParameterList")
	private fun task(
		id: String,
		due: String? = null,
		completed: Boolean = false,
		priority: TaskPriority = TaskPriority.NORMAL,
		inactive: Boolean = false,
		category: String? = null,
		assignedTo: String? = null,
		familyId: String? = null,
	) = Task(
		id = id,
		title = id,
		completed = completed,
		priority = priority,
		focusMinutes = null,
		dueDate = due,
		recurringLabel = null,
		assignedName = null,
		familyTask = familyId != null,
		assignmentStatus = null,
		assignedTo = assignedTo,
		familyId = familyId,
		category = category,
		inactive = inactive,
	)

	@Test
	fun `day offset counts whole local days and null without a date`() {
		assertEquals(0L, taskDayOffset("2026-11-04", clock))
		assertEquals(-3L, taskDayOffset("2026-11-01T08:00:00Z", clock))
		assertEquals(1L, taskDayOffset("2026-11-05T23:59:00Z", clock))
		assertNull(taskDayOffset(null, clock))
		assertNull(taskDayOffset("garbage", clock))
	}

	@Test
	fun `due label reads like prototype A`() {
		val cases = mapOf(
			"2026-11-03" to "Yesterday",
			"2026-11-01" to "3 days late",
			"2026-11-04" to "Today",
			"2026-11-05" to "Tomorrow",
			"2026-11-07" to "Sat",
			"2026-11-20" to "Nov 20",
		)
		cases.forEach { (due, label) -> assertEquals(due, label, taskDueLabel(due, clock)) }
		assertNull(taskDueLabel(null, clock))
	}

	@Test
	fun `top three keeps open active urgent rows, late first then priority then date`() {
		val rows = listOf(
			task("later-high", due = "2026-11-30", priority = TaskPriority.HIGH),
			task("tomorrow", due = "2026-11-05"),
			task("late", due = "2026-11-01"),
			task("far", due = "2026-11-20"),
			task("done-late", due = "2026-11-01", completed = true),
			task("parked-late", due = "2026-11-01", inactive = true),
			task("today-low", due = "2026-11-04", priority = TaskPriority.LOW),
		)
		assertEquals(listOf("late", "later-high", "tomorrow"), taskTopThree(rows, clock).map { it.id })
	}

	@Test
	fun `due columns split today upcoming later and leave parked rows out`() {
		val rows = listOf(
			task("late", due = "2026-11-01"),
			task("today", due = "2026-11-04"),
			task("next", due = "2026-11-11"),
			task("past-week", due = "2026-11-12"),
			task("undated"),
			task("parked", due = "2026-11-04", inactive = true),
			task("done-today", due = "2026-11-04", completed = true),
		)
		val columns = taskDueColumns(rows, clock)
		assertEquals(listOf("Today", "Upcoming", "Later"), columns.map { it.title })
		assertEquals(listOf("late", "today", "done-today"), columns[0].items.map { it.id })
		assertEquals(2, columns[0].open)
		assertEquals(listOf("next"), columns[1].items.map { it.id })
		assertEquals(listOf("past-week", "undated"), columns[2].items.map { it.id })
		assertEquals(listOf("parked"), taskInactiveRows(rows).map { it.id })
	}

	@Test
	fun `due filter table`() {
		val late = task("late", due = "2026-11-01")
		val today = task("today", due = "2026-11-04")
		val tomorrow = task("tomorrow", due = "2026-11-05")
		val week = task("week", due = "2026-11-11")
		val later = task("later", due = "2026-11-12")
		val none = task("none")
		val all = listOf(late, today, tomorrow, week, later, none)
		val expected = mapOf(
			TaskDueFilter.ANY to all,
			TaskDueFilter.OVERDUE to listOf(late),
			TaskDueFilter.TODAY to listOf(today),
			TaskDueFilter.TOMORROW to listOf(tomorrow),
			TaskDueFilter.WEEK to listOf(today, tomorrow, week),
			TaskDueFilter.LATER to listOf(later),
			TaskDueFilter.NONE to listOf(none),
		)
		expected.forEach { (filter, rows) ->
			assertEquals(filter.name, rows, all.filter { matchesTaskDue(it, filter, clock) })
		}
	}

	@Test
	fun `category filter matches all, a name case-insensitively, or uncategorized`() {
		val school = task("a", category = "School")
		val none = task("b")
		assertTrue(matchesTaskCategory(school, null))
		assertTrue(matchesTaskCategory(school, " school "))
		assertFalse(matchesTaskCategory(none, "school"))
		assertTrue(matchesTaskCategory(none, ""))
		assertFalse(matchesTaskCategory(school, ""))
	}

	@Test
	fun `member filter keeps rows assigned to that person`() {
		assertTrue(matchesTaskMember(task("a", assignedTo = "u1"), null))
		assertTrue(matchesTaskMember(task("a", assignedTo = "u1"), "u1"))
		assertFalse(matchesTaskMember(task("a", assignedTo = "u2"), "u1"))
	}

	@Test
	fun `query applies category due and member filters and counts them as filtered`() {
		val rows = listOf(
			task("school-today", due = "2026-11-04", category = "School", assignedTo = "u1"),
			task("school-later", due = "2026-11-30", category = "School", assignedTo = "u1"),
			task("home-today", due = "2026-11-04", category = "Home", assignedTo = "u2"),
		)
		val query = TaskQuery(category = "school", due = TaskDueFilter.TODAY, member = "u1")
		assertTrue(query.filtered)
		assertEquals(listOf("school-today"), applyTaskQuery(rows, query, "me", clock).rows.map { it.id })
		assertEquals(3, query.activeFilterCount)
		assertFalse(TaskQuery().filtered)
	}

	@Test
	fun `a parked task is never overdue or today, so the Overdue chip leaves it`() {
		assertEquals(UrgencyBucket.UPNEXT, urgencyBucket(task("p", due = "2026-11-01", inactive = true), clock))
		assertEquals(UrgencyBucket.UPNEXT, urgencyBucket(task("q", due = "2026-11-04", inactive = true), clock))
		assertEquals(UrgencyBucket.DONE, urgencyBucket(task("r", completed = true, inactive = true), clock))
	}

	@Test
	fun `flat sort sinks parked tasks below active ones but above done`() {
		val rows = listOf(
			task("parked-late", due = "2026-11-01", inactive = true),
			task("done", completed = true),
			task("active-later", due = "2026-11-30"),
		)
		val sorted = rows.sortedWith { a, b -> sortFlatTasks(a, b, TaskSortKey.URGENCY, clock) }
		assertEquals(listOf("active-later", "parked-late", "done"), sorted.map { it.id })
	}

	// --- #350 toolbar tidy-up ---------------------------------------------

	@Test
	fun the_panel_due_options_drop_overdue_and_today_the_status_row_has_them() {
		assertEquals(
			listOf(TaskDueFilter.ANY, TaskDueFilter.TOMORROW, TaskDueFilter.WEEK, TaskDueFilter.LATER, TaskDueFilter.NONE),
			PANEL_DUE_FILTERS,
		)
	}

	@Test
	fun the_people_chip_names_the_view_or_the_member() {
		val members = listOf(QuickAddMember("u1", "Jon", "R"), QuickAddMember("u2", "Maya", "R"))
		val cases = listOf(
			TaskQuery() to "Anyone",
			TaskQuery(view = OwnerView.MINE) to "Mine",
			TaskQuery(view = OwnerView.CREATED) to "Created by me",
			TaskQuery(member = "u2") to "Maya",
			TaskQuery(member = "gone") to "Anyone",
		)
		cases.forEach { (query, label) -> assertEquals(label, query.peopleLabel(members)) }
	}

	@Test
	fun the_summary_is_empty_at_defaults_and_ignores_people_status_and_sort() {
		assertEquals(emptyList<TaskFilterChip>(), TaskQuery().filterSummary())
		val notPanel = TaskQuery(
			view = OwnerView.MINE, member = "u2", time = TimeFilter.OVERDUE, sort = TaskSortKey.TITLE, search = "  ",
		)
		assertEquals(emptyList<TaskFilterChip>(), notPanel.filterSummary())
	}

	@Test
	fun the_summary_names_each_panel_filter_once_in_panel_order() {
		val query = TaskQuery(
			search = " milk ", tag = "#gro", category = "Chores", due = TaskDueFilter.WEEK, scope = ScopeChip.FAMILY,
		)
		assertEquals(
			listOf(
				TaskFilterChip(TaskFilterKey.SEARCH, "\u201cmilk\u201d"),
				TaskFilterChip(TaskFilterKey.TAG, "#gro"),
				TaskFilterChip(TaskFilterKey.CATEGORY, "Chores"),
				TaskFilterChip(TaskFilterKey.DUE, "This week"),
				TaskFilterChip(TaskFilterKey.SCOPE, "Family"),
			),
			query.filterSummary(),
		)
		assertEquals("Uncategorized", TaskQuery(category = "").filterSummary().single().label)
		assertEquals("Overdue", TaskQuery(due = TaskDueFilter.OVERDUE).filterSummary().single().label)
	}

	@Test
	fun clearing_a_summary_chip_resets_only_that_axis() {
		val query = TaskQuery(
			search = "milk", tag = "gro", category = "Chores", due = TaskDueFilter.WEEK, scope = ScopeChip.FAMILY,
			member = "u2", time = TimeFilter.TODAY,
		)
		assertEquals("", query.clearing(TaskFilterKey.SEARCH).search)
		assertEquals("", query.clearing(TaskFilterKey.TAG).tag)
		assertNull(query.clearing(TaskFilterKey.CATEGORY).category)
		assertEquals(TaskDueFilter.ANY, query.clearing(TaskFilterKey.DUE).due)
		assertEquals(ScopeChip.EVERY, query.clearing(TaskFilterKey.SCOPE).scope)
		val cleared = TaskFilterKey.entries.fold(query) { acc, key -> acc.clearing(key) }
		assertEquals(emptyList<TaskFilterChip>(), cleared.filterSummary())
		assertEquals("u2", cleared.member)
		assertEquals(TimeFilter.TODAY, cleared.time)
	}
}
