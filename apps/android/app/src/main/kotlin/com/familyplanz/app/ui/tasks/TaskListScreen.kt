package com.familyplanz.app.ui.tasks

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.familyplanz.app.data.TaskCategoryDto
import com.familyplanz.app.domain.Task
import com.familyplanz.app.domain.tasks.TaskClock
import com.familyplanz.app.domain.tasks.emptyState
import com.familyplanz.app.domain.tasks.TaskDueColumn
import com.familyplanz.app.domain.tasks.TimeFilter
import com.familyplanz.app.domain.tasks.taskDayOffset
import com.familyplanz.app.domain.tasks.taskDueColumns
import com.familyplanz.app.domain.tasks.taskDueLabel
import com.familyplanz.app.domain.tasks.taskInactiveRows
import com.familyplanz.app.domain.tasks.taskTopThree
import com.familyplanz.app.ui.FpHeader
import com.familyplanz.app.ui.FpPrimaryButton
import com.familyplanz.app.ui.theme.FpTheme
import java.time.Instant
import java.util.concurrent.TimeUnit

/**
 * The Tasks tab (spec 2.4): header card, add card, toolbar with the query,
 * the two bands, the completed footer, the assignments card and the category
 * manager. Every AC-TK rule is visible here or in the row/card composables.
 */
@Composable
@Suppress("LongParameterList")
fun TaskListScreen(
	state: TasksUiState,
	actions: TaskActions,
	categories: List<String> = emptyList(),
	categoryRows: List<TaskCategoryDto> = emptyList(),
	members: List<com.familyplanz.app.domain.tasks.QuickAddMember> = emptyList(),
	memberNames: Map<String, String> = emptyMap(),
	focusPending: FocusPending? = null,
	now: Instant = Instant.now(),
	onRenameCategory: (TaskCategoryDto, String) -> Unit = { _, _ -> },
	onDeleteCategory: (TaskCategoryDto) -> Unit = {},
	onSaveEdit: (Task, TaskEditForm) -> Unit = { _, _ -> },
	menu: @Composable () -> Unit = {},
) {
	Column(modifier = Modifier.fillMaxSize()) {
		FpHeader("Family Planz") {
			TextButton(onClick = { actions.onStopFocus(null) }, enabled = focusPending == null) { Text("Stop focus") }
			IconButton(onClick = actions.onOpenSettings) {
				Icon(Icons.Filled.Settings, contentDescription = "Sign out", tint = MaterialTheme.colorScheme.onSurfaceVariant)
			}
			menu()
		}
		Box(modifier = Modifier.fillMaxSize()) {
			when (state) {
				TasksUiState.Loading -> LinearProgressIndicator(
					modifier = Modifier.fillMaxWidth().padding(16.dp),
				)

				is TasksUiState.Ready -> TasksContent(
					state = state,
					actions = actions,
					categories = categories,
					categoryRows = categoryRows,
					members = members,
					memberNames = memberNames,
					focusPending = focusPending,
					now = now,
					onRenameCategory = onRenameCategory,
					onDeleteCategory = onDeleteCategory,
					onSaveEdit = onSaveEdit,
				)

				is TasksUiState.Failed -> Column(
					modifier = Modifier.fillMaxSize().padding(24.dp),
					verticalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterVertically),
					horizontalAlignment = Alignment.CenterHorizontally,
				) {
					Text(state.reason, style = MaterialTheme.typography.bodyMedium, color = FpTheme.colors.textBody)
					FpPrimaryButton(onClick = actions.onRefresh) { Text("Retry") }
				}
			}
		}
	}
}

