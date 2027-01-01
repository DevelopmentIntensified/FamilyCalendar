package com.familyplanz.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.familyplanz.app.data.ApiResult
import com.familyplanz.app.data.EntityLinkDto
import com.familyplanz.app.data.EntityLinkSource
import com.familyplanz.app.data.LinkCandidate
import com.familyplanz.app.data.LinkItemKind
import com.familyplanz.app.ui.theme.Accent
import com.familyplanz.app.ui.theme.FpTheme
import com.familyplanz.app.ui.theme.Primary
import com.familyplanz.app.ui.theme.Slate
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
 * unlink action, and a "Link…" picker to add one (a Task offers Events and shopping items;
 * an Event or shopping item offers Tasks). A Task linked to an Event also carries the
 * "due date follows the event" switch.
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
	var picking by remember(kind, id) { mutableStateOf(false) }
	var pickKind by remember(kind, id) { mutableStateOf(pickerKinds(kind).first()) }
	var candidates by remember(kind, id) { mutableStateOf<List<LinkCandidate>>(emptyList()) }
	var query by remember(kind, id) { mutableStateOf("") }

	LaunchedEffect(picking, pickKind) {
		if (!picking) return@LaunchedEffect
		candidates = emptyList()
		when (val result = source.linkCandidates(pickKind)) {
			is ApiResult.Ok -> candidates = result.value
			is ApiResult.Err -> error = result.error.message
		}
	}

	Column(
		modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp).testTag("entity-links"),
		verticalArrangement = Arrangement.spacedBy(4.dp),
	) {
		Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
			Text(
				"LINKED",
				fontSize = 11.sp,
				fontWeight = FontWeight.SemiBold,
				letterSpacing = 0.6.sp,
				color = FpTheme.colors.textMuted,
				modifier = Modifier.weight(1f),
			)
			if (!picking) {
				Text(
					"Link\u2026",
					fontSize = 13.sp,
					fontWeight = FontWeight.SemiBold,
					color = Primary.P700,
					modifier = Modifier.clickable(role = Role.Button) { picking = true }.padding(8.dp).testTag("entity-link-add"),
				)
			}
		}
		if (links.isEmpty() && !picking) {
			Text("Nothing linked yet.", fontSize = 13.sp, color = FpTheme.colors.textMuted)
		}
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
		if (picking) {
			val kinds = pickerKinds(kind)
			if (kinds.size > 1) {
				Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
					kinds.forEach { option ->
						Text(
							kindLabel(option.wire),
							fontSize = 13.sp,
							fontWeight = if (option == pickKind) FontWeight.Bold else FontWeight.Normal,
							color = if (option == pickKind) Primary.P700 else FpTheme.colors.textMuted,
							modifier = Modifier.clickable(role = Role.Tab) { pickKind = option }.padding(8.dp),
						)
					}
				}
			}
			FilterField(query) { query = it }
			val taken = links.filter { it.other.kind == pickKind.wire }.map { it.other.id }.toSet()
			candidates
				.filter { it.id !in taken && it.title.contains(query.trim(), ignoreCase = true) }
				.take(MAX_SHOWN)
				.forEach { candidate ->
					Text(
						candidate.title + (candidate.hint?.let { " ($it)" } ?: ""),
						fontSize = 13.sp,
						color = FpTheme.colors.textStrong,
						maxLines = 1,
						overflow = TextOverflow.Ellipsis,
						modifier = Modifier.fillMaxWidth().clickable(role = Role.Button, enabled = !busy) {
							busy = true
							error = null
							scope.launch {
								val result = if (kind == LinkItemKind.TASK) {
									source.addEntityLink(kind, id, pickKind, candidate.id)
								} else {
									source.addEntityLink(pickKind, candidate.id, kind, id)
								}
								when (result) {
									is ApiResult.Ok -> {
										// Re-read: the answer is the OTHER end as seen from the new item, not from here.
										(source.entityLinks(kind, id) as? ApiResult.Ok)?.let { links = it.value }
										picking = false
										query = ""
									}
									is ApiResult.Err -> error = result.error.message
								}
								busy = false
							}
						}.padding(vertical = 10.dp).testTag("entity-link-candidate"),
					)
				}
			Text(
				"Done",
				fontSize = 13.sp,
				color = FpTheme.colors.textMuted,
				modifier = Modifier.clickable(role = Role.Button) {
					picking = false
					query = ""
				}.padding(8.dp),
			)
		}
		error?.let { Text(it, fontSize = 12.sp, color = Accent.Red600) }
	}
}

private const val MAX_SHOWN = 12

/** What the picker offers from an item of [kind]: a Task links to Events and shopping; everything else links to Tasks. */
private fun pickerKinds(kind: LinkItemKind): List<LinkItemKind> =
	if (kind == LinkItemKind.TASK) listOf(LinkItemKind.EVENT, LinkItemKind.GROCERY_ITEM, LinkItemKind.BILL) else listOf(LinkItemKind.TASK)

@Composable
private fun FilterField(value: String, onChange: (String) -> Unit) {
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
				modifier = Modifier.fillMaxWidth().testTag("entity-link-filter"),
			)
			if (value.isEmpty()) Text("Search", fontSize = 13.sp, color = FpTheme.colors.textMuted)
		}
	}
}
