package com.familyplanz.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.familyplanz.app.data.ApiResult
import com.familyplanz.app.data.DocumentLinkDto
import com.familyplanz.app.data.DocumentLinkKind
import com.familyplanz.app.data.DocumentLinkSource
import com.familyplanz.app.ui.theme.Accent
import com.familyplanz.app.ui.theme.FpTheme
import com.familyplanz.app.ui.theme.Primary
import com.familyplanz.app.ui.theme.Slate
import kotlinx.coroutines.launch

/**
 * The signed-in session's document-link source. Null outside a signed-in shell
 * (previews, tests), where [DocumentLinksSection] draws nothing.
 */
val LocalDocumentLinks = staticCompositionLocalOf<DocumentLinkSource?> { null }

/**
 * Plain document links on an event or a task: each opens in the browser, and a
 * link can be added (address + optional title) or removed. Only the address is
 * stored on the server; nothing is downloaded here.
 */
@Composable
@Suppress("LongMethod", "CyclomaticComplexMethod")
fun DocumentLinksSection(kind: DocumentLinkKind, id: String) {
	val source = LocalDocumentLinks.current ?: return
	val uriHandler = LocalUriHandler.current
	val scope = rememberCoroutineScope()
	var links by remember(kind, id) { mutableStateOf<List<DocumentLinkDto>>(emptyList()) }
	var loaded by remember(kind, id) { mutableStateOf(false) }
	var adding by remember(kind, id) { mutableStateOf(false) }
	var url by remember(kind, id) { mutableStateOf("") }
	var title by remember(kind, id) { mutableStateOf("") }
	var error by remember(kind, id) { mutableStateOf<String?>(null) }
	var busy by remember(kind, id) { mutableStateOf(false) }
	var connected by remember { mutableStateOf(false) }
	var picking by remember(kind, id) { mutableStateOf(false) }

	LaunchedEffect(Unit) {
		// Nextcloud is optional: the picker shows only once the website has connected it.
		connected = (source.nextcloudConnected() as? ApiResult.Ok)?.value == true
	}

	LaunchedEffect(kind, id) {
		when (val result = source.documentLinks(kind, id)) {
			is ApiResult.Ok -> links = result.value
			is ApiResult.Err -> error = result.error.message
		}
		loaded = true
	}

	Column(
		modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp).testTag("document-links"),
		verticalArrangement = Arrangement.spacedBy(4.dp),
	) {
		DocumentsHeader(
			adding = adding,
			onAdd = { adding = true },
			onPick = if (connected) ({ picking = !picking }) else null,
		)
		if (picking) {
			NextcloudPicker(
				source = source,
				onCancel = { picking = false },
				onPick = { entry ->
					picking = false
					busy = true
					scope.launch {
						when (val result = source.addDocumentLink(kind, id, entry.url, entry.name)) {
							is ApiResult.Ok -> links = links + result.value
							is ApiResult.Err -> error = result.error.message
						}
						busy = false
					}
				},
			)
		}
		if (loaded && links.isEmpty() && !adding) {
			Text("No documents linked.", fontSize = 13.sp, color = FpTheme.colors.textMuted)
		}
		links.forEach { link ->
			DocumentLinkRow(
				link = link,
				removeEnabled = !busy,
				onOpen = { runCatching { uriHandler.openUri(link.url) } },
				onRemove = {
					busy = true
					scope.launch {
						when (val result = source.removeDocumentLink(kind, id, link.id)) {
							is ApiResult.Ok -> links = links.filter { it.id != link.id }
							is ApiResult.Err -> error = result.error.message
						}
						busy = false
					}
				},
			)
		}
		if (adding) {
			LinkField(url, "https://files.example.com/lease.pdf", "document-url") { url = it }
			LinkField(title, "Title (optional)", "document-title") { title = it }
			AddLinkActions(
				busy = busy,
				canSave = url.isNotBlank(),
				onSave = {
					busy = true
					error = null
					scope.launch {
						when (val result = source.addDocumentLink(kind, id, url, title)) {
							is ApiResult.Ok -> {
								links = links + result.value
								url = ""
								title = ""
								adding = false
							}
							is ApiResult.Err -> error = result.error.message
						}
						busy = false
					}
				},
				onCancel = {
					adding = false
					error = null
				},
			)
		}
		error?.let { Text(it, fontSize = 12.sp, color = Accent.Red600) }
	}
}

