package com.familyplanz.app.birthdays

import com.familyplanz.app.data.EventDto
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter

/** What an import sends, and why the rest stay home. */
data class BirthdayImportPlan(
	val toSend: List<PhoneContact>,
	/** Imported by an earlier run (the mapping). */
	val alreadyImported: Int = 0,
	/** FamilyPlanz already has a birthday under that name. */
	val alreadyInFamilyPlanz: Int = 0,
	/** Two contacts with the same name: the first one wins. */
	val duplicates: Int = 0,
) {
	val skipped: Int get() = alreadyImported + alreadyInFamilyPlanz + duplicates
}

/** One write into a contact. */
data class BirthdayWrite(val fp: FpBirthday, val contact: PhoneContact)

/** What an export writes, and why the rest are left alone. */
data class BirthdayExportPlan(
	val writes: List<BirthdayWrite>,
	/** The contact already has this birthday (or the row came from that contact). */
	val alreadyThere: Int = 0,
	/** "Name: contact has 3 May, FamilyPlanz has 4 May": never overwritten. */
	val conflicts: List<String> = emptyList(),
	/** FamilyPlanz birthdays with no contact of that name. */
	val unmatched: List<String> = emptyList(),
)

object BirthdayPlanner {
	/** Under the server's 500-row import cap. */
	const val BATCH_SIZE = 400

	/** The read window for FamilyPlanz birthdays: one full year, so each yearly series shows once. */
	const val YEAR_DAYS = 366L

	fun planImport(contacts: List<PhoneContact>, imported: Set<String>, fp: List<FpBirthday>): BirthdayImportPlan {
		val inFp = fp.map { BirthdayTitles.matchKey(it.name) }.toSet()
		val seen = mutableSetOf<String>()
		var already = 0
		var there = 0
		var dupes = 0
		val send = mutableListOf<PhoneContact>()
		for (c in contacts) {
			if (c.birthday == null) continue
			val key = BirthdayTitles.matchKey(c.name)
			when {
				c.lookupKey in imported -> already++
				key in inFp -> there++
				!seen.add(key) -> dupes++
				else -> send += c
			}
		}
		return BirthdayImportPlan(send, already, there, dupes)
	}

	/**
	 * FamilyPlanz birthdays → contacts. A contact is matched by its full name
	 * (case, accents and punctuation ignored); two contacts sharing a name are
	 * left alone rather than guessed. A contact's own birthday is never
	 * replaced: a different day is reported as a conflict.
	 */
	fun planExport(fp: List<FpBirthday>, contacts: List<PhoneContact>, importedEventIds: Set<String>): BirthdayExportPlan {
		val byName = contacts.groupBy { BirthdayTitles.matchKey(it.name) }
		val writes = mutableListOf<BirthdayWrite>()
		val conflicts = mutableListOf<String>()
		val unmatched = mutableListOf<String>()
		var there = 0
		for (b in fp) {
			if (b.eventId in importedEventIds) {
				there++
				continue
			}
			val matches = byName[BirthdayTitles.matchKey(b.name)].orEmpty()
			val contact = matches.singleOrNull()
			when {
				matches.isEmpty() -> unmatched += b.name
				contact == null -> conflicts += "${b.name}: ${matches.size} contacts share that name"
				contact.birthday == null && contact.rawContactId == null -> conflicts += "${b.name}: that contact can't be edited"
				contact.birthday == null -> writes += BirthdayWrite(b, contact)
				contact.birthday.sameDay(b.birthday) -> there++
				else -> conflicts += "${b.name}: contact has ${dayText(contact.birthday)}, FamilyPlanz has ${dayText(b.birthday)}"
			}
		}
		return BirthdayExportPlan(writes, there, conflicts, unmatched)
	}

	/**
	 * Birthdays among `GET /api/events` rows: yearly, all-day, titled like a
	 * birthday. A series shows once per occurrence, so it is kept once (by
	 * series id); the day comes from the occurrence.
	 */
	@Suppress("CyclomaticComplexMethod", "LoopWithTooManyJumpStatements")
	fun birthdaysIn(events: List<EventDto>): List<FpBirthday> {
		val out = linkedMapOf<String, FpBirthday>()
		for (e in events) {
			if (e.isAd || e.mirrorOf != null) continue
			if (!e.allDay || e.recurrenceFrequency != "yearly" || (e.recurrenceInterval ?: 1) != 1) continue
			val name = BirthdayTitles.nameIn(e.title) ?: continue
			val day = runCatching { LocalDate.parse((e.date ?: e.occurrenceDate ?: e.start).take(DATE_LENGTH)) }.getOrNull() ?: continue
			val id = e.masterId ?: e.id.substringBefore(OCCURRENCE_SEPARATOR)
			out.putIfAbsent(id, FpBirthday(id, name, Birthday(day.monthValue, day.dayOfMonth)))
		}
		return out.values.toList()
	}

	private const val DATE_LENGTH = 10
	private const val OCCURRENCE_SEPARATOR = "~"

	private val MONTHS = listOf("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")

	fun dayText(b: Birthday): String = "${b.day} ${MONTHS[b.month - 1]}"
}

/**
 * Contact birthdays → an iCalendar file for the existing import flow
 * (`/api/import/preview` then `/commit`): one yearly, all-day series each.
 */
object BirthdayIcs {
	private const val CRLF = "\r\n"
	private val STAMP: DateTimeFormatter = DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'").withZone(ZoneOffset.UTC)
	private val DAY: DateTimeFormatter = DateTimeFormatter.ofPattern("yyyyMMdd")

	fun write(contacts: List<PhoneContact>, now: Instant = Instant.now()): String = buildString {
		append("BEGIN:VCALENDAR").append(CRLF)
		append("VERSION:2.0").append(CRLF)
		append("PRODID:-//FamilyPlanz//Android contact birthdays//EN").append(CRLF)
		append("CALSCALE:GREGORIAN").append(CRLF)
		for (c in contacts) {
			val b = c.birthday ?: continue
			val start = b.seriesStart()
			append("BEGIN:VEVENT").append(CRLF)
			append("UID:birthday-${c.lookupKey.hashCode().toUInt()}@familyplanz-android").append(CRLF)
			append("DTSTAMP:${STAMP.format(now)}").append(CRLF)
			append("SUMMARY:${escape(BirthdayTitles.titleFor(c.name))}").append(CRLF)
			append("DTSTART;VALUE=DATE:${DAY.format(start)}").append(CRLF)
			append("DTEND;VALUE=DATE:${DAY.format(start.plusDays(1))}").append(CRLF)
			append("RRULE:FREQ=YEARLY").append(CRLF)
			append("END:VEVENT").append(CRLF)
		}
		append("END:VCALENDAR").append(CRLF)
	}

	private fun escape(text: String): String = text
		.replace("\\", "\\\\")
		.replace(";", "\\;")
		.replace(",", "\\,")
		.replace(Regex("""\r\n|\n|\r"""), " ")
}
