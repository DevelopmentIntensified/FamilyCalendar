package com.familyplanz.app.ui.tasks

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.Checkbox
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.familyplanz.app.data.ApiError
import com.familyplanz.app.data.ApiResult
import com.familyplanz.app.data.TaskListDto
import com.familyplanz.app.data.TaskListSource
import com.familyplanz.app.ui.theme.Accent
import com.familyplanz.app.ui.theme.FpTheme
import com.familyplanz.app.ui.theme.Primary
import kotlinx.coroutines.launch

/** The signed-in session's task-list source; null outside a signed-in shell, where the card draws nothing. */
val LocalTaskLists = staticCompositionLocalOf<TaskListSource?> { null }

/** "Mar 10" from a server ISO instant; blank when there is no date. */
internal fun taskListDueText(iso: String?): String {
	val day = iso?.take(DATE_LENGTH)?.let { runCatching { java.time.LocalDate.parse(it) }.getOrNull() } ?: return "No date"
	return day.month.getDisplayName(java.time.format.TextStyle.SHORT, java.util.Locale.getDefault()) + " " + day.dayOfMonth
}

/** Ids of the Tasks in lists shown as one row: they are folded out of the main task list. */
internal fun collapsedListTaskIds(lists: List<TaskListDto>): Set<String> =
	lists.filter { it.displayMode != "expanded" }.flatMap { it.taskIds }.toSet()

private const val DATE_LENGTH = 10

/**
 * Task lists (029) above the task list: one row per list with a check for the
 * whole list, its progress and date, and Archive behind a second tap. A list
 * check or archive re-reads the tasks through [onChanged]. Hidden when the
 * server has no lists feature or the viewer has none.
 */
@Composable
@Suppress("LongMethod", "CyclomaticComplexMethod")
fun TaskListsCard(onChanged: () -> Unit) {
	val source = LocalTaskLists.current ?: return
	val scope = rememberCoroutineScope()
	var lists by remember { mutableStateOf<List<TaskListDto>>(emptyList()) }
	var busyId by remember { mutableStateOf<String?>(null) }
	var confirmId by remember { mutableStateOf<String?>(null) }
	var error by remember { mutableStateOf<String?>(null) }

	var supported by remember { mutableStateOf(true) }
	var adding by remember { mutableStateOf(false) }
	var newTitle by remember { mutableStateOf("") }

	LaunchedEffect(source) {
		when (val result = source.taskLists()) {
			is ApiResult.Ok -> lists = result.value
			is ApiResult.Err -> supported = result.error != ApiError.Unsupported
		}
	}
	// A server without lists shows nothing; otherwise the card always shows so a first list can be made.
	if (!supported) return

	fun act(id: String, call: suspend () -> ApiResult<*>) {
		busyId = id
		error = null
		scope.launch {
			when (val result = call()) {
				is ApiResult.Ok -> {
					(source.taskLists() as? ApiResult.Ok)?.let { lists = it.value }
					onChanged()
				}
				is ApiResult.Err -> error = result.error.message
			}
			busyId = null
			confirmId = null
		}
	}

	Column(
		modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp).testTag("task-lists"),
		verticalArrangement = Arrangement.spacedBy(2.dp),
	) {
		Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
			Text(
				"LISTS",
				fontSize = 11.sp,
				fontWeight = FontWeight.SemiBold,
				letterSpacing = 0.6.sp,
				color = FpTheme.colors.textMuted,
				modifier = Modifier.weight(1f),
			)
			if (!adding) {
				Text(
					"New list",
					fontSize = 13.sp,
					fontWeight = FontWeight.SemiBold,
					color = Primary.P700,
					modifier = Modifier.clickable(role = Role.Button) { adding = true }.padding(8.dp).testTag("task-list-new"),
				)
			}
		}
		if (adding) {
			BasicTextField(
				value = newTitle,
				onValueChange = { newTitle = it },
				singleLine = true,
				textStyle = TextStyle(fontSize = 14.sp, color = FpTheme.colors.textStrong),
				modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp).testTag("task-list-title"),
			)
			Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
				Text(
					"Add list",
					fontSize = 13.sp,
					fontWeight = FontWeight.SemiBold,
					color = Primary.P700,
					modifier = Modifier.clickable(role = Role.Button, enabled = busyId == null && newTitle.isNotBlank()) {
						act("new") { source.createTaskList(newTitle) }
						newTitle = ""
						adding = false
					}.padding(8.dp).testTag("task-list-create"),
				)
				Text(
					"Cancel",
					fontSize = 13.sp,
					color = FpTheme.colors.textMuted,
					modifier = Modifier.clickable(role = Role.Button) { adding = false }.padding(8.dp),
				)
			}
		}
		if (lists.isEmpty() && !adding) {
			Text("No lists yet. Tap New list.", fontSize = 13.sp, color = FpTheme.colors.textMuted)
		}
		lists.forEach { list ->
			val done = list.total > 0 && list.done == list.total
			Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
				Checkbox(
					checked = done,
					enabled = busyId == null && list.total > 0,
					onCheckedChange = { act(list.id) { source.setTaskListDone(list.id, !done) } },
					modifier = Modifier.testTag("task-list-check-${list.id}"),
				)
				Column(modifier = Modifier.weight(1f)) {
					Text(
						list.title,
						fontSize = 14.sp,
						fontWeight = FontWeight.SemiBold,
						color = FpTheme.colors.textStrong,
						textDecoration = if (done) TextDecoration.LineThrough else null,
						maxLines = 1,
						overflow = TextOverflow.Ellipsis,
					)
					Text(
						"${list.done}/${list.total} · ${taskListDueText(list.dueDate)}",
						fontSize = 12.sp,
						color = FpTheme.colors.textMuted,
					)
				}
				val confirming = confirmId == list.id
				Text(
					if (confirming) "Archive all?" else "Archive",
					fontSize = 12.sp,
					fontWeight = FontWeight.SemiBold,
					color = if (confirming) Accent.Red600 else Primary.P700,
					modifier = Modifier.clickable(role = Role.Button, enabled = busyId == null) {
						if (confirming) act(list.id) { source.archiveTaskList(list.id) } else confirmId = list.id
					}.padding(8.dp).testTag("task-list-archive-${list.id}"),
				)
			}
		}
		error?.let { Text(it, fontSize = 12.sp, color = Accent.Red600) }
	}
}