@Composable
private fun DocumentsHeader(adding: Boolean, onAdd: () -> Unit, onPick: (() -> Unit)?) {
	Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
		Text(
			"DOCUMENTS",
			fontSize = 11.sp,
			fontWeight = FontWeight.SemiBold,
			letterSpacing = 0.6.sp,
			color = FpTheme.colors.textMuted,
			modifier = Modifier.weight(1f),
		)
		if (!adding && onPick != null) {
			Text(
				"From Nextcloud",
				fontSize = 13.sp,
				fontWeight = FontWeight.SemiBold,
				color = Primary.P700,
				modifier = Modifier.clickable(role = Role.Button, onClick = onPick).padding(8.dp)
					.testTag("document-nextcloud"),
			)
		}
		if (!adding) {
			Text(
				"Add link",
				fontSize = 13.sp,
				fontWeight = FontWeight.SemiBold,
				color = Primary.P700,
				modifier = Modifier.clickable(role = Role.Button, onClick = onAdd).padding(8.dp).testTag("document-add"),
			)
		}
	}
}

@Composable
private fun DocumentLinkRow(link: DocumentLinkDto, removeEnabled: Boolean, onOpen: () -> Unit, onRemove: () -> Unit) {
	Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
		Text(
			link.title.ifBlank { link.url },
			fontSize = 13.sp,
			color = Primary.P700,
			textDecoration = TextDecoration.Underline,
			maxLines = 1,
			overflow = TextOverflow.Ellipsis,
			modifier = Modifier.weight(1f).clickable(role = Role.Button, onClick = onOpen).padding(vertical = 10.dp),
		)
		Text(
			"Remove",
			fontSize = 12.sp,
			color = Accent.Red600,
			modifier = Modifier.clickable(role = Role.Button, enabled = removeEnabled, onClick = onRemove).padding(8.dp),
		)
	}
}

@Composable
private fun AddLinkActions(busy: Boolean, canSave: Boolean, onSave: () -> Unit, onCancel: () -> Unit) {
	Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
		Text(
			if (busy) "Adding..." else "Add",
			fontSize = 13.sp,
			fontWeight = FontWeight.SemiBold,
			color = Primary.P700,
			modifier = Modifier.clickable(role = Role.Button, enabled = !busy && canSave, onClick = onSave)
				.padding(8.dp).testTag("document-save"),
		)
		Text(
			"Cancel",
			fontSize = 13.sp,
			color = FpTheme.colors.textMuted,
			modifier = Modifier.clickable(role = Role.Button, onClick = onCancel).padding(8.dp),
		)
	}
}

@Composable
private fun LinkField(value: String, hint: String, tag: String, onChange: (String) -> Unit) {
	Row(
		modifier = Modifier
			.fillMaxWidth()
			.heightIn(min = 44.dp)
			.clip(RoundedCornerShape(10.dp))
			.background(Slate.S50)
			.padding(horizontal = 12.dp),
		verticalAlignment = Alignment.CenterVertically,
	) {
		Box(modifier = Modifier.weight(1f)) {
			BasicTextField(
				value = value,
				onValueChange = onChange,
				singleLine = true,
				textStyle = TextStyle(fontSize = 13.sp, color = FpTheme.colors.textStrong),
				modifier = Modifier.fillMaxWidth().testTag(tag),
			)
			if (value.isEmpty()) Text(hint, fontSize = 13.sp, color = FpTheme.colors.textMuted)
		}
	}
}
