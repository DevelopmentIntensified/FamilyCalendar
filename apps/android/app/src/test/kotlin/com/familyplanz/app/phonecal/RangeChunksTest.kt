package com.familyplanz.app.phonecal

import com.familyplanz.app.data.EventDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate
import java.time.temporal.ChronoUnit

class RangeChunksTest {
	private fun d(s: String) = LocalDate.parse(s)

	@Test
	fun `a range within 62 days is one request`() {
		assertEquals(listOf(DateRange(d("2026-12-08"), d("2027-02-06"))), RangeChunks.chunk(d("2026-12-08"), d("2027-02-06")))
	}

	@Test
	fun `exactly 62 days apart is still one request`() {
		val from = d("2026-01-01")
		assertEquals(listOf(DateRange(from, from.plusDays(62))), RangeChunks.chunk(from, from.plusDays(62)))
	}

	@Test
	fun `63 days apart splits into two contiguous non-overlapping requests`() {
		val from = d("2026-01-01")
		val chunks = RangeChunks.chunk(from, from.plusDays(63))
		assertEquals(listOf(DateRange(from, from.plusDays(62)), DateRange(from.plusDays(63), from.plusDays(63))), chunks)
	}

	@Test
	fun `a year is covered gap-free with every chunk at most 62 days wide`() {
		val from = d("2026-03-15")
		val to = d("2027-03-14")
		val chunks = RangeChunks.chunk(from, to)
		assertEquals(from, chunks.first().from)
		assertEquals(to, chunks.last().to)
		chunks.zipWithNext().forEach { (a, b) -> assertEquals(a.to.plusDays(1), b.from) }
		chunks.forEach { assertTrue(ChronoUnit.DAYS.between(it.from, it.to) <= 62) }
	}

	@Test
	fun `a single day is one request and a reversed range is none`() {
		assertEquals(listOf(DateRange(d("2026-05-05"), d("2026-05-05"))), RangeChunks.chunk(d("2026-05-05"), d("2026-05-05")))
		assertEquals(emptyList<DateRange>(), RangeChunks.chunk(d("2026-05-06"), d("2026-05-05")))
	}

	@Test
	fun `multi-day split rows collapse to one event keeping the earliest day`() {
		val day1 = EventDto(id = "e1", title = "Camp", start = "2026-07-01T09:00:00.000Z", end = "2026-07-03T17:00:00.000Z")
		val day2 = day1.copy(start = "2026-07-02T09:00:00.000Z", date = "2026-07-02")
		val day3 = day1.copy(start = "2026-07-03T09:00:00.000Z", date = "2026-07-03")
		val other = EventDto(id = "e2", title = "Dentist", start = "2026-07-02T10:00:00.000Z")
		val result = RangeChunks.dedupe(listOf(day2, other, day3, day1))
		assertEquals(listOf("e1", "e2"), result.map { it.id }.sorted())
		assertEquals("2026-07-01T09:00:00.000Z", result.first { it.id == "e1" }.start)
		assertEquals("2026-07-03T17:00:00.000Z", result.first { it.id == "e1" }.end)
	}

	@Test
	fun `the same event returned by two adjacent chunks is kept once`() {
		val e = EventDto(id = "x", title = "Party", start = "2026-02-01T18:00:00.000Z")
		assertEquals(1, RangeChunks.dedupe(listOf(e, e)).size)
	}

	@Test
	fun `recurring occurrences have distinct composite ids and all survive`() {
		val a = EventDto(id = "m~2026-01-05", title = "Piano", start = "2026-01-05T16:00:00.000Z", masterId = "m")
		val b = a.copy(id = "m~2026-01-12", start = "2026-01-12T16:00:00.000Z")
		assertEquals(2, RangeChunks.dedupe(listOf(a, b)).size)
	}
}