@Composable
@Suppress("LongParameterList", "LongMethod", "CyclomaticComplexMethod")
private fun TasksContent(
	state: TasksUiState.Ready,
	actions: TaskActions,
	categories: List<String>,
	categoryRows: List<TaskCategoryDto>,
	members: List<com.familyplanz.app.domain.tasks.QuickAddMember>,
	memberNames: Map<String, String>,
	focusPending: FocusPending?,
	now: Instant,
	onRenameCategory: (TaskCategoryDto, String) -> Unit,
	onDeleteCategory: (TaskCategoryDto) -> Unit,
	onSaveEdit: (Task, TaskEditForm) -> Unit,
) {
	val clock = TaskClock(now, java.time.ZoneId.systemDefault())
	val match = state.match(clock)
	val columns = taskDueColumns(match.rows, clock)
	val parked = taskInactiveRows(match.rows)
	val topThree = if (state.query.time == TimeFilter.DONE) emptyList() else taskTopThree(match.rows, clock)
	val open = state.tasks.count { !it.completed }
	val completed = state.tasks.count { it.completed }
	val ticking = anyFocusing(state.tasks)
	val liveNow = rememberFocusNow(ticking, state.tasks)
	var inactiveOpen by rememberSaveable { mutableStateOf(false) }
	// Filter chips name only categories some task wears; the bulk picker offers every one.
	val usedCategories = state.tasks.mapNotNull { it.category }.distinctBy { it.trim().lowercase() }.sortedBy { it.lowercase() }
	val allCategories = (categories + usedCategories).distinctBy { it.trim().lowercase() }.sortedBy { it.lowercase() }

	@Composable
	fun TaskLine(task: Task) {
		val selection = if (state.selecting) RowSelection(task.id in state.selected) else null
		if (task.completed && selection == null) {
			TaskCompletedRow(task, actions, liveNow, busy = task.id in state.busy)
		} else {
			TaskRow(
				meId = state.meId,
				task = task,
				actions = actions,
				now = liveNow,
				focusPending = focusPending,
				busy = task.id in state.busy,
				selection = selection,
			)
		}
	}

	Box(modifier = Modifier.fillMaxSize()) {
		LazyColumn(
			modifier = Modifier.fillMaxSize().testTag("tasks-list"),
			contentPadding = PaddingValues(top = 4.dp, bottom = if (state.selecting) 200.dp else 4.dp),
		) {
			item(key = "header") { TasksHeaderCard(open, completed, state.warnings) }
			item(key = "add-task") {
				actions.onCreate?.let { onCreate ->
					AddTaskCard(
						error = state.createError,
						categories = categories,
						members = members,
						memberNames = memberNames,
						meId = state.meId,
						onCreate = onCreate,
						onDismissError = actions.onDismissCreateError,
					)
				}
			}
			item(key = "focusing-now") {
				state.tasks.firstOrNull { com.familyplanz.app.domain.isFocusing(it) }?.let { FocusingNowNote(it.title) }
			}
			item(key = "toolbar") {
				TaskFilters(match, state.query, members, state.meId, usedCategories, actions)
			}
			item(key = "list-bar") { ListBar(match.matched, state.selecting, actions) }
			if (match.rows.isEmpty()) {
				item(key = "empty-list") { TaskEmptyList(match.total, state.query, actions.onResetFilters) }
			}
			if (topThree.isNotEmpty()) {
				item(key = "top-three") { TopThreeCard(topThree, clock, actions) }
			}
			if (match.rows.isNotEmpty()) {
				columns.forEach { column ->
					item(key = "column-${column.key.name}") { ColumnHeading(column) }
					items(column.items, key = { "${column.key.name}-${it.id}" }) { task -> TaskLine(task) }
				}
			}
			if (parked.isNotEmpty()) {
				item(key = "inactive-heading") {
					InactiveHeading(parked.size, inactiveOpen) { inactiveOpen = !inactiveOpen }
				}
				if (inactiveOpen || state.selecting) {
					items(parked, key = { "inactive-${it.id}" }) { task -> TaskLine(task) }
				}
			}
			item {
				actions.onClearCompleted?.let { onClear ->
					CompletedFooter(weeklyCompleted(state.tasks, clock), onClear)
				}
			}
			item {
				AssignmentsCard(
					toAccept = state.pendingAssignments,
					asked = state.requestedByMe,
					onRespond = actions.onRespond,
				)
			}
			item {
				TaskCategoryManager(categoryRows, onRenameCategory, onDeleteCategory)
			}
		}
		val select = actions.select
		if (state.selecting && select != null) {
			TaskBulkBar(
				count = state.selected.size,
				shownIds = match.rows.map { it.id },
				members = members,
				meId = state.meId,
				categories = allCategories,
				select = select,
				modifier = Modifier.align(Alignment.BottomCenter),
			)
		}
	}
	state.editing?.let { task ->
		EditTaskDialog(
			task = task,
			categories = categories,
			onDismiss = actions.onDismissEdit,
			onSave = { form -> onSaveEdit(task, form) },
		)
	}
}

/** A's list bar: how many rows show, and "Select" (#346). */
@Composable
private fun ListBar(count: Int, selecting: Boolean, actions: TaskActions) {
	Row(
		modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
		verticalAlignment = Alignment.CenterVertically,
	) {
		Text(
			if (count == 1) "1 task" else "$count tasks",
			style = MaterialTheme.typography.labelMedium,
			color = FpTheme.colors.textMuted,
			modifier = Modifier.weight(1f),
		)
		actions.select?.let { select ->
			TextButton(
				onClick = { if (selecting) select.onExit() else select.onEnter(null) },
				modifier = Modifier.testTag("select-mode"),
			) { Text(if (selecting) "Done selecting" else "Select") }
		}
	}
}

