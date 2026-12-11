@file:Suppress("TooManyFunctions")

package com.familyplanz.app.ui.tasks

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import com.familyplanz.app.domain.tasks.OwnerView
import com.familyplanz.app.domain.tasks.QuickAddMember
import com.familyplanz.app.domain.tasks.ScopeChip
import com.familyplanz.app.domain.tasks.TaskDueFilter
import com.familyplanz.app.domain.tasks.TaskMatch
import com.familyplanz.app.domain.tasks.TaskQuery
import com.familyplanz.app.domain.tasks.TaskSortKey
import com.familyplanz.app.domain.tasks.TimeFilter
import com.familyplanz.app.domain.tasks.matchLine
import com.familyplanz.app.domain.tasks.timeCount
import com.familyplanz.app.ui.fpFieldColors
import com.familyplanz.app.ui.theme.FpShape
import com.familyplanz.app.ui.theme.FpTheme

/**
 * Prototype C's top section (#344), over the existing toolbar rules: the
 * people chips (👪 Anyone / Mine / Created by me / each member), a "Filters"
 * toggle that opens search, sort, #tag and the scope chips, then the status
 * chips with counts (AC-TK-9), the category chips and the due chips (#348),
 * and a "Showing … · Reset filters" line while anything narrows the list.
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
) {
	var panelOpen by rememberSaveable { mutableStateOf(query.tagActive) }
	Column(
		modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp).testTag("tasks-toolbar"),
		verticalArrangement = Arrangement.spacedBy(2.dp),
	) {
		PeopleChips(query, members.filter { it.userId != meId && it.firstName.isNotBlank() }, actions)
		Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
			val panelCount = listOf(query.scope != ScopeChip.EVERY, query.searchActive, query.tagActive).count { it }
			TextButton(onClick = { panelOpen = !panelOpen }, modifier = Modifier.testTag("filters-toggle")) {
				Text(if (panelCount > 0) "Filters \u00b7 $panelCount" else "Filters")
			}
			Text(
				match.matchLine(query),
				style = MaterialTheme.typography.bodySmall,
				color = FpTheme.colors.textMuted,
				maxLines = 1,
				modifier = Modifier.testTag("task-filter-count"),
			)
		}
		if (panelOpen) {
			SearchAndSort(query, actions.onSearch, actions.onSort)
			TagField(query.tag, actions.onTag)
			ScopeChips(query.scope, actions.onScope)
		}
		TimeChips(match, query, actions.onTime)
		CategoryChips(query.category, categories, actions.onCategoryFilter)
		DueChips(query.due, actions.onDueFilter)
		ShowingLine(query, actions.onResetFilters)
	}
}

/** C's people strip: Anyone / Mine / Created by me, then each family member. */
@Composable
private fun PeopleChips(query: TaskQuery, others: List<QuickAddMember>, actions: TaskActions) {
	ChipStrip("people") {
		ToolbarChip("\uD83D\uDC6A Anyone", query.view == OwnerView.OPEN && query.member == null, Modifier.testTag("view-open")) {
			actions.onView(OwnerView.OPEN)
		}
		ToolbarChip("Mine", query.view == OwnerView.MINE, Modifier.testTag("view-mine")) { actions.onView(OwnerView.MINE) }
		ToolbarChip("Created by me", query.view == OwnerView.CREATED, Modifier.testTag("view-created")) {
			actions.onView(OwnerView.CREATED)
		}
		others.forEach { member ->
			ToolbarChip(member.firstName, query.member == member.userId, Modifier.testTag("member-${member.userId}")) {
				actions.onMember(if (query.member == member.userId) null else member.userId)
			}
		}
	}
}

/** #348 category chips: All, each category, Uncategorized. */
@Composable
private fun CategoryChips(selected: String?, categories: List<String>, onCategory: (String?) -> Unit) {
	if (categories.isEmpty() && selected == null) return
	ChipStrip("category") {
		ToolbarChip("All categories", selected == null, Modifier.testTag("category-filter-all")) { onCategory(null) }
		categories.forEach { name ->
			val on = selected != null && selected.isNotEmpty() && selected.equals(name, ignoreCase = true)
			ToolbarChip(name, on, Modifier.testTag("category-filter-${name.lowercase()}")) { onCategory(if (on) null else name) }
		}
		ToolbarChip("Uncategorized", selected == "", Modifier.testTag("category-filter-none")) {
			onCategory(if (selected == "") null else "")
		}
	}
}

/** #348 due chips. */
@Composable
private fun DueChips(selected: TaskDueFilter, onDue: (TaskDueFilter) -> Unit) {
	ChipStrip("due") {
		TaskDueFilter.entries.forEach { filter ->
			ToolbarChip(filter.label, selected == filter, Modifier.testTag("due-${filter.name.lowercase()}")) {
				onDue(if (selected == filter) TaskDueFilter.ANY else filter)
			}
		}
	}
}

