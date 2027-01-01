@file:Suppress("MatchingDeclarationName")
package com.familyplanz.app.ui.groceries

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.semantics.contentDescription
import com.familyplanz.app.ui.calendar.CalendarSheetShell
import com.familyplanz.app.ui.calendar.SheetTitle
import com.familyplanz.app.ui.theme.Primary
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.familyplanz.app.data.GroceryItemDto
import com.familyplanz.app.data.GroceryListScope
import com.familyplanz.app.ui.FpPrimaryButton
import com.familyplanz.app.ui.theme.Accent
import com.familyplanz.app.ui.theme.FpShape
import com.familyplanz.app.ui.theme.Slate

/** What the Groceries screen can ask for. */
@Suppress("MatchingDeclarationName")
data class GroceriesActions(
	val onFilter: (GroceryScopeFilter) -> Unit = {},
	val onSearch: (String) -> Unit = {},
	val onInput: (String) -> Unit = {},
	val onStoreInput: (String) -> Unit = {},
	val onPickStore: (String) -> Unit = {},
	val onPickEditStore: (String) -> Unit = {},
	val onAddScope: (GroceryListScope) -> Unit = {},
	val onUseSuggestion: () -> Unit = {},
	val onAdd: () -> Unit = {},
	val onCheck: (GroceryItemDto) -> Unit = {},
	val onUncheck: (GroceryItemDto, GroceryListScope) -> Unit = { _, _ -> },
	val onEdit: (GroceryItemDto) -> Unit = {},
	val onEditStores: (String) -> Unit = {},
	val onSaveStores: (GroceryItemDto) -> Unit = {},
	val onCancelEdit: () -> Unit = {},
	val onMove: (GroceryItemDto) -> Unit = {},
	val onRemove: (GroceryItemDto) -> Unit = {},
	val onColour: (String, String, ColourScope) -> Unit = { _, _, _ -> },
	val onOpenColours: (String?) -> Unit = {},
	val onCloseColours: () -> Unit = {},
	val onColourScope: (ColourScope) -> Unit = {},
	val onRailScope: (ColourScope) -> Unit = {},
	val onRetry: () -> Unit = {},
	val onDismissError: () -> Unit = {},
)

/**
 * `/calendar/groceries` at phone width: "Groceries", scope chips with counts,
 * search, the add form with Store Memory, then the checked-off, store-colour
 * and per-store cards (§2.5).
 */
@Composable
fun GroceriesScreen(state: GroceriesUiState, actions: GroceriesActions, modifier: Modifier = Modifier) {
	var sheet by remember { mutableStateOf<GrocerySheet?>(null) }
	Box(modifier = modifier.fillMaxSize().background(Color.White).testTag("groceries-screen")) {
		LazyColumn(
			modifier = Modifier.fillMaxSize(),
			contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 120.dp),
			verticalArrangement = Arrangement.spacedBy(12.dp),
		) {
			item { Headline() }
			item { SearchRow(state, actions) { sheet = GrocerySheet.OPTIONS } }
			item { ScopeChips(state, actions.onFilter) }
			if (!state.hasFamily) item { NoFamilyNote() }
			state.error.takeIf { it.isNotBlank() }?.let { text -> item { ErrorStrip(text, actions.onDismissError) } }
			when {
				state.loading -> item { com.familyplanz.app.ui.dashboard.SkeletonBlocks(listOf(56, 96, 120)) }
				state.loadError != null -> item { LoadError(state.loadError, actions.onRetry) }
				else -> items(state, actions)
			}
		}
		AddFab { sheet = GrocerySheet.ADD }
		GroceriesSheets(sheet, state, actions) { sheet = it }
	}
}

/** Which bottom sheet is over the list (one at a time, like the calendar's). */
private enum class GrocerySheet { ADD, OPTIONS, COLOURS, CHECKED }

