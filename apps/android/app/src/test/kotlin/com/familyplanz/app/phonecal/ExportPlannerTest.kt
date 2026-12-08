package com.familyplanz.app.phonecal

import com.familyplanz.app.data.EventDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import java.time.ZoneId

class ExportPlannerTest {
	private val chicago = ZoneId.of("America/Chicago")
	private val berlin = ZoneId.of("Europe/Berlin")

	private fun ms(iso: String) = Instant.parse(iso).toEpochMilli()

	@Test
	fun `a timed event maps title, instants, location and notes in the user's zone`() {
		val dto = EventDto(
			id = "e1", title = "Soccer", start = "2026-12-08T15:00:00.000Z", end = "2026-12-08T16:30:00.000Z",
			location = "Field 3", description = "Bring water",
		)
		val row = ExportMapper.toRow(dto, chicago)!!
		val expected = PhoneEventRow(
			"e1", "Soccer", ms("2026-12-08T15:00:00Z"), ms("2026-12-08T16:30:00Z"), false, "Field 3", "Bring water", "America/Chicago",
		)
		assertEquals(expected, row)
	}

	@Test
	fun `a timed event without an end runs an hour`() {
		val row = ExportMapper.toRow(EventDto(id = "e", title = "Call", start = "2026-12-08T15:00:00Z"), chicago)!!
		assertEquals(ms("2026-12-08T16:00:00Z"), row.endMillis)
	}

	@Test
	fun `an end before the start is treated as no end`() {
		val row = ExportMapper.toRow(EventDto(id = "e", title = "Bad", start = "2026-12-08T15:00:00Z", end = "2026-12-08T14:00:00Z"), chicago)!!
		assertEquals(ms("2026-12-08T16:00:00Z"), row.endMillis)
	}

	@Test
	fun `an all-day event created at local midnight lands on that day in UTC with an exclusive end`() {
		// Berlin midnight on Dec 8 is 23:00Z on Dec 7.
		val row = ExportMapper.toRow(EventDto(id = "a", title = "Holiday", start = "2026-12-07T23:00:00.000Z", allDay = true), berlin)!!
		assertTrue(row.allDay)
		assertEquals("UTC", row.timeZone)
		assertEquals(ms("2026-12-08T00:00:00Z"), row.startMillis)
		assertEquals(ms("2026-12-09T00:00:00Z"), row.endMillis)
	}

	@Test
	fun `an imported all-day event (UTC midnight, inclusive end-of-day) keeps its days in a western zone`() {
		val dto = EventDto(id = "a", title = "Trip", start = "2026-12-08T00:00:00.000Z", end = "2026-12-10T23:59:59.999Z", allDay = true)
		val row = ExportMapper.toRow(dto, chicago)!!
		assertEquals(ms("2026-12-08T00:00:00Z"), row.startMillis)
		assertEquals(ms("2026-12-11T00:00:00Z"), row.endMillis)
	}

	@Test
	fun `a multi-day all-day event from the form (end = last day's local midnight) ends after the last day`() {
		val dto = EventDto(id = "a", title = "Camp", start = "2026-07-01T05:00:00.000Z", end = "2026-07-03T05:00:00.000Z", allDay = true)
		val row = ExportMapper.toRow(dto, chicago)!!
		assertEquals(ms("2026-07-01T00:00:00Z"), row.startMillis)
		assertEquals(ms("2026-07-04T00:00:00Z"), row.endMillis)
	}

	@Test
	fun `a bare date start is read as that day`() {
		val row = ExportMapper.toRow(EventDto(id = "a", title = "Day", start = "2026-12-08", allDay = true), chicago)!!
		assertEquals(ms("2026-12-08T00:00:00Z"), row.startMillis)
	}

	@Test
	fun `sponsored rows and unreadable starts are not exported`() {
		assertNull(ExportMapper.toRow(EventDto(id = "ad", title = "Ad", start = "2026-12-08T15:00:00Z", isAd = true), chicago))
		assertNull(ExportMapper.toRow(EventDto(id = "x", title = "Bad", start = "soon"), chicago))
	}

	@Test
	fun `a blank title gets a readable placeholder`() {
		assertEquals("Untitled event", ExportMapper.toRow(EventDto(id = "x", title = " ", start = "2026-12-08T15:00:00Z"), chicago)!!.title)
	}

	@Test
	fun `known events update their phone row, new ones insert, unmappable ones are skipped`() {
		val known = EventDto(id = "known", title = "Known", start = "2026-12-08T15:00:00Z")
		val fresh = EventDto(id = "fresh", title = "Fresh", start = "2026-12-09T15:00:00Z")
		val ad = EventDto(id = "ad", title = "Ad", start = "2026-12-09T15:00:00Z", isAd = true)
		val plan = ExportPlanner.plan(listOf(known, fresh, ad), existing = mapOf("known" to 42L), zone = chicago)
		assertEquals(1, plan.skipped)
		assertEquals(listOf<ExportOp>(
			ExportOp.Update(42L, ExportMapper.toRow(known, chicago)!!),
			ExportOp.Insert(ExportMapper.toRow(fresh, chicago)!!),
		), plan.ops)
	}

	@Test
	fun `split multi-day rows are exported once`() {
		val day1 = EventDto(id = "m", title = "Camp", start = "2026-07-01T09:00:00Z", end = "2026-07-02T17:00:00Z")
		val day2 = day1.copy(start = "2026-07-02T09:00:00Z")
		val plan = ExportPlanner.plan(listOf(day1, day2), existing = emptyMap(), zone = chicago)
		assertEquals(1, plan.ops.size)
		assertEquals(ms("2026-07-01T09:00:00Z"), plan.ops.single().row.startMillis)
	}
}
