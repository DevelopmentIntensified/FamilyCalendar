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
import com.familyplanz.app.data.ApiError
import com.familyplanz.app.data.ApiResult
import com.familyplanz.app.data.EventPeopleSource
import com.familyplanz.app.data.EventPersonDto
import com.familyplanz.app.data.LodestonePersonDto
import com.familyplanz.app.data.PersonDocumentDto
import com.familyplanz.app.ui.theme.Accent
import com.familyplanz.app.ui.theme.FpTheme
import com.familyplanz.app.ui.theme.Primary
import com.familyplanz.app.ui.theme.Slate
import kotlinx.coroutines.launch

/** The signed-in session's Lodestone people source. Null outside a signed-in shell, where the section draws nothing. */
val LocalEventPeople = staticCompositionLocalOf<EventPeopleSource?> { null }

private const val MAX_MATCHES = 6

/** People from the typed text: not already tagged, prefix matches first, at most [MAX_MATCHES]. */
internal fun pickerMatches(
	everyone: List<LodestonePersonDto>,
	tagged: List<EventPersonDto>,
	typed: String,
): List<LodestonePersonDto> {
	val taken = tagged.map { it.contactId }.toSet()
	val needle = typed.trim().lowercase()
	return everyone
		.filter { it.id !in taken && (needle.isEmpty() || it.name.lowercase().contains(needle)) }
		.sortedWith(compareBy({ if (it.name.lowercase().startsWith(needle)) 0 else 1 }, { it.name.lowercase() }))
		.take(MAX_MATCHES)
}

/**
 * The Lodestone people tagged on an event (server migration 034): tap a name for the documents
 * linked to that person in Lodestone, "Remove" to untag, "Add person" to search Lodestone.
 * Tagging sends the event to Lodestone as a date; edits and deletes follow. Draws nothing until
 * Lodestone is linked (or when the server predates it).
 */
@Composable
@Suppress("LongMethod", "CyclomaticComplexMethod")
fun EventPeopleSection(eventId: String) {
	val source = LocalEventPeople.current ?: return
	val scope = rememberCoroutineScope()
	var people by remember(eventId) { mutableStateOf<List<EventPersonDto>>(emptyList()) }
	var visible by remember(eventId) { mutableStateOf(false) }
	var everyone by remember(eventId) { mutableStateOf<List<LodestonePersonDto>?>(null) }
	var picking by remember(eventId) { mutableStateOf(false) }
	var typed by remember(eventId) { mutableStateOf("") }
	var open by remember(eventId) { mutableStateOf<String?>(null) }
	var error by remember(eventId) { mutableStateOf<String?>(null) }
	var busy by remember(eventId) { mutableStateOf(false) }

	LaunchedEffect(eventId) {
		when (val result = source.eventPeople(eventId)) {
			is ApiResult.Ok -> {
				people = result.value.people
				visible = result.value.linked != false
			}
			is ApiResult.Err -> if (result.error != ApiError.Unsupported) {
				error = result.error.message
				visible = true
			}
		}
	}
	if (!visible) return

	fun save(next: List<EventPersonDto>) {
		busy = true
		error = null
		scope.launch {
			when (val result = source.setEventPeople(eventId, next)) {
				is ApiResult.Ok -> {
					people = result.value.people
					if (result.value.synced == false) error = "Saved. Lodestone will get this at the next sync."
				}
				is ApiResult.Err -> error = result.error.message
			}
			busy = false
		}
	}

	Column(
		modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp).testTag("event-people"),
		verticalArrangement = Arrangement.spacedBy(4.dp),
	) {
		Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
			Text(
				"PEOPLE",
				fontSize = 11.sp,
				fontWeight = FontWeight.SemiBold,
				letterSpacing = 0.6.sp,
				color = FpTheme.colors.textMuted,
				modifier = Modifier.weight(1f),
			)
			if (!picking) {
				Text(
					"Add person",
					fontSize = 13.sp,
					fontWeight = FontWeight.SemiBold,
					color = Primary.P700,
					modifier = Modifier.clickable(role = Role.Button) {
						picking = true
						scope.launch {
							if (everyone == null) {
								when (val result = source.lodestonePeople()) {
									is ApiResult.Ok -> everyone = result.value
									is ApiResult.Err -> error = result.error.message
								}
							}
						}
					}.padding(8.dp).testTag("event-people-add"),
				)
			}
		}
		if (people.isEmpty() && !picking) {
			Text("Add people from Lodestone to show this event on their page.", fontSize = 13.sp, color = FpTheme.colors.textMuted)
		}
		people.forEach { person ->
			Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
				Text(
					person.name.ifBlank { person.contactId },
					fontSize = 13.sp,
					color = FpTheme.colors.textStrong,
					maxLines = 1,
					overflow = TextOverflow.Ellipsis,
					modifier = Modifier.weight(1f).clickable(role = Role.Button) {
						open = if (open == person.contactId) null else person.contactId
					}.padding(vertical = 10.dp),
				)
				Text(
					"Remove",
					fontSize = 12.sp,
					color = Accent.Red600,
					modifier = Modifier.clickable(role = Role.Button, enabled = !busy) {
						save(people.filter { it.contactId != person.contactId })
					}.padding(8.dp),
				)
			}
			if (open == person.contactId) PersonDocuments(source, person.contactId)
		}
		if (picking) {
			PeopleField(typed, "Search your Lodestone people", "event-people-search") { typed = it }
			val list = everyone
			if (list == null) {
				Text("Loading...", fontSize = 13.sp, color = FpTheme.colors.textMuted)
			} else {
				val matches = pickerMatches(list, people, typed)
				if (matches.isEmpty()) Text("No one matches.", fontSize = 13.sp, color = FpTheme.colors.textMuted)
				matches.forEach { match ->
					Text(
						match.name,
						fontSize = 13.sp,
						color = Primary.P700,
						modifier = Modifier.fillMaxWidth().clickable(role = Role.Button, enabled = !busy) {
							save(people + EventPersonDto(match.id, match.name))
							typed = ""
							picking = false
						}.padding(vertical = 10.dp),
					)
				}
			}
			Text(
				"Cancel",
				fontSize = 13.sp,
				color = FpTheme.colors.textMuted,
				modifier = Modifier.clickable(role = Role.Button) {
					picking = false
					typed = ""
				}.padding(8.dp),
			)
		}
		error?.let { Text(it, fontSize = 12.sp, color = Accent.Red600) }
	}
}

