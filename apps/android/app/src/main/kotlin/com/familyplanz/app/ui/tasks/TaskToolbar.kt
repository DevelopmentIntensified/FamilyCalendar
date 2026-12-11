package com.familyplanz.app.ui.tasks

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.familyplanz.app.domain.tasks.OwnerView
import com.familyplanz.app.domain.tasks.QuickAddMember
import com.familyplanz.app.domain.tasks.TaskFilterChip
import com.familyplanz.app.domain.tasks.TaskMatch
import com.familyplanz.app.domain.tasks.TaskQuery
import com.familyplanz.app.domain.tasks.TimeFilter
import com.familyplanz.app.domain.tasks.filterSummary
import com.familyplanz.app.domain.tasks.peopleLabel
import com.familyplanz.app.domain.tasks.timeCount
import com.familyplanz.app.ui.theme.FpShape
import com.familyplanz.app.ui.theme.FpTheme

/**
 * The tasks toolbar after the owner's tidy-up (#350; was C's four chip
 * strips, #344/#348): ONE control row (the people chip "👪 Anyone ▾" with its
 * menu, then Select and "Filters · N"), ONE status row with counts (AC-TK-9),
 * and — while a Filters-sheet axis is on — one line of removable summary
 * chips with Reset. Search, #tag, category, due, scope and sort live in
 * [TaskFiltersSheet]; closing it hands focus back to "Filters".
 */
@Composable
@Suppress("LongParameterList")
fun TaskFilters(
	match: TaskMatch,
	query: TaskQuery,
	members: List<QuickAddMember>,
	meId: String?,
	categories: List<String>,
	actions: TaskActions,
	selecting: Boolean = false,
) {
	var sheetOpen by rememberSaveable { mutableStateOf(false) }
	var returnFocus by remember { mutableStateOf(false) }
	val filtersFocus = remember { FocusRequester() }
	val summary = query.filterSummary()
	val others = members.filter { it.userId != meId && it.firstName.isNotBlank() }
	Column(
		modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp).testTag("tasks-toolbar"),
		verticalArrangement = Arrangement.spacedBy(2.dp),
	) {
		Row(
			modifier = Modifier.fillMaxWidth().testTag("task-control-row"),
			verticalAlignment = Alignment.CenterVertically,
			horizontalArrangement = Arrangement.spacedBy(6.dp),
		) {
			PeopleChip(query, others, actions)
			Spacer(Modifier.weight(1f))
			actions.select?.let { select ->
				if (match.matched > 0 || selecting) {
					ToolbarChip(
						if (selecting) "Done selecting" else "Select",
						selecting,
						Modifier.testTag("select-mode"),
					) { if (selecting) select.onExit() else select.onEnter(null) }
				}
			}
			ToolbarChip(
				if (summary.isEmpty()) "Filters" else "Filters · ${summary.size}",
				summary.isNotEmpty(),
				Modifier.focusRequester(filtersFocus).testTag("filters-toggle")
					.semantics { contentDescription = "Filters, ${summary.size} active" },
			) { sheetOpen = true }
		}
		TimeChips(match, query, actions.onTime)
		SummaryChips(summary, actions)
	}
	if (sheetOpen) {
		TaskFiltersSheet(
			query = query,
			categories = categories,
			shown = match.matched,
			actions = actions,
			onClose = {
				sheetOpen = false
				returnFocus = true
			},
		)
	}
	LaunchedEffect(sheetOpen, returnFocus) {
		if (!sheetOpen && returnFocus) {
			returnFocus = false
			runCatching { filtersFocus.requestFocus() }
		}
	}
}

/** One people option of the menu: Anyone, Mine, Created by me, each member. */
private data class PeopleOption(val key: String, val label: String, val checked: Boolean, val pick: () -> Unit)

private fun peopleOptions(query: TaskQuery, others: List<QuickAddMember>, actions: TaskActions): List<PeopleOption> {
	val noMember = query.member == null
	return listOf(
		PeopleOption("any", "👪 Anyone", noMember && query.view == OwnerView.OPEN) { actions.onView(OwnerView.OPEN) },
		PeopleOption("mine", "Mine", noMember && query.view == OwnerView.MINE) { actions.onView(OwnerView.MINE) },
		PeopleOption("created", "Created by me", noMember && query.view == OwnerView.CREATED) {
			actions.onView(OwnerView.CREATED)
		},
	) + others.map { member ->
		PeopleOption(member.userId, member.firstName, query.member == member.userId) { actions.onMember(member.userId) }
	}
}

