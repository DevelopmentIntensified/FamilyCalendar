package com.familyplanz.app.ui.tasks

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.familyplanz.app.domain.TaskPriority
import com.familyplanz.app.domain.tasks.QuickAddMember
import com.familyplanz.app.ui.theme.FpTheme
import java.time.LocalDate

/**
 * #346 the web TaskBulkBar: "N selected", Select all, ✓ Done, Inactive,
 * Active, Due / Who / Priority / Category pickers, Delete (confirmed) and
 * Cancel. Every edit goes through [TaskSelectActions].
 */
@Composable
@OptIn(ExperimentalLayoutApi::class)
@Suppress("LongParameterList", "LongMethod")
fun TaskBulkBar(
	count: Int,
	shownIds: List<String>,
	members: List<QuickAddMember>,
	meId: String?,
	categories: List<String>,
	select: TaskSelectActions,
	modifier: Modifier = Modifier,
) {
	var confirmDelete by remember { mutableStateOf(false) }
	val enabled = count > 0
	Surface(
		modifier = modifier.fillMaxWidth().testTag("bulk-bar"),
		color = MaterialTheme.colorScheme.surface,
		shadowElevation = 8.dp,
		tonalElevation = 2.dp,
	) {
		Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)) {
			Row(verticalAlignment = Alignment.CenterVertically) {
				Text(
					"$count selected",
					style = MaterialTheme.typography.titleSmall,
					fontWeight = FontWeight.SemiBold,
					color = FpTheme.colors.textStrong,
					modifier = Modifier.weight(1f).testTag("bulk-count"),
				)
				TextButton(onClick = { select.onSelectAll(shownIds) }, modifier = Modifier.testTag("bulk-select-all")) {
					Text("Select all")
				}
				TextButton(onClick = select.onExit, modifier = Modifier.testTag("bulk-cancel")) { Text("Cancel") }
			}
			FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
				BulkButton("✓ Done", "bulk-done", enabled, select.onComplete)
				BulkButton("Inactive", "bulk-inactive", enabled) { select.onInactive(true) }
				BulkButton("Active", "bulk-active", enabled) { select.onInactive(false) }
				val today = LocalDate.now()
				BulkMenu(
					"Due",
					"bulk-due",
					enabled,
					listOf(
						"Today" to { select.onDue(today) },
						"Tomorrow" to { select.onDue(today.plusDays(1)) },
						"Next week" to { select.onDue(today.plusWeeks(1)) },
						"No date" to { select.onDue(null) },
					),
				)
				val people = buildList {
					meId?.let { me -> add("Me" to { select.onAssign(me, "you") }) }
					members.filter { it.userId != meId }.forEach { m ->
						val name = m.fullName.ifBlank { "Member" }
						add(name to { select.onAssign(m.userId, name) })
					}
					add("Nobody" to { select.onAssign(null, "nobody") })
				}
				BulkMenu("Who", "bulk-who", enabled, people)
				BulkMenu(
					"Priority",
					"bulk-priority",
					enabled,
					TaskPriority.entries.reversed().map { p -> p.label to { select.onPriority(p) } },
				)
				BulkMenu(
					"Category",
					"bulk-category",
					enabled,
					categories.map { c -> c to { select.onCategory(c) } } + ("No category" to { select.onCategory(null) }),
				)
				BulkButton("Delete", "bulk-delete", enabled) { confirmDelete = true }
			}
		}
	}
	if (confirmDelete) {
		AlertDialog(
			onDismissRequest = { confirmDelete = false },
			title = { Text("Delete $count task${if (count == 1) "" else "s"}?") },
			confirmButton = {
				TextButton(
					onClick = {
						confirmDelete = false
						select.onDelete()
					},
					modifier = Modifier.testTag("bulk-delete-yes"),
				) { Text("Yes, delete") }
			},
			dismissButton = { TextButton(onClick = { confirmDelete = false }) { Text("No") } },
		)
	}
}

@Composable
private fun BulkButton(label: String, tag: String, enabled: Boolean, onClick: () -> Unit) {
	OutlinedButton(onClick = onClick, enabled = enabled, modifier = Modifier.testTag(tag)) { Text(label) }
}

@Composable
private fun BulkMenu(label: String, tag: String, enabled: Boolean, options: List<Pair<String, () -> Unit>>) {
	var open by remember { mutableStateOf(false) }
	Box {
		BulkButton("$label ▾", tag, enabled) { open = true }
		DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
			options.forEach { (name, run) ->
				DropdownMenuItem(
					text = { Text(name) },
					onClick = {
						open = false
						run()
					},
					modifier = Modifier.testTag("$tag-${name.lowercase().replace(' ', '-')}"),
				)
			}
		}
	}
}
