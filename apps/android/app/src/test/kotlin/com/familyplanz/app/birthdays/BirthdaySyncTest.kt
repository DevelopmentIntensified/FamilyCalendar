package com.familyplanz.app.birthdays

import com.familyplanz.app.data.ApiError
import com.familyplanz.app.data.ApiResult
import com.familyplanz.app.data.EventDto
import com.familyplanz.app.data.ImportCalendarDto
import com.familyplanz.app.data.ImportCommitDto
import com.familyplanz.app.data.ImportCommitRequest
import com.familyplanz.app.data.ImportPreviewDto
import com.familyplanz.app.data.ImportPreviewRequest
import com.familyplanz.app.data.ImportSource
import com.familyplanz.app.data.ImportUndoDto
import com.familyplanz.app.data.ImportUndoRequest
import com.familyplanz.app.data.ImportedEventDto
import com.familyplanz.app.phonecal.FamilyPlanzEvents
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.LocalDate
import java.util.Base64

class BirthdaySyncTest {
	private val today = LocalDate.parse("2026-12-13")

	private class FakeContacts(vararg people: PhoneContact) : ContactsGateway {
		val list = people.toMutableList()
		val added = mutableListOf<Pair<Long, Birthday>>()

		override fun contacts() = list.toList()

		override fun addBirthday(rawContactId: Long, birthday: Birthday): Boolean {
			added += rawContactId to birthday
			val i = list.indexOfFirst { it.rawContactId == rawContactId }
			list[i] = list[i].copy(birthday = birthday)
			return true
		}
	}

	/** A server holding events (the ranged read) that grows as imports commit. */
	private class FakeServer(
		val events: MutableList<EventDto> = mutableListOf(),
		val refuse: ApiError? = null,
	) : ImportSource, FamilyPlanzEvents {
		var reads = 0
		var commits = 0

		override suspend fun range(from: String, to: String): ApiResult<List<EventDto>> {
			reads++
			refuse?.let { return ApiResult.Err(it) }
			return ApiResult.Ok(events.filter { it.date!! in from..to })
		}

		override suspend fun calendars() = ApiResult.Ok(listOf(ImportCalendarDto("cal-1", "Personal Calendar")))

		override suspend fun preview(request: ImportPreviewRequest): ApiResult<ImportPreviewDto> {
			val text = String(Base64.getDecoder().decode(request.files.single().contentBase64))
			val items = text.split("BEGIN:VEVENT").drop(1).mapIndexed { i, block ->
				val title = Regex("SUMMARY:(.*)\r\n").find(block)!!.groupValues[1]
				val day = Regex("DTSTART;VALUE=DATE:(\\d{8})").find(block)!!.groupValues[1]
				buildJsonObject {
					put("key", "$i")
					put("title", title)
					put("day", day)
				}
			}
			val selection = items.map { it["key"]!!.jsonPrimitive.content }
			return ApiResult.Ok(ImportPreviewDto(request.calendarId, items = items, defaultSelection = selection))
		}

		override suspend fun commit(request: ImportCommitRequest): ApiResult<ImportCommitDto> {
			commits++
			val rows = request.picked.mapIndexed { i, item ->
				val title = item["title"]!!.jsonPrimitive.content
				val day = item["day"]!!.jsonPrimitive.content
				val id = "fp-$commits-$i"
				val thisYear = "2027-${day.substring(4, 6)}-${day.substring(6, 8)}"
				events += EventDto(id = "$id~x", title = title, start = "${thisYear}T00:00:00.000Z", allDay = true, date = thisYear,
					masterId = id, recurrenceFrequency = "yearly")
				ImportedEventDto(id, title, "${day}T00:00:00.000Z")
			}
			return ApiResult.Ok(ImportCommitDto(imported = rows.size, selected = rows.size, importedEvents = rows))
		}

		override suspend fun undo(request: ImportUndoRequest) = ApiResult.Ok(ImportUndoDto())
	}

	private fun sync(contacts: ContactsGateway, server: FakeServer, store: BirthdaySyncStore = MemoryBirthdaySyncStore()) =
		BirthdaySync(contacts, store, server, server, today = { today })

	@Test
	fun `import adds each contact birthday once, and export then adds nothing back`() = runBlocking {
		val contacts = FakeContacts(
			PhoneContact(1, "lk1", "Sam Lee", 10, Birthday(3, 14, 1985)),
			PhoneContact(2, "lk2", "Ana", 20, null),
		)
		val server = FakeServer()
		val store = MemoryBirthdaySyncStore()
		val s = sync(contacts, server, store)

		assertEquals(BirthdayReport(written = 1), s.importInto("cal-1"))
		assertEquals(BirthdayReport(skipped = 1), s.importInto("cal-1"))
		assertEquals(1, server.commits)
		assertEquals(mapOf("lk1" to "fp-1-0"), store.imported())

		val back = s.exportToContacts()
		assertEquals(BirthdayReport(skipped = 1), back)
		assertEquals(emptyList<Pair<Long, Birthday>>(), contacts.added)
	}

	@Test
	fun `export adds a FamilyPlanz birthday to the contact of that name, once`() = runBlocking {
		val contacts = FakeContacts(PhoneContact(2, "lk2", "Ana", 20, null))
		val server = FakeServer(
			mutableListOf(
				EventDto(id = "m9~a", title = "Ana's birthday", start = "2027-07-01T00:00:00.000Z", allDay = true,
					date = "2027-07-01", masterId = "m9", recurrenceFrequency = "yearly"),
				EventDto(id = "m8~a", title = "Bo's birthday", start = "2027-02-01T00:00:00.000Z", allDay = true,
					date = "2027-02-01", masterId = "m8", recurrenceFrequency = "yearly"),
			),
		)
		val s = sync(contacts, server)

		val first = s.exportToContacts()
		assertEquals(1, first.written)
		assertEquals(listOf("Bo"), first.unmatched)
		assertEquals(listOf(20L to Birthday(7, 1)), contacts.added)

		val second = s.exportToContacts()
		assertEquals(0, second.written)
		assertEquals(1, second.skipped)
		// a year read in 62-day chunks
		assertEquals(12, server.reads)
	}

	@Test
	fun `a refused events read is reported and nothing is written`() = runBlocking {
		val contacts = FakeContacts(PhoneContact(1, "lk1", "Sam", 10, Birthday(1, 1)))
		val server = FakeServer(refuse = ApiError.Forbidden("Sign in again."))
		val report = sync(contacts, server).importInto("cal-1")
		assertEquals(BirthdayReport(errors = listOf("Sign in again.")), report)
		assertEquals(0, server.commits)
	}

	@Test
	fun `result lines read plainly`() {
		val r = BirthdayCopy.result(BirthdayDirection.EXPORT, BirthdayReport(written = 2, skipped = 1, unmatched = listOf("Bo", "Cy")))
		assertEquals("Added 2 birthdays to your contacts · 1 already there · 2 with no matching contact.", r.line)
		assertEquals(listOf("No contact named Bo, Cy"), r.details)
		assertEquals("None of your contacts has a birthday saved.", BirthdayCopy.result(BirthdayDirection.IMPORT, BirthdayReport()).line)
	}
}
