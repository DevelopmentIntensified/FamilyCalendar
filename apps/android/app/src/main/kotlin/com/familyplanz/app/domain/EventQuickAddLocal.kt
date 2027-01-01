package com.familyplanz.app.domain

import com.familyplanz.app.data.ParsedEventDto
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.Month
import java.time.temporal.TemporalAdjusters

/**
 * On-device event Quick Add, a trimmed port of the server's regex parser. It is
 * the last resort when `/api/parse-event` cannot be reached or answers an error,
 * so a phrase like "new years eve party at my house on Thursday" still fills the
 * form. Reads a day (today, tomorrow, a weekday, "next <weekday>", "Dec 31",
 * "12/31"), a time ("at 7pm", "7:30", "noon"), a location ("at/in ...") and
 * leaves the rest as the title. Returns null when no day, time or place was recognised.
 */
object EventQuickAddLocal {
	private val WEEKDAYS = mapOf(
		"monday" to DayOfWeek.MONDAY, "mon" to DayOfWeek.MONDAY,
		"tuesday" to DayOfWeek.TUESDAY, "tue" to DayOfWeek.TUESDAY, "tues" to DayOfWeek.TUESDAY,
		"wednesday" to DayOfWeek.WEDNESDAY, "wed" to DayOfWeek.WEDNESDAY,
		"thursday" to DayOfWeek.THURSDAY, "thu" to DayOfWeek.THURSDAY, "thurs" to DayOfWeek.THURSDAY,
		"friday" to DayOfWeek.FRIDAY, "fri" to DayOfWeek.FRIDAY,
		"saturday" to DayOfWeek.SATURDAY, "sat" to DayOfWeek.SATURDAY,
		"sunday" to DayOfWeek.SUNDAY, "sun" to DayOfWeek.SUNDAY,
	)
	private val MONTHS = Month.entries.flatMap { m ->
		val full = m.name.lowercase()
		listOf(full to m, full.take(3) to m)
	}.toMap()

	private val WEEKDAY_ALT = WEEKDAYS.keys.sortedByDescending { it.length }.joinToString("|")
	private val MONTH_ALT = MONTHS.keys.sortedByDescending { it.length }.joinToString("|")
	private val OPT = RegexOption.IGNORE_CASE

	private val TODAY = Regex("\\b(?:on\\s+)?today\\b", OPT)
	private val TOMORROW = Regex("\\b(?:on\\s+)?tomorrow\\b", OPT)
	private val NEXT_WEEKDAY = Regex("\\b(?:on\\s+)?next\\s+($WEEKDAY_ALT)\\b", OPT)
	private val WEEKDAY = Regex("\\b(?:on\\s+|this\\s+)?($WEEKDAY_ALT)\\b", OPT)
	private val MONTH_DAY = Regex("\\b(?:on\\s+)?($MONTH_ALT)\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b", OPT)
	private val NUMERIC = Regex("\\b(?:on\\s+)?(\\d{1,2})/(\\d{1,2})\\b")
	private val TIME_AMPM = Regex("\\b(?:at\\s+)?(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm)\\b", OPT)
	private val TIME_24 = Regex("\\bat\\s+(\\d{1,2}):(\\d{2})\\b", OPT)
	private val NOON = Regex("\\b(?:at\\s+)?(noon|midnight)\\b", OPT)
	private val LOCATION = Regex("\\b(?:at|in)\\s+(?:(?:my|our|the)\\s+)?(.+)$", OPT)
	private val SPACES = Regex("\\s+")

	/** Text being consumed: each recognised fragment is cut out so the remainder becomes the title. */
	private class Scan(var text: String) {
		fun <T : Any> take(re: Regex, read: (MatchResult) -> T?): T? {
			val m = re.find(text)
			val value = m?.let(read)
			if (m != null && value != null) text = text.removeRange(m.range)
			return value
		}
	}

	fun parse(input: String, today: LocalDate = LocalDate.now()): ParsedEventDto? {
		val scan = Scan(" ${input.trim()} ")
		// Time first so "at 7pm" is not read as a location.
		val start = readTime(scan)
		val date = readDate(scan, today)
		val location = scan.take(LOCATION) { m ->
			m.groupValues[1].trim().trimEnd('.', ',').takeIf { it.isNotBlank() }?.replaceFirstChar { it.uppercase() }
		}
		// A bare title with nothing recognised is not a parse: let the caller offer the report.
		return if (date == null && start == null && location == null) {
			null
		} else {
			ParsedEventDto(
				title = titleOf(scan.text).ifEmpty { null },
				date = (date ?: today).toString(),
				startTime = start,
				location = location,
				allDay = start == null,
			)
		}
	}

	private fun titleOf(rest: String): String =
		rest.replace(SPACES, " ").trim().trim(',', '.', '-').trim()
			.replace(Regex("\\s+(on|at|in|for)$", OPT), "").trim()
			.replaceFirstChar { it.uppercase() }

	private fun readTime(scan: Scan): String? =
		scan.take(TIME_AMPM) { m ->
			val h = m.groupValues[1].toInt()
			val pm = m.groupValues[3].equals("pm", true)
			if (h in 1..12) "%02d:%s".format((h % 12) + if (pm) 12 else 0, m.groupValues[2].ifEmpty { "00" }) else null
		} ?: scan.take(TIME_24) { m ->
			val h = m.groupValues[1].toInt()
			if (h <= 23) "%02d:%s".format(h, m.groupValues[2]) else null
		} ?: scan.take(NOON) { m -> if (m.groupValues[1].equals("noon", true)) "12:00" else "00:00" }

	private fun readDate(scan: Scan, today: LocalDate): LocalDate? =
		scan.take(TOMORROW) { today.plusDays(1) }
			?: scan.take(TODAY) { today }
			?: scan.take(NEXT_WEEKDAY) { m -> today.with(TemporalAdjusters.next(weekday(m))) }
			?: scan.take(WEEKDAY) { m -> today.with(TemporalAdjusters.nextOrSame(weekday(m))) }
			?: scan.take(MONTH_DAY) { m ->
				resolve(MONTHS.getValue(m.groupValues[1].lowercase()).value, m.groupValues[2].toInt(), today)
			}
			?: scan.take(NUMERIC) { m -> resolve(m.groupValues[1].toInt(), m.groupValues[2].toInt(), today) }

	private fun weekday(m: MatchResult): DayOfWeek = WEEKDAYS.getValue(m.groupValues[1].lowercase())

	private fun resolve(month: Int, day: Int, today: LocalDate): LocalDate? {
		val thisYear = if (month in 1..12 && day in 1..31) {
			runCatching { LocalDate.of(today.year, month, day) }.getOrNull()
		} else {
			null
		}
		return thisYear?.let { if (it.isBefore(today)) it.plusYears(1) else it }
	}
}
