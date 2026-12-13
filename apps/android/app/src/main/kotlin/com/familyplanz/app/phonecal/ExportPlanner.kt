package com.familyplanz.app.phonecal

import com.familyplanz.app.data.EventDto
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeParseException

/** Reads the server's time strings: ISO instants, offset stamps, zoneless stamps (in [zone]) and bare dates. */
internal object TimeParse {
	private const val BARE_DATE_LENGTH = 10

	fun instant(text: String, zone: ZoneId = ZoneOffset.UTC): Instant? {
		val t = text.trim()
		if (t.length == BARE_DATE_LENGTH) return attempt { LocalDate.parse(t).atStartOfDay(zone).toInstant() }
		return attempt { OffsetDateTime.parse(t).toInstant() }
			?: attempt { Instant.parse(t) }
			?: attempt { LocalDateTime.parse(t).atZone(zone).toInstant() }
	}

	private inline fun <T> attempt(block: () -> T): T? =
		try {
			block()
		} catch (_: DateTimeParseException) {
			null
		}
}

/** A FamilyPlanz event → the row the phone stores (title, times, location, notes). */
object ExportMapper {
	private val ONE_HOUR: Duration = Duration.ofHours(1)
	private val END_OF_DAY: LocalTime = LocalTime.of(23, 59, 59, 999_000_000)

	/** Null for rows that do not belong on a phone calendar: sponsored rows and unreadable starts. */
	fun toRow(dto: EventDto, zone: ZoneId): PhoneEventRow? {
		if (dto.isAd) return null
		return if (dto.allDay) allDayRow(dto, zone) else timedRow(dto, zone)
	}

	private fun timedRow(dto: EventDto, zone: ZoneId): PhoneEventRow? {
		val start = TimeParse.instant(dto.start, zone) ?: return null
		val end = dto.end?.let { TimeParse.instant(it, zone) }?.takeIf { it.isAfter(start) } ?: start.plus(ONE_HOUR)
		return row(dto, start.toEpochMilli(), end.toEpochMilli(), allDay = false, timeZone = zone.id)
	}

	/**
	 * All-day days: a form-made event starts at the user's local midnight,
	 * an .ics-imported one at UTC midnight with an inclusive 23:59:59.999Z
	 * end. Either way the phone wants UTC midnights and an exclusive end.
	 */
	private fun allDayRow(dto: EventDto, zone: ZoneId): PhoneEventRow? {
		val startDay = TimeParse.instant(dto.start, ZoneOffset.UTC)?.let { dayOf(it, zone) } ?: return null
		val lastDay = dto.end?.let { TimeParse.instant(it, ZoneOffset.UTC) }?.let { dayOf(it, zone) }
			?.takeIf { !it.isBefore(startDay) } ?: startDay
		return row(dto, utcMidnight(startDay), utcMidnight(lastDay.plusDays(1)), allDay = true, timeZone = "UTC")
	}

	/** A UTC midnight or UTC end-of-day reads as its UTC date; any other instant as the user's local date. */
	private fun dayOf(instant: Instant, zone: ZoneId): LocalDate {
		val utc = instant.atOffset(ZoneOffset.UTC)
		val time = utc.toLocalTime()
		return if (time == LocalTime.MIDNIGHT || time == END_OF_DAY) utc.toLocalDate() else instant.atZone(zone).toLocalDate()
	}

	private fun utcMidnight(day: LocalDate): Long = day.atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli()

	private fun row(dto: EventDto, start: Long, end: Long, allDay: Boolean, timeZone: String) = PhoneEventRow(
		fpId = dto.id,
		title = displayTitle(dto.title),
		startMillis = start,
		endMillis = end,
		allDay = allDay,
		location = dto.location?.takeIf { it.isNotBlank() },
		description = dto.description?.takeIf { it.isNotBlank() },
		timeZone = timeZone,
	)
}

/** One write against the phone calendar. */
sealed interface ExportOp {
	val row: PhoneEventRow

	data class Insert(override val row: PhoneEventRow) : ExportOp

	/** Re-export: the row this event wrote last time is updated in place. */
	data class Update(val deviceEventId: Long, override val row: PhoneEventRow) : ExportOp
}

data class ExportPlan(val ops: List<ExportOp>, val skipped: Int)

/** Upsert decision: an event the phone already holds (by FamilyPlanz id) updates, the rest insert. */
object ExportPlanner {
	/** [existing] maps FamilyPlanz id → phone event id for rows still present in the target calendar. */
	fun plan(events: List<EventDto>, existing: Map<String, Long>, zone: ZoneId): ExportPlan {
		val unique = RangeChunks.dedupe(events)
		val rows = unique.mapNotNull { ExportMapper.toRow(it, zone) }
		val ops = rows.map { row -> existing[row.fpId]?.let { ExportOp.Update(it, row) } ?: ExportOp.Insert(row) }
		return ExportPlan(ops, skipped = unique.size - rows.size)
	}
}
