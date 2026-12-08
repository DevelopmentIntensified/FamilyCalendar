package com.familyplanz.app.phonecal

import com.familyplanz.app.data.ImportedEventDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

class ImportPlannerTest {
	private fun ms(iso: String) = Instant.parse(iso).toEpochMilli()

	private fun dev(id: Long, title: String, start: String, end: String = start, allDay: Boolean = false, calendarId: Long = 1) =
		DeviceEvent(eventId = id, calendarId = calendarId, title = title, startMillis = ms(start), endMillis = ms(end), allDay = allDay)

	@Test
	fun `the device key is the event id plus the instance start, so each occurrence is distinct`() {
		val a = dev(7, "Piano", "2026-01-05T16:00:00Z")
		val b = dev(7, "Piano", "2026-01-12T16:00:00Z")
		assertTrue(a.key != b.key)
		assertEquals("7@${ms("2026-01-05T16:00:00Z")}", a.key)
	}

	@Test
	fun `a first import sends everything`() {
		val events = listOf(dev(1, "A", "2026-12-08T10:00:00Z"), dev(2, "B", "2026-12-09T10:00:00Z"))
		val plan = ImportPlanner.plan(events, imported = emptySet(), exportedEventIds = emptySet())
		assertEquals(events, plan.toSend)
		assertEquals(0, plan.skipped)
	}

	@Test
	fun `a repeated import skips what the mapping already holds`() {
		val a = dev(1, "A", "2026-12-08T10:00:00Z")
		val b = dev(2, "B", "2026-12-09T10:00:00Z")
		val plan = ImportPlanner.plan(listOf(a, b), imported = setOf(a.key), exportedEventIds = emptySet())
		assertEquals(listOf(b), plan.toSend)
		assertEquals(1, plan.alreadyImported)
		assertEquals(1, plan.skipped)
	}

	@Test
	fun `rows this app exported to the phone never come back as imports`() {
		val ours = dev(99, "Soccer", "2026-12-08T10:00:00Z")
		val plan = ImportPlanner.plan(listOf(ours), imported = emptySet(), exportedEventIds = setOf(99L))
		assertTrue(plan.toSend.isEmpty())
		assertEquals(1, plan.fromFamilyPlanz)
	}

	@Test
	fun `the same title and start in two phone calendars is sent once (case and spaces ignored)`() {
		val a = dev(1, "Dentist", "2026-12-08T10:00:00Z", calendarId = 1)
		val b = dev(2, "  dentist ", "2026-12-08T10:00:00Z", calendarId = 2)
		val plan = ImportPlanner.plan(listOf(a, b), imported = emptySet(), exportedEventIds = emptySet())
		assertEquals(listOf(a), plan.toSend)
		assertEquals(1, plan.duplicates)
	}

	@Test
	fun `committed rows are matched back to their device keys by title and start`() {
		val a = dev(1, "Dentist", "2026-12-08T10:00:00Z")
		val b = dev(2, "Holiday", "2026-12-24T00:00:00Z", "2026-12-25T00:00:00Z", allDay = true)
		val c = dev(3, "Not written", "2026-12-26T10:00:00Z")
		val committed = listOf(
			ImportedEventDto(id = "fp-a", title = "Dentist", startIso = "2026-12-08T10:00:00.000Z"),
			ImportedEventDto(id = "fp-b", title = "Holiday", startIso = "2026-12-24T00:00:00.000Z"),
		)
		assertEquals(mapOf(a.key to "fp-a", b.key to "fp-b"), ImportPlanner.matchCommitted(listOf(a, b, c), committed))
	}

	@Test
	fun `an unreadable committed start is ignored, not a crash`() {
		val a = dev(1, "A", "2026-12-08T10:00:00Z")
		assertEquals(emptyMap<String, String>(), ImportPlanner.matchCommitted(listOf(a), listOf(ImportedEventDto("x", "A", "later"))))
	}

	@Test
	fun `batches respect the server's 500 row cap`() {
		val many = (1..1201).map { dev(it.toLong(), "E$it", "2026-12-08T10:00:00Z") }
		val batches = ImportPlanner.batches(many)
		assertEquals(listOf(400, 400, 400, 1), batches.map { it.size })
		assertFalse(batches.any { it.size > 500 })
	}
}
