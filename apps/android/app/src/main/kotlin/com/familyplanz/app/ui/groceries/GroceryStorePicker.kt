package com.familyplanz.app.ui.groceries

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.familyplanz.app.ui.theme.Primary
import com.familyplanz.app.ui.theme.Slate

/**
 * The store field's option list (web `GroceryStorePicker.svelte`): the
 * family's previously used stores matching the segment being typed, then
 * "Add “<typed>”" for a new shop. Shown while its field has focus; a tap
 * picks (the caller writes it into the comma list with [storeInputWith]).
 */
@Composable
fun StoreOptionList(options: StoreOptions, visible: Boolean, onPick: (String) -> Unit, modifier: Modifier = Modifier) {
	val choices = options.matches.map { it to it } + listOfNotNull(options.add?.let { it to "Add “$it”" })
	if (!visible || choices.isEmpty()) return
	Column(
		modifier
			.fillMaxWidth()
			.padding(top = 4.dp)
			.clip(MaterialTheme.shapes.small)
			.background(Color.White)
			.border(1.dp, Slate.S200, MaterialTheme.shapes.small)
			.testTag("store-options"),
	) {
		choices.forEach { (store, text) ->
			val isAdd = text != store
			Text(
				text,
				fontSize = 14.sp,
				fontWeight = if (isAdd) FontWeight.SemiBold else FontWeight.Normal,
				color = if (isAdd) Primary.P600 else Slate.S700,
				modifier = Modifier
					.fillMaxWidth()
					.heightIn(min = 40.dp)
					.semantics { contentDescription = if (isAdd) "Add store $store" else "Pick store $store" }
					.clickable(role = Role.Button) { onPick(store) }
					.padding(horizontal = 12.dp, vertical = 10.dp)
					.testTag(if (isAdd) "store-option-add" else "store-option"),
			)
		}
	}
}