/** "👪 Anyone ▾": who the list is for, as one chip with a menu. */
@Composable
private fun PeopleChip(query: TaskQuery, others: List<QuickAddMember>, actions: TaskActions) {
	var open by remember { mutableStateOf(false) }
	val label = query.peopleLabel(others)
	val anyone = query.member == null && query.view == OwnerView.OPEN
	Box {
		ToolbarChip(
			"${if (anyone) "👪 " else ""}$label ▾",
			!anyone,
			Modifier.testTag("people-chip").semantics { contentDescription = "Show tasks for: $label" },
		) { open = true }
		DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
			peopleOptions(query, others, actions).forEach { option ->
				DropdownMenuItem(
					text = { Text(option.label) },
					onClick = {
						option.pick()
						open = false
					},
					trailingIcon = { if (option.checked) Text("✓") },
					modifier = Modifier.testTag("people-option-${option.key}").semantics {
						role = Role.RadioButton
						selected = option.checked
					},
				)
			}
		}
	}
}

/** AC-TK-9: counts on every chip; a non-zero Overdue chip not selected is red-tinted. */
@Composable
private fun TimeChips(match: TaskMatch, query: TaskQuery, onTime: (TimeFilter) -> Unit) {
	Row(
		modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).testTag("chips-status"),
		horizontalArrangement = Arrangement.spacedBy(4.dp),
		verticalAlignment = Alignment.CenterVertically,
	) {
		TimeFilter.entries.forEach { filter ->
			val count = match.timeCount(filter)
			val selected = query.time == filter
			val overdueTint = filter == TimeFilter.OVERDUE && count > 0 && !selected
			FilterChip(
				selected = selected,
				onClick = { onTime(filter) },
				label = { Text("${filter.label} $count") },
				modifier = Modifier.testTag("time-${filter.name.lowercase()}"),
				shape = FpShape.Pill,
				colors = FilterChipDefaults.filterChipColors(
					selectedContainerColor = FpTheme.colors.textStrong,
					selectedLabelColor = Color.White,
					containerColor = if (overdueTint) FpTheme.colors.late.container else Color.Transparent,
					labelColor = if (overdueTint) FpTheme.colors.late.content else FpTheme.colors.textBody,
				),
			)
		}
	}
}

/** One line of "School ×", "This week ×", then Reset; nothing at the defaults. */
@Composable
private fun SummaryChips(summary: List<TaskFilterChip>, actions: TaskActions) {
	if (summary.isEmpty()) return
	Row(
		modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).testTag("filter-summary"),
		horizontalArrangement = Arrangement.spacedBy(4.dp),
		verticalAlignment = Alignment.CenterVertically,
	) {
		summary.forEach { chip ->
			FilterChip(
				selected = true,
				onClick = { actions.onClearFilter(chip.key) },
				label = { Text("${chip.label} ×", maxLines = 1, overflow = TextOverflow.Ellipsis) },
				modifier = Modifier.testTag("summary-${chip.key.name.lowercase()}")
					.semantics { contentDescription = "Remove filter: ${chip.label}" },
				shape = FpShape.Pill,
				colors = FilterChipDefaults.filterChipColors(
					selectedContainerColor = FpTheme.colors.due.container,
					selectedLabelColor = FpTheme.colors.due.content,
				),
			)
		}
		TextButton(onClick = actions.onResetFilters, modifier = Modifier.testTag("summary-reset")) { Text("Reset") }
	}
}

/** The toolbar pill: slate-900 fill with white text when on. */
@Composable
internal fun ToolbarChip(label: String, selected: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
	FilterChip(
		selected = selected,
		onClick = onClick,
		label = { Text(label, maxLines = 1, overflow = TextOverflow.Ellipsis) },
		modifier = modifier,
		shape = FpShape.Pill,
		colors = FilterChipDefaults.filterChipColors(
			selectedContainerColor = FpTheme.colors.textStrong,
			selectedLabelColor = Color.White,
			containerColor = Color.Transparent,
			labelColor = FpTheme.colors.textBody,
		),
	)
}
