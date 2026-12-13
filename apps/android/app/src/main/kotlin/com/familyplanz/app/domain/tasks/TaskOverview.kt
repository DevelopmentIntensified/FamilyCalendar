@file:Suppress("TooManyFunctions")

package com.familyplanz.app.domain.tasks

import com.familyplanz.app.domain.Task
import com.familyplanz.app.domain.TaskPriority
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Locale

/*
 * #344 the approved A+C layout's pure parts, ported from the web's
 * tasks.overview.rules.ts: the day offset, prototype A's due words, the Top 3
 * strip, the Today / Upcoming / Later columns and the parked (#345) group,
 * plus the due / category / member filters of C's top section (#348).
 */

private const val WEEK_DAYS = 7L
private const val TOP_WINDOW_DAYS = 2L
private const val TOP_COUNT = 3
private const val UNDATED_OFFSET = 99L

private val WEEKDAY_FORMAT = DateTimeFormatter.ofPattern("EEE", Locale.US)
private val MONTH_DAY_FORMAT = DateTimeFormatter.ofPattern("MMM d", Locale.US)

/** Whole local days from today to [due] (negative = late); null without a readable date. */
fun taskDayOffset(due: String?, clock: TaskClock): Long? =
	dueLocalDate(due, clock.zone)?.let { ChronoUnit.DAYS.between(clock.today, it) }

/** "Yesterday", "N days late", "Today", "Tomorrow", a weekday within the week, else "Nov 20". */
fun taskDueLabel(due: String?, clock: TaskClock): String? {
	val day = dueLocalDate(due, clock.zone) ?: return null
	val offset = ChronoUnit.DAYS.between(clock.today, day)
	return when {
		offset == -1L -> "Yesterday"
		offset < -1L -> "${-offset} days late"
		offset == 0L -> "Today"
		offset == 1L -> "Tomorrow"
		offset < WEEK_DAYS -> day.format(WEEKDAY_FORMAT)
		else -> day.format(MONTH_DAY_FORMAT)
	}
}

/** Open and not parked: what the Top 3 and the "N open" counts read. */
fun isActiveOpen(task: Task): Boolean = !task.completed && !task.inactive

/** Open but parked (#345): the list's own group below the columns. */
fun isParked(task: Task): Boolean = task.inactive && !task.completed

private fun rank(priority: TaskPriority): Int = when (priority) {
	TaskPriority.HIGH -> 0
	TaskPriority.NORMAL -> 1
	TaskPriority.LOW -> 2
}

/** "What matters most right now": open, active, due within two days or high; late first, then priority, then date. */
fun taskTopThree(tasks: List<Task>, clock: TaskClock): List<Task> {
	fun offset(task: Task) = taskDayOffset(task.dueDate, clock) ?: UNDATED_OFFSET
	return tasks
		.filter { isActiveOpen(it) && (offset(it) <= TOP_WINDOW_DAYS || it.priority == TaskPriority.HIGH) }
		.sortedWith(
			compareBy<Task> { offset(it) >= 0 }
				.thenBy { rank(it.priority) }
				.thenBy { offset(it) },
		)
		.take(TOP_COUNT)
}

enum class TaskDueColumnKey(val title: String, val hint: String) {
	TODAY("Today", "Due now or already late"),
	UPCOMING("Upcoming", "The next 7 days"),
	LATER("Later", "Further out, or no date"),
}

/** One of prototype A's columns: its rows in input order and how many are open. */
data class TaskDueColumn(val key: TaskDueColumnKey, val items: List<Task>) {
	val title: String get() = key.title
	val hint: String get() = key.hint
	val open: Int get() = items.count(::isActiveOpen)
}

private fun columnOf(offset: Long?): TaskDueColumnKey = when {
	offset == null || offset > WEEK_DAYS -> TaskDueColumnKey.LATER
	offset <= 0 -> TaskDueColumnKey.TODAY
	else -> TaskDueColumnKey.UPCOMING
}

/** Today / Upcoming / Later; parked rows sit out (they get their own group). */
fun taskDueColumns(tasks: List<Task>, clock: TaskClock): List<TaskDueColumn> {
	val placed = tasks.filterNot(::isParked).groupBy { columnOf(taskDayOffset(it.dueDate, clock)) }
	return TaskDueColumnKey.entries.map { TaskDueColumn(it, placed[it].orEmpty()) }
}