@Composable
private fun GroceriesSheets(sheet: GrocerySheet?, state: GroceriesUiState, actions: GroceriesActions, open: (GrocerySheet?) -> Unit) {
	when (sheet) {
		null -> Unit
		GrocerySheet.ADD -> CalendarSheetShell(onClose = { open(null) }, modifier = Modifier.testTag("grocery-add-sheet")) {
			SheetTitle("Add item", closeLabel = "Close add item") { open(null) }
			Column(Modifier.verticalScroll(rememberScrollState()).padding(horizontal = 16.dp).padding(bottom = 16.dp)) {
				AddForm(state, actions) { actions.onAdd(); open(null) }
			}
		}
		GrocerySheet.OPTIONS -> CalendarSheetShell(onClose = { open(null) }, modifier = Modifier.testTag("grocery-options-sheet")) {
			SheetTitle("Grocery options", closeLabel = "Close grocery options") { open(null) }
			Column(Modifier.padding(horizontal = 16.dp).padding(bottom = 16.dp)) {
				OptionRow("Store colours", "${state.colourStores.size} stores", "option-colours") { open(GrocerySheet.COLOURS) }
				OptionRow("Checked off", "${state.checked.size}", "option-checked") { open(GrocerySheet.CHECKED) }
			}
		}
		GrocerySheet.COLOURS -> CalendarSheetShell(onClose = { open(null) }, modifier = Modifier.testTag("grocery-colours-sheet")) {
			SheetTitle("Store colours", closeLabel = "Close store colours") { open(null) }
			Column(Modifier.verticalScroll(rememberScrollState()).padding(horizontal = 16.dp).padding(bottom = 16.dp)) {
				StoreColoursCard(state, actions)
			}
		}
		GrocerySheet.CHECKED -> CalendarSheetShell(onClose = { open(null) }, modifier = Modifier.testTag("grocery-checked-sheet")) {
			SheetTitle("Checked off", closeLabel = "Close checked off") { open(null) }
			Column(Modifier.verticalScroll(rememberScrollState()).padding(horizontal = 16.dp).padding(bottom = 16.dp)) {
				if (state.checked.isEmpty()) {
					Text("Nothing checked off yet.", fontSize = 14.sp, color = Slate.S500)
				} else {
					CheckedCard(state, actions)
				}
			}
		}
	}
}

@Composable
private fun OptionRow(title: String, detail: String, tag: String, onClick: () -> Unit) {
	Row(
		verticalAlignment = Alignment.CenterVertically,
		modifier = Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onClick).padding(vertical = 14.dp).testTag(tag),
	) {
		Text(title, fontSize = 15.sp, fontWeight = FontWeight.Medium, color = Slate.S900, modifier = Modifier.weight(1f))
		Text("$detail ›", fontSize = 13.sp, color = Slate.S500)
	}
}

/** Same 64 dp primary circle as the calendar's quick add. */
@Composable
private fun BoxScope.AddFab(onClick: () -> Unit) {
	Box(
		modifier = Modifier
			.align(Alignment.BottomEnd)
			.padding(end = 24.dp, bottom = 24.dp)
			.size(64.dp)
			.shadow(12.dp, CircleShape)
			.clip(CircleShape)
			.background(Primary.P600)
			.semantics { contentDescription = "Add grocery item" }
			.clickable(role = Role.Button, onClick = onClick)
			.testTag("grocery-fab"),
		contentAlignment = Alignment.Center,
	) {
		androidx.compose.foundation.Canvas(Modifier.size(24.dp)) {
			val stroke = 3.dp.toPx()
			drawLine(Color.White, Offset(0f, size.height / 2f), Offset(size.width, size.height / 2f), stroke, StrokeCap.Round)
			drawLine(Color.White, Offset(size.width / 2f, 0f), Offset(size.width / 2f, size.height), stroke, StrokeCap.Round)
		}
	}
}

@Composable
private fun Headline() {
	Text("Groceries", fontSize = 24.sp, fontWeight = FontWeight.Bold, color = Slate.S900, modifier = Modifier.testTag("groceries-title"))
}

/** `[All n][Family n][Mine n]`, the selected chip slate-900 on white text. */
@Composable
private fun ScopeChips(state: GroceriesUiState, onFilter: (GroceryScopeFilter) -> Unit) {
	FlowRow(
		horizontalArrangement = Arrangement.spacedBy(8.dp),
		verticalArrangement = Arrangement.spacedBy(8.dp),
		modifier = Modifier.testTag("scope-chips"),
	) {
		GroceryScopeFilter.entries.forEach { chip ->
			val on = state.filter == chip
			Box(
				contentAlignment = Alignment.Center,
				modifier = Modifier
					.clip(FpShape.Pill)
					.background(if (on) Slate.S900 else Color.White)
					.border(1.dp, if (on) Slate.S900 else Slate.S200, FpShape.Pill)
					.semantics { selected = on }
					.clickable(role = Role.Button) { onFilter(chip) }
					.padding(horizontal = 12.dp, vertical = 8.dp)
					.testTag("scope-${chip.name.lowercase()}"),
			) {
				Text(
					buildAnnotatedString {
						append(chip.label)
						append(" ")
						withStyle(SpanStyle(color = (if (on) Color.White else Slate.S600).copy(alpha = 0.75f))) {
							append(state.count(chip).toString())
						}
					},
					fontSize = 12.sp,
					fontWeight = FontWeight.SemiBold,
					color = if (on) Color.White else Slate.S600,
				)
			}
		}
	}
}

@Composable
private fun NoFamilyNote() {
	Text(
		"No family yet — join or create one to use the shared list.",
		fontSize = 12.sp,
		color = Slate.S500,
		modifier = Modifier.testTag("no-family-note"),
	)
}

