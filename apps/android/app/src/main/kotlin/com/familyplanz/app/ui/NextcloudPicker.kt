package com.familyplanz.app.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.TextStyle
import com.familyplanz.app.ui.theme.Slate
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.familyplanz.app.data.ApiResult
import com.familyplanz.app.data.DocumentLinkSource
import com.familyplanz.app.data.NextcloudEntryDto
import com.familyplanz.app.data.NextcloudFolderDto
import com.familyplanz.app.ui.theme.Accent
import com.familyplanz.app.ui.theme.FpTheme
import com.familyplanz.app.ui.theme.Primary

/**
 * Browse the connected Nextcloud one folder at a time and choose a file, or
 * "Link folder" for a folder. Connecting is done on the website; this only reads.
 */
@Composable
fun NextcloudPicker(source: DocumentLinkSource, onCancel: () -> Unit, onPick: (NextcloudEntryDto) -> Unit) {
	var path by remember { mutableStateOf("") }
	var folder by remember { mutableStateOf<NextcloudFolderDto?>(null) }
	var error by remember { mutableStateOf<String?>(null) }
	var filter by remember(path) { mutableStateOf("") }

	LaunchedEffect(path) {
		when (val result = source.browseNextcloud(path)) {
			is ApiResult.Ok -> {
				folder = result.value
				error = null
			}
			is ApiResult.Err -> error = result.error.message
		}
	}

	Column(modifier = Modifier.fillMaxWidth().testTag("nextcloud-picker"), verticalArrangement = Arrangement.spacedBy(2.dp)) {
		PickerHeader(path = folder?.path.orEmpty(), parent = folder?.parent, onUp = { folder?.parent?.let { path = it } }, onClose = onCancel)
		error?.let { Text(it, fontSize = 12.sp, color = Accent.Red600) }
		val all = folder?.entries.orEmpty()
		val entries = all.filter { it.name.contains(filter.trim(), ignoreCase = true) }
		if (all.size > SEARCH_FROM) FolderFilter(filter) { filter = it }
		if (folder != null && all.isEmpty()) {
			Text("Nothing in this folder.", fontSize = 13.sp, color = FpTheme.colors.textMuted)
		} else if (all.isNotEmpty() && entries.isEmpty()) {
			Text("No file or folder matches \u201c${filter.trim()}\u201d.", fontSize = 13.sp, color = FpTheme.colors.textMuted)
		}
		Column(modifier = Modifier.heightIn(max = 260.dp).verticalScroll(rememberScrollState())) {
			entries.forEach { entry -> PickerRow(entry, onOpen = { path = entry.path }, onPick = { onPick(entry) }) }
		}
	}
}

@Composable
private fun PickerHeader(path: String, parent: String?, onUp: () -> Unit, onClose: () -> Unit) {
	Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
		Text(
			if (path.isEmpty()) "Nextcloud" else "Nextcloud: $path",
			fontSize = 13.sp,
			fontWeight = FontWeight.SemiBold,
			maxLines = 1,
			overflow = TextOverflow.Ellipsis,
			color = FpTheme.colors.textStrong,
			modifier = Modifier.weight(1f),
		)
		if (parent != null) {
			Text("Up", fontSize = 13.sp, color = Primary.P700, modifier = Modifier.clickable(role = Role.Button, onClick = onUp).padding(8.dp))
		}
		Text(
			"Close",
			fontSize = 13.sp,
			color = FpTheme.colors.textMuted,
			modifier = Modifier.clickable(role = Role.Button, onClick = onClose).padding(8.dp),
		)
	}
}

@Composable
private fun PickerRow(entry: NextcloudEntryDto, onOpen: () -> Unit, onPick: () -> Unit) {
	Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
		Text(
			entry.name,
			fontSize = 13.sp,
			color = FpTheme.colors.textStrong,
			maxLines = 1,
			overflow = TextOverflow.Ellipsis,
			modifier = Modifier.weight(1f)
				.clickable(role = Role.Button, onClick = if (entry.folder) onOpen else onPick)
				.padding(vertical = 10.dp),
		)
		if (entry.folder) {
			Text(
				"Link folder",
				fontSize = 12.sp,
				color = Primary.P700,
				modifier = Modifier.clickable(role = Role.Button, onClick = onPick).padding(8.dp),
			)
		}
	}
}

private const val SEARCH_FROM = 6

@Composable
private fun FolderFilter(value: String, onChange: (String) -> Unit) {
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
			value = value,
			onValueChange = onChange,
			singleLine = true,
			textStyle = TextStyle(fontSize = 13.sp, color = FpTheme.colors.textStrong),
			modifier = Modifier.fillMaxWidth().testTag("nextcloud-filter"),
		)
		if (value.isEmpty()) Text("Search this folder\u2026", fontSize = 13.sp, color = FpTheme.colors.textMuted)
	}
}
