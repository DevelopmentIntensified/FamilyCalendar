@file:Suppress("MatchingDeclarationName")

package com.familyplanz.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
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
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.familyplanz.app.ui.theme.FpTheme
import com.familyplanz.app.ui.theme.Primary
import com.familyplanz.app.ui.theme.Slate

/** One choice in [FpSearchPicker]: a stable id, the text searched and shown, and an optional muted hint. */
data class PickerItem(val id: String, val label: String, val hint: String? = null)

/** The items whose label contains [query] (case-insensitive), at most [limit]; all of them when the query is blank. */
fun filterPickerItems(items: List<PickerItem>, query: String, limit: Int = PICKER_LIMIT): List<PickerItem> {
	val needle = query.trim()
	val found = if (needle.isEmpty()) items else items.filter { it.label.contains(needle, ignoreCase = true) }
	return found.take(limit)
}

/** True when [query] names no item exactly, so a "Create" row makes sense. */
fun canCreatePickerItem(items: List<PickerItem>, query: String): Boolean {
	val needle = query.trim()
	return needle.isNotEmpty() && items.none { it.label.trim().equals(needle, ignoreCase = true) }
}

private const val PICKER_LIMIT = 8

/**
 * A type-to-search picker for a long list (replaces a giant dropdown): the box filters as
 * you type, a tap picks, and a caller that can make new items gets a "Create" row for text
 * nothing matches exactly. Layout and local text only; the caller owns what picking does.
 */
@Composable
@Suppress("LongParameterList", "LongMethod")
fun FpSearchPicker(
	items: List<PickerItem>,
	onPick: (String) -> Unit,
	modifier: Modifier = Modifier,
	placeholder: String = "Search\u2026",
	emptyText: String = "No matches",
	loading: Boolean = false,
	createLabel: ((String) -> String)? = null,
	onCreate: ((String) -> Unit)? = null,
	testTag: String = "search-picker",
) {
	var query by remember { mutableStateOf("") }
	var focused by remember { mutableStateOf(false) }
	val shown = filterPickerItems(items, query)
	val canCreate = onCreate != null && canCreatePickerItem(items, query)

	Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
		Box(
			modifier = Modifier
				.fillMaxWidth()
				.heightIn(min = 44.dp)
				.clip(RoundedCornerShape(10.dp))
				.background(Slate.S50)
				.padding(horizontal = 12.dp),
			contentAlignment = Alignment.CenterStart,
		) {
			BasicTextField(
				value = query,
				onValueChange = { query = it },
				singleLine = true,
				textStyle = TextStyle(fontSize = 14.sp, color = FpTheme.colors.textStrong),
				modifier = Modifier.fillMaxWidth().onFocusChanged { focused = it.isFocused }.testTag(testTag),
			)
			if (query.isEmpty()) Text(placeholder, fontSize = 14.sp, color = FpTheme.colors.textMuted)
		}
		if (focused || query.isNotEmpty()) {
			when {
				loading -> Text("Loading\u2026", fontSize = 13.sp, color = FpTheme.colors.textMuted)
				shown.isEmpty() && !canCreate -> Text(emptyText, fontSize = 13.sp, color = FpTheme.colors.textMuted)
			}
			shown.forEach { item ->
				Column(
					modifier = Modifier
						.fillMaxWidth()
						.clickable(role = Role.Button) {
							query = ""
							onPick(item.id)
						}
						.padding(horizontal = 4.dp, vertical = 10.dp)
						.testTag("$testTag-item-${item.id}"),
				) {
					Text(item.label, fontSize = 14.sp, color = FpTheme.colors.textStrong, maxLines = 1, overflow = TextOverflow.Ellipsis)
					item.hint?.let { Text(it, fontSize = 12.sp, color = FpTheme.colors.textMuted) }
				}
			}
			if (canCreate) {
				val text = query.trim()
				Text(
					createLabel?.invoke(text) ?: "Create \u201c$text\u201d",
					fontSize = 14.sp,
					fontWeight = FontWeight.SemiBold,
					color = Primary.P700,
					modifier = Modifier
						.fillMaxWidth()
						.clickable(role = Role.Button) {
							query = ""
							onCreate?.invoke(text)
						}
						.padding(horizontal = 4.dp, vertical = 10.dp)
						.testTag("$testTag-create"),
				)
			}
		}
	}
}
