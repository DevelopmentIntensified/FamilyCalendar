package com.familyplanz.app.birthdays

import java.text.Normalizer
import java.time.LocalDate
import java.time.MonthDay

/*
 * Contact-birthday sync's plain shapes and rules: no Android types, so they
 * run on the JVM. AndroidContactsGateway converts ContactsContract rows to
 * and from these.
 *
 * A FamilyPlanz birthday is a yearly, all-day Event titled "<Name>'s birthday"
 * (the same convention the web's calendar.birthday.rules.ts reads), so it
 * needs no new column and shows, repeats and reminds like any Event.
 */

/** A birthday as a phone contact stores it: month and day always, the year only when known. */
data class Birthday(val month: Int, val day: Int, val year: Int? = null) {
	val monthDay: MonthDay get() = MonthDay.of(month, day)

	/** `ContactsContract.CommonDataKinds.Event.START_DATE`: `YYYY-MM-DD`, or `--MM-DD` without a year. */
	fun contactValue(): String = if (year != null) "%04d-%02d-%02d".format(year, month, day) else "--%02d-%02d".format(month, day)

	/**
	 * The first day of the FamilyPlanz series: the birth date when the year is
	 * known, else [PLACEHOLDER_YEAR] (a leap year, so 29 February survives).
	 */
	fun seriesStart(): LocalDate = LocalDate.of(year ?: PLACEHOLDER_YEAR, month, day)

	/** Same day of the year; a missing year on either side still matches. */
	fun sameDay(other: Birthday): Boolean = month == other.month && day == other.day

	companion object {
		const val PLACEHOLDER_YEAR = 2000
		private const val MIN_YEAR = 1850

		private val PATTERNS = listOf(
			// 1985-03-14, 1985-03-14T00:00:00Z, 19850314
			Regex("""^(\d{4})-?(\d{2})-?(\d{2})(?:[T ].*)?$"""),
			// --03-14, --0314 (vCard without a year)
			Regex("""^--(\d{2})-?(\d{2})$"""),
			// 03/14/1985 or 03/14 (some OEM contact apps)
			Regex("""^(\d{1,2})/(\d{1,2})(?:/(\d{4}))?$"""),
		)

		/** A contact's START_DATE, or null when it is not a readable day. */
		@Suppress("ReturnCount")
		fun parse(raw: String?): Birthday? {
			val text = raw?.trim().orEmpty()
			if (text.isEmpty()) return null
			PATTERNS[0].matchEntire(text)?.let { m ->
				val (y, mo, d) = m.destructured
				return of(mo.toInt(), d.toInt(), y.toInt().takeIf { it >= MIN_YEAR })
			}
			PATTERNS[1].matchEntire(text)?.let { m ->
				val (mo, d) = m.destructured
				return of(mo.toInt(), d.toInt(), null)
			}
			PATTERNS[2].matchEntire(text)?.let { m ->
				val mo = m.groupValues[1].toInt()
				val d = m.groupValues[2].toInt()
				return of(mo, d, m.groupValues[3].takeIf { it.isNotEmpty() }?.toInt())
			}
			return null
		}

		/** Null for an impossible day (31 April); 29 February is allowed with any year or none. */
		fun of(month: Int, day: Int, year: Int?): Birthday? {
			if (month !in 1..12 || day !in 1..31) return null
			return runCatching { LocalDate.of(year ?: PLACEHOLDER_YEAR, month, day) }
				.recoverCatching { if (month == 2 && day == 29) LocalDate.of(PLACEHOLDER_YEAR, 2, 29) else throw it }
				.map { Birthday(month, day, year) }
				.getOrNull()
		}
	}
}

/** One phone contact: its stable lookup key, display name, a raw contact to write into, and its birthday if any. */
data class PhoneContact(
	val contactId: Long,
	val lookupKey: String,
	val name: String,
	/** The raw contact a new birthday row is added to; null when none is writable. */
	val rawContactId: Long?,
	val birthday: Birthday? = null,
)

/** A birthday already in FamilyPlanz: the series id, the person's name and the day. */
data class FpBirthday(val eventId: String, val name: String, val birthday: Birthday)

/** "<Name>'s birthday" both ways: the title FamilyPlanz writes and the names it recognises. */
object BirthdayTitles {
	private const val MAX_NAME = 120

	/** The title an imported contact birthday gets. A name ending in s still takes 's (house style). */
	fun titleFor(name: String): String = "${name.trim().take(MAX_NAME)}'s birthday"

	private val LEADING_SYMBOLS = Regex("""^[^\p{L}\p{N}]+""")
	private val TRAILING_SYMBOLS = Regex("""[^\p{L}\p{N}.)]+$""")
	private val SHAPES = listOf(
		// Sam's birthday, Sam’s bday, James' birthday
		Regex("""^(.+?)['’`]s?\s+(?:birthday|bday|b-day)$""", RegexOption.IGNORE_CASE),
		// Sam birthday
		Regex("""^(.+?)\s+(?:birthday|bday|b-day)$""", RegexOption.IGNORE_CASE),
		// Birthday: Sam, Birthday - Sam, Bday Sam
		Regex("""^(?:birthday|bday|b-day)\s*[:\-–—]?\s+(.+)$""", RegexOption.IGNORE_CASE),
	)
	private val NOT_A_NAME = setOf("my", "your", "his", "her", "their", "our", "happy", "the", "a", "family")

	/** The person a birthday title names, or null when the title is not a birthday. */
	@Suppress("ReturnCount")
	fun nameIn(title: String?): String? {
		val t = title?.trim()?.replace(LEADING_SYMBOLS, "")?.replace(TRAILING_SYMBOLS, "")?.trim().orEmpty()
		if (t.isEmpty()) return null
		for (shape in SHAPES) {
			val name = shape.matchEntire(t)?.groupValues?.get(1)?.trim()?.trimEnd('\'', '’', '`')?.trim() ?: continue
			if (name.isEmpty() || name.lowercase() in NOT_A_NAME) return null
			return name
		}
		return null
	}

	/** How two names are compared: case, accents, punctuation and spacing ignored. */
	fun matchKey(name: String): String {
		val plain = Normalizer.normalize(name, Normalizer.Form.NFD).replace(Regex("""\p{M}+"""), "")
		return plain.lowercase().replace(Regex("""[^\p{L}\p{N}]+"""), " ").trim()
	}
}
