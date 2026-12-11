package com.familyplanz.app.ui.tasks

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import com.familyplanz.app.domain.tasks.PANEL_DUE_FILTERS
import com.familyplanz.app.domain.tasks.ScopeChip
import com.familyplanz.app.domain.tasks.TaskDueFilter
import com.familyplanz.app.domain.tasks.TaskQuery
import com.familyplanz.app.domain.tasks.TaskSortKey
import com.familyplanz.app.domain.tasks.filterSummary
import com.familyplanz.app.ui.FpPrimaryButton
import com.familyplanz.app.ui.fpFieldColors
import com.familyplanz.app.ui.theme.FpShape
import com.familyplanz.app.ui.theme.FpTheme

/**
 * #350 the Filters sheet: search, #tag (AC-TK-12), category and due (#348;
 * Overdue/Today left to the status row), scope and sort (AC-TK-11). Every
 * change applies at once; "Show N tasks" (or a swipe, back, or a tap on the
 * scrim) closes it.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TaskFiltersSheet(
	query: TaskQuery,
	categories: List<String>,
	shown: Int,
	actions: TaskActions,
	onClose: () -> Unit,
) {
	val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
	ModalBottomSheet(onDismissRequest = onClose, sheetState = sheetState) {
		Column(
			modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState())
				.padding(horizontal = 16.dp).padding(bottom = 16.dp).testTag("filters-sheet"),
			verticalArrangement = Arrangement.spacedBy(10.dp),
		) {
			Text(
				"Filters",
				style = MaterialTheme.typography.titleMedium,
				fontWeight = FontWeight.Bold,
				color = FpTheme.colors.textStrong,
				modifier = Modifier.semantics { heading() },
			)
			SheetField(query.search, "Search…", "task-search", actions.onSearch)
			SheetField(query.tag, "# Filter by #tag…", "task-tag") { actions.onTag(it.removePrefix("#")) }
			if (categories.isNotEmpty() || query.category != null) {
				CategoryOptions(query.category, categories, actions.onCategoryFilter)
			}
			DueOptions(query.due, actions.onDueFilter)
			ScopeOptions(query.scope, actions.onScope)
			SortPicker(query.sort, actions.onSort)
			Row(verticalAlignment = Alignment.CenterVertically) {
				if (query.filterSummary().isNotEmpty()) {
					TextButton(onClick = actions.onResetFilters, modifier = Modifier.testTag("sheet-reset")) {
						Text("Reset filters")
					}
				}
				Spacer(Modifier.weight(1f))
				FpPrimaryButton(onClick = onClose, modifier = Modifier.testTag("filters-apply")) {
					Text(if (shown == 1) "Show 1 task" else "Show $shown tasks")
				}
			}
		}
	}
}

@Composable
private fun SheetField(value: String, placeholder: String, tag: String, onChange: (String) -> Unit) {
	OutlinedTextField(
		value = value,
		onValueChange = onChange,
		modifier = Modifier.fillMaxWidth().testTag(tag),
		singleLine = true,
		placeholder = { Text(placeholder) },
		trailingIcon = {
			if (value.isNotEmpty()) {
				TextButton(onClick = { onChange("") }, modifier = Modifier.testTag("$tag-clear")) { Text("×") }
			}
		},
		shape = FpShape.Input,
		colors = fpFieldColors(),
		keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
	)
}

/** A labelled group of option chips that wrap. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun OptionGroup(title: String, tag: String, content: @Composable () -> Unit) {
	Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
		Text(
			title.uppercase(),
			style = MaterialTheme.typography.labelSmall,
			fontWeight = FontWeight.Bold,
			color = FpTheme.colors.textMuted,
			modifier = Modifier.semantics { heading() },
		)
		FlowRow(
			modifier = Modifier.fillMaxWidth().testTag("options-$tag"),
			horizontalArrangement = Arrangement.spacedBy(6.dp),
		) { content() }
	}
}

/** #348 categories: All, each category, Uncategorized. */
@Composable
private fun CategoryOptions(selected: String?, categories: List<String>, onCategory: (String?) -> Unit) {
	OptionGroup("Category", "category") {
		ToolbarChip("All", selected == null, Modifier.testTag("category-filter-all")) { onCategory(null) }
		categories.forEach { name ->
			val on = !selected.isNullOrEmpty() && selected.equals(name, ignoreCase = true)
			ToolbarChip(name, on, Modifier.testTag("category-filter-${name.lowercase()}")) { onCategory(if (on) null else name) }
		}
		ToolbarChip("Uncategorized", selected == "", Modifier.testTag("category-filter-none")) {
			onCategory(if (selected == "") null else "")
		}
	}
}

/** #348 due windows the status row does not already offer. */
@Composable
private fun DueOptions(selected: TaskDueFilter, onDue: (TaskDueFilter) -> Unit) {
	OptionGroup("Due", "due") {
		PANEL_DUE_FILTERS.forEach { filter ->
			ToolbarChip(filter.label, selected == filter, Modifier.testTag("due-${filter.name.lowercase()}")) {
				onDue(if (selected == filter) TaskDueFilter.ANY else filter)
			}
		}
	}
}

@Composable
private fun ScopeOptions(selected: ScopeChip, onScope: (ScopeChip) -> Unit) {
	OptionGroup("Scope", "scope") {
		ScopeChip.entries.forEach { scope ->
			ToolbarChip(scope.label, scope == selected, Modifier.testTag("scope-${scope.name.lowercase()}")) { onScope(scope) }
		}
	}
}

/** AC-TK-11: the sort menu names the current key and offers all five. */
@Composable
private fun SortPicker(sort: TaskSortKey, onSort: (TaskSortKey) -> Unit) {
	var open by remember { mutableStateOf(false) }
	Row(verticalAlignment = Alignment.CenterVertically) {
		TextButton(onClick = { open = true }, modifier = Modifier.testTag("task-sort")) { Text("Sort: ${sort.label} ▾") }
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