/** Quick-add + Add + "Add to" + Store Memory + the store dropdown, inside the add sheet. */
@Composable
private fun AddForm(state: GroceriesUiState, actions: GroceriesActions, onAdd: () -> Unit) {
	Column(Modifier.testTag("grocery-add-form")) {
		GroceryField(
			value = state.form.input,
			onValueChange = actions.onInput,
			look = FieldLook(placeholder = "Quick-add, e.g. “milk 2”", label = "Quick-add item"),
			modifier = Modifier.fillMaxWidth().testTag("grocery-input"),
			onDone = onAdd,
		)
		Spacer8()
		AddToRow(state, actions)
		Spacer8()
		var storeFocused by remember { mutableStateOf(false) }
		GroceryField(
			value = state.form.storeInput,
			onValueChange = actions.onStoreInput,
			look = FieldLook(placeholder = "Store (optional) — type to search ▾", label = "Store", vertical = 6.dp, textSize = 13),
			modifier = Modifier.fillMaxWidth().onFocusChanged { storeFocused = it.isFocused }.testTag("store-input"),
		)
		StoreOptionList(state.storeOptions, storeFocused, actions.onPickStore)
		state.form.suggested?.takeIf { it.isNotBlank() }?.let { store ->
			Spacer8()
			PillChip("Store Memory: $store", "Use store $store", actions.onUseSuggestion, Modifier.testTag("store-memory"))
		}
		Spacer8()
		FpPrimaryButton(onClick = onAdd, enabled = state.form.input.isNotBlank() && !state.form.adding, modifier = Modifier.fillMaxWidth()) {
			Text(if (state.form.adding) "Adding…" else "Add", fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
		}
	}
}

@Composable
private fun SearchRow(state: GroceriesUiState, actions: GroceriesActions, onOptions: () -> Unit) {
	Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
		GroceryField(
			value = state.form.search,
			onValueChange = actions.onSearch,
			look = FieldLook(placeholder = "Search items or stores…", label = "Search groceries", vertical = 6.dp, textSize = 13),
			modifier = Modifier.weight(1f).testTag("grocery-search"),
		)
		if (state.form.search.isNotEmpty()) {
			PillChip("✕", "Clear search", { actions.onSearch("") }, Modifier.testTag("clear-search"))
		} else {
			PillChip("⋯", "Grocery options", onOptions, Modifier.testTag("grocery-options"))
		}
	}
}

/** "Add to" [Family (shared)|Mine (private)] — Mine only when there is no family. */
@Composable
private fun AddToRow(state: GroceriesUiState, actions: GroceriesActions) {
	Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
		Text("Add to", fontSize = 12.sp, color = Slate.S500)
		ScopeOption("Mine (private)", state.form.addScope == GroceryListScope.MINE, "add-to-mine") {
			actions.onAddScope(GroceryListScope.MINE)
		}
		if (state.hasFamily) {
			ScopeOption("Family (shared)", state.form.addScope == GroceryListScope.FAMILY, "add-to-family") {
				actions.onAddScope(GroceryListScope.FAMILY)
			}
		}
	}
}

@Composable
private fun ScopeOption(label: String, on: Boolean, tag: String, onClick: () -> Unit) {
	Text(
		label,
		fontSize = 12.sp,
		fontWeight = FontWeight.SemiBold,
		color = if (on) Color.White else Slate.S600,
		modifier = Modifier
			.clip(FpShape.Pill)
			.background(if (on) Slate.S900 else Color.White)
			.border(1.dp, if (on) Slate.S900 else Slate.S200, FpShape.Pill)
			.semantics { selected = on }
			.clickable(role = Role.Button, onClick = onClick)
			.padding(horizontal = 10.dp, vertical = 6.dp)
			.testTag(tag),
	)
}

@Composable
private fun ErrorStrip(text: String, onDismiss: () -> Unit) {
	Row(
		horizontalArrangement = Arrangement.spacedBy(8.dp),
		verticalAlignment = Alignment.CenterVertically,
		modifier = Modifier.fillMaxWidth().clip(MaterialTheme.shapes.medium).background(Accent.Red50).padding(10.dp).testTag("grocery-error"),
	) {
		Text(text, fontSize = 13.sp, color = Accent.Red700, modifier = Modifier.weight(1f))
		Text("✕", fontSize = 13.sp, color = Accent.Red700, modifier = Modifier.clickable(role = Role.Button, onClick = onDismiss).padding(6.dp))
	}
}

@Composable
internal fun LoadError(message: String, onRetry: () -> Unit) {
	Row(
		horizontalArrangement = Arrangement.spacedBy(8.dp),
		verticalAlignment = Alignment.CenterVertically,
		modifier = Modifier.fillMaxWidth().clip(MaterialTheme.shapes.medium).background(Accent.Red50).padding(12.dp).testTag("groceries-error"),
	) {
		Text("Couldn't load your lists. $message", fontSize = 13.sp, color = Accent.Red700, modifier = Modifier.weight(1f))
		Text("Retry", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = Accent.Red700,
			modifier = Modifier.clickable(role = Role.Button, onClick = onRetry).padding(8.dp))
	}
}
