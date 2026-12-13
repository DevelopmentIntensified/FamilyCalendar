package com.familyplanz.app.ui.tasks

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.familyplanz.app.domain.Task
import com.familyplanz.app.domain.TaskPriority
import com.familyplanz.app.domain.tasks.TaskClock
import com.familyplanz.app.domain.tasks.taskDayOffset
import com.familyplanz.app.domain.tasks.taskDueLabel
import com.familyplanz.app.ui.theme.FpTheme

/** Prototype A's "Top 3": what matters most right now, each with a one-tap done. */
@Composable
internal fun TopThreeCard(tasks: List<Task>, clock: TaskClock, actions: TaskActions) {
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
			tasks.forEachIndexed { index, task -> TopThreeRow(index + 1, task, clock, actions) }
		}
	}
}

/**
 * One Top 3 line (#350): the title gets the width (two lines, then an
 * ellipsis); priority dot, priority and due sit inline on the line below.
 */
@Composable
private fun TopThreeRow(rank: Int, task: Task, clock: TaskClock, actions: TaskActions) {
	Row(
		verticalAlignment = Alignment.Top,
		horizontalArrangement = Arrangement.spacedBy(8.dp),
		modifier = Modifier.fillMaxWidth().testTag("top-row-${task.id}"),
	) {
		Text(
			"$rank",
			style = MaterialTheme.typography.labelLarge,
			color = FpTheme.colors.textMuted,
			modifier = Modifier.padding(top = 12.dp),
		)
		Column(modifier = Modifier.weight(1f).padding(vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
			Text(
				task.title,
				style = MaterialTheme.typography.bodyMedium,
				color = FpTheme.colors.textStrong,
				maxLines = 2,
				overflow = TextOverflow.Ellipsis,
				modifier = Modifier.testTag("top-title-${task.id}"),
			)
			TopThreeMeta(task, clock)
		}
		IconButton(onClick = { actions.onToggleComplete(task) }, modifier = Modifier.testTag("top-done-${task.id}")) {
			Icon(Icons.Filled.Check, contentDescription = "Mark \"${task.title}\" done", tint = FpTheme.colors.textMuted)
		}
	}
}

/** Priority (dot + word, inline) and the due chip under a Top 3 title. */
@Composable
private fun TopThreeMeta(task: Task, clock: TaskClock) {
	val due = taskDueLabel(task.dueDate, clock)
	if (task.priority == TaskPriority.NORMAL && due == null) return
	Row(
		verticalAlignment = Alignment.CenterVertically,
		horizontalArrangement = Arrangement.spacedBy(6.dp),
		modifier = Modifier.testTag("top-meta-${task.id}"),
	) {
		if (task.priority != TaskPriority.NORMAL) {
			com.familyplanz.app.ui.FpDot(FpTheme.colors.priorityDot(task.priority))
			Text(
				task.priority.name.lowercase().replaceFirstChar(Char::uppercase),
				style = MaterialTheme.typography.labelSmall,
				color = FpTheme.colors.textBody,
			)
		}
		due?.let { label ->
			val late = (taskDayOffset(task.dueDate, clock) ?: 0) < 0
			com.familyplanz.app.ui.FpChip(label, if (late) FpTheme.colors.late else FpTheme.colors.due)
		}
	}
}
