package com.familyplanz.app.phonecal

import com.familyplanz.app.data.EventDto
import java.time.LocalDate

/** An inclusive `from`..`to` day range, as `GET /api/events?from=&to=` takes it. */
data class DateRange(val from: LocalDate, val to: LocalDate)

/**
 * `GET /api/events` serves at most 62 days per request (`MAX_RANGE_DAYS`,
 * eventRange.ts) and splits a multi-day event into one entry per day it
 * touches, each with that day's start and the original end.
 */
object RangeChunks {
	const val MAX_SPAN_DAYS = 62L

	/** Contiguous, non-overlapping ranges covering [from]..[to], each `to - from <= maxSpanDays`. */
	fun chunk(from: LocalDate, to: LocalDate, maxSpanDays: Long = MAX_SPAN_DAYS): List<DateRange> {
		val out = mutableListOf<DateRange>()
		var cursor = from
		while (!cursor.isAfter(to)) {
			val end = minOf(cursor.plusDays(maxSpanDays), to)
			out += DateRange(cursor, end)
			cursor = end.plusDays(1)
		}
		return out
	}

	/**
	 * One entry per event id: the split per-day copies (and the overlap of
	 * adjacent chunks) collapse to the copy with the earliest start, which is
	 * the event's real start.
	 */
	fun dedupe(events: List<EventDto>): List<EventDto> =
		events.groupBy { it.id }.values.map { copies -> copies.minBy { startSortKey(it.start) } }

	private fun startSortKey(start: String): Long = TimeParse.instant(start)?.toEpochMilli() ?: Long.MAX_VALUE
}
