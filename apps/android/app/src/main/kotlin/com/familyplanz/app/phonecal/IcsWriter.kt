package com.familyplanz.app.phonecal

import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter

/**
 * Phone events → an iCalendar file for the existing import flow
 * (`POST /api/import/preview` then `/commit`), so phone imports get the
 * web's parsing, duplicate checks and undo for free. Times go out in UTC;
 * all-day rows as `VALUE=DATE` with the exclusive end the phone already uses.
 * Lines are left unfolded (the server parser reads long lines).
 */
object IcsWriter {
	private const val CRLF = "\r\n"
	private val STAMP: DateTimeFormatter = DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'").withZone(ZoneOffset.UTC)
	private val DAY: DateTimeFormatter = DateTimeFormatter.ofPattern("yyyyMMdd").withZone(ZoneOffset.UTC)
	private const val DAY_MS = 86_400_000L

	fun write(events: List<DeviceEvent>, now: Instant = Instant.now()): String = buildString {
		line("BEGIN:VCALENDAR")
		line("VERSION:2.0")
		line("PRODID:-//FamilyPlanz//Android phone calendar//EN")
		line("CALSCALE:GREGORIAN")
		events.forEach { event(it, now) }
		line("END:VCALENDAR")
	}

	private fun StringBuilder.event(e: DeviceEvent, now: Instant) {
		line("BEGIN:VEVENT")
		line("UID:${e.key}@familyplanz-android")
		line("DTSTAMP:${STAMP.format(now)}")
		line("SUMMARY:${escape(displayTitle(e.title))}")
		if (e.allDay) {
			val end = if (e.endMillis > e.startMillis) e.endMillis else e.startMillis + DAY_MS
			line("DTSTART;VALUE=DATE:${DAY.format(Instant.ofEpochMilli(e.startMillis))}")
			line("DTEND;VALUE=DATE:${DAY.format(Instant.ofEpochMilli(end))}")
		} else {
			line("DTSTART:${STAMP.format(Instant.ofEpochMilli(e.startMillis))}")
			if (e.endMillis > e.startMillis) line("DTEND:${STAMP.format(Instant.ofEpochMilli(e.endMillis))}")
		}
		e.location?.takeIf { it.isNotBlank() }?.let { line("LOCATION:${escape(it)}") }
		e.description?.takeIf { it.isNotBlank() }?.let { line("DESCRIPTION:${escape(it)}") }
		line("END:VEVENT")
	}

	private fun StringBuilder.line(text: String) {
		append(text).append(CRLF)
	}

	/** RFC 5545 §3.3.11 TEXT escaping. */
	private fun escape(text: String): String = text
		.replace("\\", "\\\\")
		.replace(";", "\\;")
		.replace(",", "\\,")
		.replace("\r\n", "\\n")
		.replace("\n", "\\n")
		.replace("\r", "\\n")
}
