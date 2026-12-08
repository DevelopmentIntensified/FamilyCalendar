package com.familyplanz.app.phonecal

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
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import java.util.Base64

class PhoneCalendarSyncTest {
	private val zone = ZoneId.of("America/Chicago")
	private val today = LocalDate.parse("2026-12-08")

	private fun ms(iso: String) = Instant.parse(iso).toEpochMilli()

	// --- import ---

	@Test
	fun `importing twice adds each phone event once`() = runBlocking {
		val phone = FakeGateway()
		phone.events += DeviceEvent(1, 10, "Dentist", ms("2026-12-09T15:00:00Z"), ms("2026-12-09T16:00:00Z"), false)
		phone.events += DeviceEvent(2, 10, "Recital", ms("2026-12-12T23:00:00Z"), ms("2026-12-13T00:30:00Z"), false)
		val server = FakeImportServer()
		val sync = PhoneCalendarSync(phone, MemorySyncMapStore(), server, { _, _ -> ApiResult.Ok(emptyList()) }, zone)

		val first = sync.importFrom(setOf(10), today, today.plusDays(60), "cal-1")
		assertEquals(SyncReport(written = 2), first)

		val second = sync.importFrom(setOf(10), today, today.plusDays(60), "cal-1")
		assertEquals(SyncReport(skipped = 2), second)
		assertEquals(2, server.written.size)
		assertEquals(1, server.previews) // nothing left to send the second time
	}

	@Test
	fun `rows the server already holds are skipped, not re-added`() = runBlocking {
		val phone = FakeGateway()
		phone.events += DeviceEvent(1, 10, "Dentist", ms("2026-12-09T15:00:00Z"), ms("2026-12-09T16:00:00Z"), false)
		val server = FakeImportServer(existing = setOf("dentist|2026-12-09T15:00:00Z"))
		val report = PhoneCalendarSync(phone, MemorySyncMapStore(), server, { _, _ -> ApiResult.Ok(emptyList()) }, zone)
			.importFrom(setOf(10), today, today.plusDays(60), "cal-1")
		assertEquals(SyncReport(skipped = 1), report)
		assertEquals(0, server.commits)
	}

	@Test
	fun `phone rows this app exported are not imported back`() = runBlocking {
		val phone = FakeGateway()
		val store = MemorySyncMapStore()
		store.recordExported(10, mapOf("fp-1" to 1L))
		phone.events += DeviceEvent(1, 10, "Soccer", ms("2026-12-09T15:00:00Z"), ms("2026-12-09T16:00:00Z"), false)
		val report = PhoneCalendarSync(phone, store, FakeImportServer(), { _, _ -> ApiResult.Ok(emptyList()) }, zone)
			.importFrom(setOf(10), today, today.plusDays(60), "cal-1")
		assertEquals(SyncReport(skipped = 1), report)
	}

	@Test
	fun `a refused preview is reported as an error`() = runBlocking {
		val phone = FakeGateway()
		phone.events += DeviceEvent(1, 10, "Dentist", ms("2026-12-09T15:00:00Z"), ms("2026-12-09T16:00:00Z"), false)
		val server = FakeImportServer(refuse = ApiError.Forbidden("That calendar is not yours to import into."))
		val report = PhoneCalendarSync(phone, MemorySyncMapStore(), server, { _, _ -> ApiResult.Ok(emptyList()) }, zone)
			.importFrom(setOf(10), today, today.plusDays(60), "cal-1")
		assertEquals(listOf("That calendar is not yours to import into."), report.errors)
		assertEquals(0, report.written)
	}

	@Test
	fun `the import reads the chosen range in the user's zone`() = runBlocking {
		val phone = FakeGateway()
		PhoneCalendarSync(phone, MemorySyncMapStore(), FakeImportServer(), { _, _ -> ApiResult.Ok(emptyList()) }, zone)
			.importFrom(setOf(10, 11), today, today.plusDays(60), "cal-1")
		assertEquals(Triple(setOf(10L, 11L), ms("2026-12-08T06:00:00Z"), ms("2027-02-07T06:00:00Z")), phone.lastQuery)
	}

	// --- export ---

	@Test
	fun `export reads in 62-day chunks, writes each event once, and re-export updates in place`() = runBlocking {
		val phone = FakeGateway()
		val asked = mutableListOf<Pair<String, String>>()
		val camp = EventDto(id = "camp", title = "Camp", start = "2026-12-20T15:00:00Z", end = "2026-12-22T15:00:00Z")
		val events = FamilyPlanzEvents { from, to ->
			asked += from to to
			val piano = EventDto(id = "piano", title = "Piano", start = "2027-01-04T22:00:00Z")
			ApiResult.Ok(listOf(camp, camp.copy(start = "2026-12-21T15:00:00Z"), piano))
		}
		val store = MemorySyncMapStore()
		val sync = PhoneCalendarSync(phone, store, FakeImportServer(), events, zone)

		val first = sync.exportTo(null, today, today.plusDays(130))
		assertEquals(SyncReport(written = 2), first)
		assertEquals(3, asked.size)
		asked.forEach { (f, t) -> assertTrue(ChronoUnit.DAYS.between(LocalDate.parse(f), LocalDate.parse(t)) <= 62) }
		assertEquals(2, phone.rows.size)
		assertTrue(phone.rows.values.all { it.first == FakeGateway.LOCAL_ID })

		val second = sync.exportTo(null, today, today.plusDays(130))
		assertEquals(SyncReport(updated = 2), second)
		assertEquals(2, phone.rows.size)
	}

