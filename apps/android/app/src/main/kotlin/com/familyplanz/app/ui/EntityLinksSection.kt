package com.familyplanz.app.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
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
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.familyplanz.app.data.ApiResult
import com.familyplanz.app.data.EntityLinkDto
import com.familyplanz.app.data.EntityLinkSource
import com.familyplanz.app.data.LinkItemKind
import com.familyplanz.app.ui.theme.Accent
import com.familyplanz.app.ui.theme.FpTheme
import com.familyplanz.app.ui.theme.Primary
import kotlinx.coroutines.launch

/** The signed-in session's link source. Null outside a signed-in shell (previews, tests), where the section draws nothing. */
val LocalEntityLinks = staticCompositionLocalOf<EntityLinkSource?> { null }

private fun kindLabel(kind: String): String = when (kind) {
	"task" -> "Task"
	"event" -> "Event"
	"bill" -> "Bill"
	"grocery_item" -> "Shopping"
	else -> kind
}

/**
 * What this Task or Event is linked to (events, shopping items, bills, tasks), each with an
 * unlink action. A Task linked to an Event also carries the "due date follows the event"
 * switch. Adding a link is done on the web for now; this section shows and edits what exists.
 * Draws nothing while the item has no links.
 */
@Composable
@Suppress("LongMethod", "CyclomaticComplexMethod")
fun EntityLinksSection(kind: LinkItemKind, id: String) {
	val source = LocalEntityLinks.current ?: return
	val scope = rememberCoroutineScope()
	var links by remember(kind, id) { mutableStateOf<List<EntityLinkDto>>(emptyList()) }
	var error by remember(kind, id) { mutableStateOf<String?>(null) }
	var busy by remember(kind, id) { mutableStateOf(false) }

	LaunchedEffect(kind, id) {
		when (val result = source.entityLinks(kind, id)) {
			is ApiResult.Ok -> links = result.value
			is ApiResult.Err -> error = result.error.message
		}
	}
	if (links.isEmpty() && error == null) return

	Column(
		modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp).testTag("entity-links"),
		verticalArrangement = Arrangement.spacedBy(4.dp),
	) {
		Text(
			"LINKED",
			fontSize = 11.sp,
			fontWeight = FontWeight.SemiBold,
			letterSpacing = 0.6.sp,
			color = FpTheme.colors.textMuted,
		)
		links.forEach { link ->
			Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
				Text(
					"${kindLabel(link.other.kind)}: ${link.other.title}",
					fontSize = 13.sp,
					color = FpTheme.colors.textStrong,
					textDecoration = if (link.other.done) TextDecoration.LineThrough else null,
					maxLines = 1,
					overflow = TextOverflow.Ellipsis,
					modifier = Modifier.weight(1f).padding(vertical = 10.dp),
				)
				if (kind == LinkItemKind.TASK && link.other.kind == "event") {
					Text(
						if (link.followDate) "Date follows: on" else "Date follows: off",
						fontSize = 12.sp,
						fontWeight = FontWeight.SemiBold,
						color = if (link.followDate) Primary.P700 else FpTheme.colors.textMuted,
						modifier = Modifier.clickable(role = Role.Switch, enabled = !busy) {
							busy = true
							scope.launch {
								when (val result = source.setLinkFollowsDate(link.id, !link.followDate)) {
									is ApiResult.Ok -> links = links.map { if (it.id == link.id) result.value else it }
									is ApiResult.Err -> error = result.error.message
								}
								busy = false
							}
						}.padding(8.dp).testTag("entity-link-follow"),
					)
				}
				Text(
					"Unlink",
					fontSize = 12.sp,
					color = Accent.Red600,
					modifier = Modifier.clickable(role = Role.Button, enabled = !busy) {
						busy = true
						scope.launch {
							when (val result = source.removeEntityLink(link.id)) {
								is ApiResult.Ok -> links = links.filter { it.id != link.id }
								is ApiResult.Err -> error = result.error.message
							}
							busy = false
						}
					}.padding(8.dp),
				)
			}
		}
		error?.let { Text(it, fontSize = 12.sp, color = Accent.Red600) }
	}
}