fun taskInactiveRows(tasks: List<Task>): List<Task> = tasks.filter(::isParked)

/** #348 the due filter chips, in bar order. */
enum class TaskDueFilter(val label: String) {
	ANY("Any date"),
	OVERDUE("Overdue"),
	TODAY("Today"),
	TOMORROW("Tomorrow"),
	WEEK("This week"),
	LATER("Later"),
	NONE("No date"),
}

fun matchesTaskDue(task: Task, filter: TaskDueFilter, clock: TaskClock): Boolean {
	val offset = taskDayOffset(task.dueDate, clock)
	return when (filter) {
		TaskDueFilter.ANY -> true
		TaskDueFilter.NONE -> offset == null
		TaskDueFilter.OVERDUE -> offset != null && offset < 0
		TaskDueFilter.TODAY -> offset == 0L
		TaskDueFilter.TOMORROW -> offset == 1L
		TaskDueFilter.WEEK -> offset != null && offset in 0..WEEK_DAYS
		TaskDueFilter.LATER -> offset != null && offset > WEEK_DAYS
	}
}

/** #348: null = all, "" = uncategorized, else a name compared case- and space-insensitively. */
fun matchesTaskCategory(task: Task, filter: String?): Boolean {
	if (filter == null) return true
	return (task.category ?: "").trim().equals(filter.trim(), ignoreCase = true)
}

/** C's people chips: null narrows nothing, a user id keeps what is assigned to them. */
fun matchesTaskMember(task: Task, member: String?): Boolean = member == null || task.assignedTo == member

/*
 * #350 toolbar tidy-up, mirroring the web's taskPeopleLabel / taskFilterSummary:
 * one control row (people chip, Select, "Filters · N"), one status row, the
 * rest in the Filters sheet with one line of removable summary chips.
 */

/** The Filters sheet's due options: Overdue and Today live on the status row already. */
val PANEL_DUE_FILTERS: List<TaskDueFilter> =
	TaskDueFilter.entries.filterNot { it == TaskDueFilter.OVERDUE || it == TaskDueFilter.TODAY }

/** The control row's people chip: the owner view, or the picked member's first name. */
fun TaskQuery.peopleLabel(members: List<QuickAddMember>): String {
	member?.let { id -> return members.firstOrNull { it.userId == id }?.firstName?.takeIf { it.isNotBlank() } ?: "Anyone" }
	return when (view) {
		OwnerView.MINE -> "Mine"
		OwnerView.CREATED -> "Created by me"
		OwnerView.OPEN, OwnerView.DONE -> "Anyone"
	}
}

/** Which Filters-sheet axis a summary chip clears. */
enum class TaskFilterKey { SEARCH, TAG, CATEGORY, DUE, SCOPE }

data class TaskFilterChip(val key: TaskFilterKey, val label: String)

/**
 * The removable chips under the status row: each Filters-sheet axis off its
 * default, in sheet order. People and status show on their own controls and
 * sort is an order, not a filter. Its size is the Filters badge.
 */
fun TaskQuery.filterSummary(): List<TaskFilterChip> = buildList {
	search.trim().takeIf { it.isNotEmpty() }?.let { add(TaskFilterChip(TaskFilterKey.SEARCH, "“$it”")) }
	tag.trim().removePrefix("#").takeIf { it.isNotEmpty() }?.let { add(TaskFilterChip(TaskFilterKey.TAG, "#$it")) }
	category?.let { add(TaskFilterChip(TaskFilterKey.CATEGORY, it.ifEmpty { "Uncategorized" })) }
	if (due != TaskDueFilter.ANY) add(TaskFilterChip(TaskFilterKey.DUE, due.label))
	if (scope != ScopeChip.EVERY) add(TaskFilterChip(TaskFilterKey.SCOPE, scope.label))
}

/** A summary chip's ×: that one axis back to its default. */
fun TaskQuery.clearing(key: TaskFilterKey): TaskQuery = when (key) {
	TaskFilterKey.SEARCH -> copy(search = "")
	TaskFilterKey.TAG -> copy(tag = "")
	TaskFilterKey.CATEGORY -> copy(category = null)
	TaskFilterKey.DUE -> copy(due = TaskDueFilter.ANY)
	TaskFilterKey.SCOPE -> copy(scope = ScopeChip.EVERY)
}