	@Test
	fun `a row deleted on the phone is written again`() = runBlocking {
		val phone = FakeGateway()
		val events = FamilyPlanzEvents { _, _ -> ApiResult.Ok(listOf(EventDto(id = "e", title = "E", start = "2026-12-09T15:00:00Z"))) }
		val sync = PhoneCalendarSync(phone, MemorySyncMapStore(), FakeImportServer(), events, zone)
		sync.exportTo(20, today, today.plusDays(10))
		phone.rows.clear()
		assertEquals(SyncReport(written = 1), sync.exportTo(20, today, today.plusDays(10)))
		assertEquals(20L, phone.rows.values.single().first)
	}

	@Test
	fun `a failed read stops the export with the reason and writes nothing`() = runBlocking {
		val phone = FakeGateway()
		val events = FamilyPlanzEvents { _, _ -> ApiResult.Err(ApiError.Network("offline")) }
		val report = PhoneCalendarSync(phone, MemorySyncMapStore(), FakeImportServer(), events, zone).exportTo(null, today, today.plusDays(10))
		assertEquals(listOf("Network problem (offline)"), report.errors)
		assertTrue(phone.rows.isEmpty())
	}

	@Test
	fun `a row the phone refuses is counted as an error`() = runBlocking {
		val phone = FakeGateway(refuseInserts = true)
		val events = FamilyPlanzEvents { _, _ -> ApiResult.Ok(listOf(EventDto(id = "e", title = "Swim", start = "2026-12-09T15:00:00Z"))) }
		val report = PhoneCalendarSync(phone, MemorySyncMapStore(), FakeImportServer(), events, zone).exportTo(null, today, today.plusDays(10))
		assertEquals(listOf("Couldn't write “Swim” to the phone calendar."), report.errors)
	}
}

/** An in-memory calendar provider. */
internal class FakeGateway(private val refuseInserts: Boolean = false) : DeviceCalendarGateway {
	val events = mutableListOf<DeviceEvent>()
	/** phone event id → (calendar id, row). */
	val rows = mutableMapOf<Long, Pair<Long, PhoneEventRow>>()
	var lastQuery: Triple<Set<Long>, Long, Long>? = null
	private var nextId = 1000L

	var calendarList = listOf(DeviceCalendar(10, "Personal", "me@example.com", "com.google", true))

	override fun calendars() = calendarList

	override fun instances(calendarIds: Set<Long>, fromMillis: Long, toMillis: Long): List<DeviceEvent> {
		lastQuery = Triple(calendarIds, fromMillis, toMillis)
		return events.filter { it.calendarId in calendarIds }
	}

	override fun ensureLocalCalendar() = LOCAL_ID

	override fun existingRows(calendarId: Long, remembered: Map<String, Long>) =
		remembered.filter { (_, id) -> rows[id]?.first == calendarId }

	override fun insert(calendarId: Long, row: PhoneEventRow): Long? {
		if (refuseInserts) return null
		val id = nextId++
		rows[id] = calendarId to row
		return id
	}

	override fun update(calendarId: Long, eventId: Long, row: PhoneEventRow): Boolean {
		if (rows[eventId]?.first != calendarId) return false
		rows[eventId] = calendarId to row
		return true
	}

	companion object {
		const val LOCAL_ID = 77L
	}
}

/** The server's import flow, reduced: SUMMARY + DTSTART parsing and the title|start dedupe. */
internal class FakeImportServer(
	existing: Set<String> = emptySet(),
	private val refuse: ApiError? = null,
) : ImportSource {
	private val keys = existing.toMutableSet()
	val written = mutableListOf<ImportedEventDto>()
	var previews = 0
	var commits = 0

	override suspend fun calendars() = ApiResult.Ok(listOf(ImportCalendarDto("cal-1", "Personal Calendar")))

	override suspend fun preview(request: ImportPreviewRequest): ApiResult<ImportPreviewDto> {
		previews++
		refuse?.let { return ApiResult.Err(it) }
		val text = String(Base64.getDecoder().decode(request.files.single().contentBase64))
		val items = text.split("BEGIN:VEVENT").drop(1).mapIndexed { i, block ->
			val title = Regex("SUMMARY:(.*)\r\n").find(block)!!.groupValues[1]
			val raw = Regex("DTSTART:(\\d{8}T\\d{6}Z)").find(block)!!.groupValues[1]
			val iso = "${raw.substring(0, 4)}-${raw.substring(4, 6)}-${raw.substring(6, 8)}T" +
				"${raw.substring(9, 11)}:${raw.substring(11, 13)}:${raw.substring(13, 15)}Z"
			buildJsonObject {
				put("key", "$i")
				put("title", title)
				put("startIso", iso)
				put("duplicate", "${title.lowercase()}|$iso" in keys)
			}
		}
		val fresh = items.filter { it["duplicate"] != JsonPrimitive(true) }.map { it["key"]!!.jsonPrimitive.content }
		val preview = ImportPreviewDto(request.calendarId, items = items, duplicates = items.size - fresh.size, defaultSelection = fresh)
		return ApiResult.Ok(preview)
	}

	override suspend fun commit(request: ImportCommitRequest): ApiResult<ImportCommitDto> {
		commits++
		val rows = request.picked.map {
			val title = it["title"]!!.jsonPrimitive.content
			val start = it["startIso"]!!.jsonPrimitive.content
			keys += "${title.lowercase()}|$start"
			ImportedEventDto("fp-${written.size + 1}", title, start.replace("Z", ".000Z")).also { row -> written += row }
		}
		return ApiResult.Ok(ImportCommitDto(imported = rows.size, selected = rows.size, importedEvents = rows))
	}

	override suspend fun undo(request: ImportUndoRequest) = ApiResult.Ok(ImportUndoDto())
}