/** Prototype A's "Top 3": what matters most right now, each with a one-tap done. */
@Composable
private fun TopThreeCard(tasks: List<Task>, clock: TaskClock, actions: TaskActions) {
	com.familyplanz.app.ui.FpCard(
		modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp).testTag("top-three"),
		padding = PaddingValues(horizontal = 12.dp, vertical = 10.dp),
	) {
		Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
			Text(
				"Top 3",
				style = MaterialTheme.typography.titleSmall,
				fontWeight = FontWeight.SemiBold,
				color = FpTheme.colors.textStrong,
			)
			Text("What matters most right now", style = MaterialTheme.typography.bodySmall, color = FpTheme.colors.textMuted)
			tasks.forEachIndexed { index, task ->
				Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
					Text("${index + 1}", style = MaterialTheme.typography.labelLarge, color = FpTheme.colors.textMuted)
					Text(
						task.title,
						style = MaterialTheme.typography.bodyMedium,
						color = FpTheme.colors.textStrong,
						maxLines = 1,
						modifier = Modifier.weight(1f),
					)
					taskDueLabel(task.dueDate, clock)?.let { label ->
						val late = (taskDayOffset(task.dueDate, clock) ?: 0) < 0
						com.familyplanz.app.ui.FpChip(label, if (late) FpTheme.colors.late else FpTheme.colors.due)
					}
					IconButton(onClick = { actions.onToggleComplete(task) }, modifier = Modifier.testTag("top-done-${task.id}")) {
						Icon(Icons.Filled.Check, contentDescription = "Mark \"${task.title}\" done", tint = FpTheme.colors.textMuted)
					}
				}
			}
		}
	}
}

/** "Today · Due now or already late · 2 open" (prototype A's column header). */
@Composable
private fun ColumnHeading(column: TaskDueColumn) {
	Column(
		modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 4.dp)
			.testTag("column-${column.key.name.lowercase()}"),
	) {
		Row(verticalAlignment = Alignment.CenterVertically) {
			Text(
				column.title,
				style = MaterialTheme.typography.titleSmall,
				fontWeight = FontWeight.SemiBold,
				color = FpTheme.colors.textStrong,
				modifier = Modifier.weight(1f),
			)
			Text("${column.open} open", style = MaterialTheme.typography.labelSmall, color = FpTheme.colors.textMuted)
		}
		Text(
			if (column.items.isEmpty()) "${column.hint} \u2014 nothing here" else column.hint,
			style = MaterialTheme.typography.bodySmall,
			color = FpTheme.colors.textMuted,
		)
	}
}

/** #345: parked tasks, collapsed by default under the columns. */
@Composable
private fun InactiveHeading(count: Int, open: Boolean, onToggle: () -> Unit) {
	TextButton(
		onClick = onToggle,
		modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp).testTag("inactive-toggle"),
	) {
		Text(
			"${if (open) "\u25be" else "\u25b8"} Inactive ($count) \u00b7 not done, parked below your active tasks",
			style = MaterialTheme.typography.labelMedium,
			color = FpTheme.colors.textMuted,
			modifier = Modifier.fillMaxWidth(),
		)
	}
}

/** AC-TK-25: first run vs. filters that hid everything. */
@Composable
private fun TaskEmptyList(total: Int, query: com.familyplanz.app.domain.tasks.TaskQuery, onReset: () -> Unit) {
	val empty = emptyState(
		com.familyplanz.app.domain.tasks.TaskMatch(emptyList(), total, emptyMap()),
		query,
	)
	Column(
		modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 24.dp).testTag("tasks-empty"),
		horizontalAlignment = Alignment.CenterHorizontally,
	) {
		Text(empty.title, style = MaterialTheme.typography.titleSmall, color = FpTheme.colors.textStrong)
		Text(empty.hint, style = MaterialTheme.typography.bodySmall, color = FpTheme.colors.textMuted)
		if (query.filtered) TextButton(onClick = onReset, modifier = Modifier.testTag("empty-reset")) { Text("Reset filters") }
	}
}

/** "· n completed this week" + Clear completed (AC-TK-23). */
@Composable
private fun CompletedFooter(completedThisWeek: Int, onClearCompleted: () -> Unit) {
	Column(
		modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp).testTag("completed-footer"),
	) {
		Text(
			"$completedThisWeek completed this week",
			style = MaterialTheme.typography.bodySmall,
			color = FpTheme.colors.textMuted,
		)
		var confirming by remember { mutableStateOf(false) }
		TextButton(onClick = { confirming = true }, modifier = Modifier.testTag("clear-completed")) {
			Text("Clear completed")
		}
		if (confirming) {
			ClearCompletedDialog(
				onYes = {
					confirming = false
					onClearCompleted()
				},
				onNo = { confirming = false },
			)
		}
	}
}

/** The web's "Delete all completed?" prompt. */
@Composable
private fun ClearCompletedDialog(onYes: () -> Unit, onNo: () -> Unit) {
	androidx.compose.material3.AlertDialog(
		onDismissRequest = onNo,
		title = { Text("Delete all completed?") },
		confirmButton = { TextButton(onClick = onYes, modifier = Modifier.testTag("confirm-clear-yes")) { Text("Yes, delete") } },
		dismissButton = { TextButton(onClick = onNo) { Text("No") } },
	)
}

/** Completed rows whose `completedAt` falls in the last seven days. */
internal fun weeklyCompleted(tasks: List<Task>, clock: TaskClock): Int {
	val nowMillis = clock.now.toEpochMilli()
	val window = TimeUnit.DAYS.toMillis(7)
	return tasks.count { task ->
		val stamp = com.familyplanz.app.domain.tasks.dueInstant(task.completedAt, clock.zone)?.toEpochMilli() ?: return@count false
		task.completed && stamp >= nowMillis - window
	}
}