/** One person's documents (kept in Lodestone): open, remove, add by address and title. */
@Composable
@Suppress("LongMethod")
private fun PersonDocuments(source: EventPeopleSource, contactId: String) {
	val uriHandler = LocalUriHandler.current
	val scope = rememberCoroutineScope()
	var docs by remember(contactId) { mutableStateOf<List<PersonDocumentDto>?>(null) }
	var url by remember(contactId) { mutableStateOf("") }
	var title by remember(contactId) { mutableStateOf("") }
	var error by remember(contactId) { mutableStateOf<String?>(null) }
	var busy by remember(contactId) { mutableStateOf(false) }

	LaunchedEffect(contactId) {
		when (val result = source.personDocuments(contactId)) {
			is ApiResult.Ok -> docs = result.value
			is ApiResult.Err -> {
				docs = emptyList()
				error = result.error.message
			}
		}
	}

	Column(
		modifier = Modifier.fillMaxWidth().padding(start = 12.dp, bottom = 6.dp).testTag("person-documents"),
		verticalArrangement = Arrangement.spacedBy(4.dp),
	) {
		val list = docs
		if (list == null) Text("Loading...", fontSize = 12.sp, color = FpTheme.colors.textMuted)
		if (list != null && list.isEmpty()) Text("No documents linked.", fontSize = 12.sp, color = FpTheme.colors.textMuted)
		list?.forEach { doc ->
			Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
				Text(
					doc.title.ifBlank { doc.url },
					fontSize = 13.sp,
					color = Primary.P700,
					textDecoration = TextDecoration.Underline,
					maxLines = 1,
					overflow = TextOverflow.Ellipsis,
					modifier = Modifier.weight(1f).clickable(role = Role.Button) {
						runCatching { uriHandler.openUri(doc.url) }
					}.padding(vertical = 8.dp),
				)
				Text(
					"Remove",
					fontSize = 12.sp,
					color = Accent.Red600,
					modifier = Modifier.clickable(role = Role.Button, enabled = !busy) {
						busy = true
						scope.launch {
							when (val result = source.removePersonDocument(contactId, doc.id)) {
								is ApiResult.Ok -> docs = result.value
								is ApiResult.Err -> error = result.error.message
							}
							busy = false
						}
					}.padding(8.dp),
				)
			}
		}
		PeopleField(url, "https://files.example.com/lease.pdf", "person-document-url") { url = it }
		PeopleField(title, "Title (optional)", "person-document-title") { title = it }
		Text(
			if (busy) "Adding..." else "Add document",
			fontSize = 13.sp,
			fontWeight = FontWeight.SemiBold,
			color = Primary.P700,
			modifier = Modifier.clickable(role = Role.Button, enabled = !busy && url.isNotBlank()) {
				busy = true
				error = null
				scope.launch {
					when (val result = source.addPersonDocument(contactId, title, url)) {
						is ApiResult.Ok -> {
							docs = result.value
							url = ""
							title = ""
						}
						is ApiResult.Err -> error = result.error.message
					}
					busy = false
				}
			}.padding(8.dp).testTag("person-document-save"),
		)
		error?.let { Text(it, fontSize = 12.sp, color = Accent.Red600) }
	}
}

@Composable
private fun PeopleField(value: String, hint: String, tag: String, onChange: (String) -> Unit) {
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