/** One horizontally scrolling strip of chips (C's chip rows never wrap). */
@Composable
private fun ChipStrip(tag: String, content: @Composable () -> Unit) {
	Row(
		modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).testTag("chips-$tag"),
		horizontalArrangement = Arrangement.spacedBy(4.dp),
		verticalAlignment = Alignment.CenterVertically,
	) { content() }
}

@Composable
private fun ScopeChips(selected: ScopeChip, onScope: (ScopeChip) -> Unit) {
	ChipStrip("scope") {
		ScopeChip.entries.forEach { scope ->
			ToolbarChip(scope.label, scope == selected, Modifier.testTag("scope-${scope.name.lowercase()}")) {
				onScope(scope)
			}
		}
	}
}

/** AC-TK-11: the sort menu names the current key and offers all five. */
@Composable
private fun SearchAndSort(query: TaskQuery, onSearch: (String) -> Unit, onSort: (TaskSortKey) -> Unit) {
	var open by remember { mutableStateOf(false) }
	Row(
		modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
		verticalAlignment = Alignment.CenterVertically,
		horizontalArrangement = Arrangement.spacedBy(4.dp),
	) {
		OutlinedTextField(
			value = query.search,
			onValueChange = onSearch,
			modifier = Modifier.weight(1f).testTag("task-search"),
			singleLine = true,
			placeholder = { Text("Search\u2026") },
			shape = FpShape.Input,
			colors = fpFieldColors(),
			keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
		)
		TextButton(onClick = { open = true }, modifier = Modifier.testTag("task-sort")) {
			Text("Sort: ${query.sort.label}")
		}
		DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
			TaskSortKey.entries.forEach { key ->
				DropdownMenuItem(
					text = { Text(key.label) },
					onClick = {
						onSort(key)
						open = false
					},
					modifier = Modifier.testTag("sort-${key.wire}"),
				)
			}
		}
	}
}

/** AC-TK-12: "# Filter by #tag…"; clearing the field drops the filter. */
@Composable
private fun TagField(tag: String, onTag: (String) -> Unit) {
	OutlinedTextField(
		value = tag,
		onValueChange = { onTag(it.removePrefix("#")) },
		modifier = Modifier.fillMaxWidth().padding(top = 4.dp).testTag("task-tag"),
		singleLine = true,
		placeholder = { Text("# Filter by #tag\u2026") },
		trailingIcon = {
			if (tag.isNotEmpty()) {
				TextButton(onClick = { onTag("") }, modifier = Modifier.testTag("task-tag-clear")) { Text("\u00d7") }
			}
		},
		shape = FpShape.Input,
		colors = fpFieldColors(),
	)
}

/** AC-TK-9: counts on every chip; a non-zero Overdue chip not selected is red-tinted. */
@Composable
private fun TimeChips(match: TaskMatch, query: TaskQuery, onTime: (TimeFilter) -> Unit) {
	ChipStrip("status") {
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

/** The sky-600 "Showing … · Filtering by #… · Searching “…”" line, with Reset filters. */
@Composable
private fun ShowingLine(query: TaskQuery, onReset: () -> Unit) {
	if (!query.filtered) return
	val parts = buildList {
		if (query.view != OwnerView.OPEN) add("Showing ${query.view.label} tasks")
		if (query.scope != ScopeChip.EVERY) add("Showing ${query.scope.label.lowercase()} tasks")
		if (query.tagActive) add("Filtering by #${query.tag.trim().lowercase()}")
		if (query.searchActive) add("Searching \u201c${query.search.trim()}\u201d")
		if (query.time != TimeFilter.ALL) add(query.time.label)
		query.category?.let { add(if (it.isEmpty()) "Uncategorized" else it) }
		if (query.due != TaskDueFilter.ANY) add("Due: ${query.due.label}")
	}
	Row(verticalAlignment = Alignment.CenterVertically) {
		Text(
			parts.joinToString(" \u00b7 "),
			style = MaterialTheme.typography.bodySmall,
			color = MaterialTheme.colorScheme.tertiary,
			modifier = Modifier.weight(1f).testTag("tasks-showing"),
		)
		TextButton(onClick = onReset, modifier = Modifier.testTag("reset-filters")) { Text("Reset filters") }
	}
}

/** The owner/scope pill: slate-900 fill with white text when selected. */
@Composable
private fun ToolbarChip(label: String, selected: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
	FilterChip(
		selected = selected,
		onClick = onClick,
		label = { Text(label) },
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
