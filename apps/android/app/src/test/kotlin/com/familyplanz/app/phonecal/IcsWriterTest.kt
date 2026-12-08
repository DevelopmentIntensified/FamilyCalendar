package com.familyplanz.app.phonecal

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

class IcsWriterTest {
	private fun ms(iso: String) = Instant.parse(iso).toEpochMilli()

	private val stamp = Instant.parse("2026-12-08T12:00:00Z")

	@Test
	fun `a timed event is written in UTC with summary, location and description`() {
		val e = DeviceEvent(5, 1, "Soccer", ms("2026-12-08T15:00:00Z"), ms("2026-12-08T16:30:00Z"), false, "Field 3", "Bring water")
		val ics = IcsWriter.write(listOf(e), stamp)
		val lines = ics.split("\r\n")
		assertEquals("BEGIN:VCALENDAR", lines.first())
		assertTrue(lines.contains("BEGIN:VEVENT"))
		assertTrue(lines.contains("UID:${e.key}@familyplanz-android"))
		assertTrue(lines.contains("DTSTAMP:20261208T120000Z"))
		assertTrue(lines.contains("SUMMARY:Soccer"))
		assertTrue(lines.contains("DTSTART:20261208T150000Z"))
		assertTrue(lines.contains("DTEND:20261208T163000Z"))
		assertTrue(lines.contains("LOCATION:Field 3"))
		assertTrue(lines.contains("DESCRIPTION:Bring water"))
		assertTrue(lines.contains("END:VEVENT"))
		assertTrue(ics.endsWith("END:VCALENDAR\r\n"))
	}

	@Test
	fun `an all-day event is written as dates with the exclusive end`() {
		val e = DeviceEvent(6, 1, "Holiday", ms("2026-12-24T00:00:00Z"), ms("2026-12-26T00:00:00Z"), true)
		val lines = IcsWriter.write(listOf(e), stamp).split("\r\n")
		assertTrue(lines.contains("DTSTART;VALUE=DATE:20261224"))
		assertTrue(lines.contains("DTEND;VALUE=DATE:20261226"))
	}

	@Test
	fun `an all-day event with no length still spans its day`() {
		val e = DeviceEvent(6, 1, "Holiday", ms("2026-12-24T00:00:00Z"), ms("2026-12-24T00:00:00Z"), true)
		assertTrue(IcsWriter.write(listOf(e), stamp).split("\r\n").contains("DTEND;VALUE=DATE:20261225"))
	}

	@Test
	fun `text is escaped per RFC 5545 and blank optional fields are left out`() {
		val e = DeviceEvent(7, 1, "Lunch; Mom, Dad\\kids", ms("2026-12-08T15:00:00Z"), ms("2026-12-08T16:00:00Z"), false, null, "line1\nline2")
		val ics = IcsWriter.write(listOf(e), stamp)
		assertTrue(ics.contains("SUMMARY:Lunch\\; Mom\\, Dad\\\\kids\r\n"))
		assertTrue(ics.contains("DESCRIPTION:line1\\nline2\r\n"))
		assertFalse(ics.contains("LOCATION"))
	}

	@Test
	fun `a blank title becomes a placeholder so the server keeps the row`() {
		val e = DeviceEvent(8, 1, "  ", ms("2026-12-08T15:00:00Z"), ms("2026-12-08T16:00:00Z"), false)
		assertTrue(IcsWriter.write(listOf(e), stamp).contains("SUMMARY:Untitled event\r\n"))
	}
}
