package com.familyplanz.app.domain.tasks

import com.familyplanz.app.domain.TaskPriority
import com.familyplanz.app.domain.TaskPriority.HIGH
import com.familyplanz.app.domain.TaskPriority.LOW
import com.familyplanz.app.domain.TaskPriority.NORMAL
import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Priority tokens and due-date prepositions, row for row with the web table
 * (src/lib/domains/parsing/parsing.task.rules.test.ts, describe "priority
 * tokens and due-date prepositions — phrase table"). NOW is Fri 2026-08-28.
 * `due` is the calendar day or null (null = no date); `stated` defaults to
 * `priority != NORMAL`.
 */
class TaskQuickAddPhraseTableTest {
	private val now: LocalDate = LocalDate.of(2026, 8, 28)

	private data class Row(
		val phrase: String,
		val title: String,
		val priority: TaskPriority = NORMAL,
		val stated: Boolean = priority != NORMAL,
		val due: String? = UNCHECKED,
		val tags: List<String>? = null,
		val recurrence: String? = null,
	)

	private val rows = listOf(
		// --- QA reports, verbatim ---
		Row("Dentist next tuesday !high", "Dentist", HIGH, due = "2026-09-01"),
		Row("Gift for mom by friday", "Gift for mom", due = "2026-09-04"),

		// --- bang tokens: every spelling, every position, any case ---
		Row("buy milk !high", "buy milk", HIGH),
		Row("buy milk !h", "buy milk", HIGH),
		Row("!H buy milk", "buy milk", HIGH),
		Row("buy !HIGH milk", "buy milk", HIGH),
		Row("buy milk !!!", "buy milk", HIGH),
		Row("!!! buy milk", "buy milk", HIGH),
		Row("!high priority buy milk", "buy milk", HIGH),
		Row("buy milk !medium", "buy milk", NORMAL, stated = true),
		Row("buy milk !med", "buy milk", NORMAL, stated = true),
		Row("!M buy milk", "buy milk", NORMAL, stated = true),
		Row("buy !! milk", "buy milk", NORMAL, stated = true),
		Row("buy milk !low", "buy milk", LOW),
		Row("buy milk !l", "buy milk", LOW),
		Row("buy milk !", "buy milk", LOW),
		Row("! buy milk", "buy milk", LOW),
		Row("buy milk !Low tomorrow", "buy milk", LOW, due = "2026-08-29"),

		// --- priority words, any position ---
		Row("buy milk high priority", "buy milk", HIGH),
		Row("buy milk urgent", "buy milk", HIGH),
		Row("Urgent: fix the sink", "fix the sink", HIGH),
		Row("important call the bank", "call the bank", HIGH),
		Row("call the bank IMPORTANT", "call the bank", HIGH),
		Row("low priority sort the garage", "sort the garage", LOW),
		Row("sort the garage Low Priority", "sort the garage", LOW),
		Row("not important tidy the shelf", "tidy the shelf", LOW),
		Row("tidy the shelf medium priority", "tidy the shelf", NORMAL, stated = true),
		Row("tidy the shelf normal priority", "tidy the shelf", NORMAL, stated = true),
		Row("tidy the shelf priority: medium", "tidy the shelf", NORMAL, stated = true),
		Row("tidy the shelf priority normal", "tidy the shelf", NORMAL, stated = true),

		// --- a `!` that is punctuation, not priority ---
		Row("Call mom!", "Call mom!", NORMAL, stated = false),
		Row("Party time!!!", "Party time!!!", NORMAL, stated = false),
		Row("Yahoo!mail setup", "Yahoo!mail setup", NORMAL, stated = false),
		Row("Wow! that was fun", "Wow! that was fun", NORMAL, stated = false),
		Row("Say hi! tomorrow", "Say hi!", NORMAL, stated = false, due = "2026-08-29"),

		// --- due-date prepositions are consumed with the date ---
		Row("Gift for mom by tomorrow", "Gift for mom", due = "2026-08-29"),
		Row("Gift for mom by next tuesday", "Gift for mom", due = "2026-09-01"),
		Row("Gift for mom by dec 5", "Gift for mom", due = "2026-12-05"),
		Row("Essay due friday", "Essay", due = "2026-09-04"),
		Row("Essay due by friday", "Essay", due = "2026-09-04"),
		Row("Essay before friday", "Essay", due = "2026-09-04"),
		Row("Essay on friday", "Essay", due = "2026-09-04"),
		Row("By friday finish the essay", "finish the essay", due = "2026-09-04"),
		Row("finish the essay BY Friday", "finish the essay", due = "2026-09-04"),
		Row("Return library books by mon", "Return library books", due = "2026-08-31"),
		Row("Renew passport by next month", "Renew passport", due = "2026-09-28"),
		Row("Send invoice by today", "Send invoice", due = "2026-08-28"),
		Row("Send invoice by tomorrow at 5pm", "Send invoice", due = "2026-08-29"),
		Row("Send card by feb 14, 2027", "Send card", due = "2027-02-14"),
		Row("Book flights due on dec 5", "Book flights", due = "2026-12-05"),
		Row("Mail the package before tomorrow", "Mail the package", due = "2026-08-29"),
		Row("Submit form in 3 days", "Submit form", due = "2026-08-31"),

		// --- a day of the month after a preposition ---
		Row("Pay rent by the 1st", "Pay rent", due = "2026-09-01"),
		Row("Pay rent on the 30th", "Pay rent", due = "2026-08-30"),
		Row("Pay rent due the 28th", "Pay rent", due = "2026-08-28"),
		Row("Pay rent by the 31st", "Pay rent", due = "2026-08-31"),
		Row("Pay rent before the 2nd", "Pay rent", due = "2026-09-02"),
		Row("Read the 5th chapter", "Read the 5th chapter", due = null),

		// --- titles that legitimately say "by" / "on" ---
		Row("Pick up book by Roald Dahl", "Pick up book by Roald Dahl", due = null),
		Row("Stand by me practice", "Stand by me practice", due = null),
		Row("Pick up book by Roald Dahl by friday", "Pick up book by Roald Dahl", due = "2026-09-04"),
		Row("Stand by me practice tomorrow", "Stand by me practice", due = "2026-08-29"),
		Row("Drop by grandma on saturday", "Drop by grandma", due = "2026-08-29"),
		Row("Turn on porch light friday", "Turn on porch light", due = "2026-09-04"),
		Row("Go by bus tomorrow", "Go by bus", due = "2026-08-29"),

		// --- combined: priority + preposition + date + the rest ---
		Row("!high call grandma by friday", "call grandma", HIGH, due = "2026-09-04"),
		Row("Pay bills by the 15th !low", "Pay bills", LOW, due = "2026-09-15"),
		Row("!low water plants by sunday", "water plants", LOW, due = "2026-08-30"),
		Row("urgent: submit form by monday", "submit form", HIGH, due = "2026-08-31"),
		Row("Call plumber by tomorrow !!!", "Call plumber", HIGH, due = "2026-08-29"),
		Row("by friday !m clean room", "clean room", NORMAL, stated = true, due = "2026-09-04"),
		Row("important: renew license due by dec 5", "renew license", HIGH, due = "2026-12-05"),
		Row("!h Gift for mom by friday #shopping", "Gift for mom", HIGH, due = "2026-09-04", tags = listOf("shopping")),
		Row("Mow lawn every saturday !high", "Mow lawn", HIGH, due = "2026-08-29", recurrence = CadenceFrequency.WEEKLY),
	)

	@Test
	fun table_has_at_least_40_rows() = assertTrue(rows.size >= 40)

	@Test
	fun every_row_parses_as_pinned() {
		val failures = rows.mapNotNull { row ->
			val r = parseTaskQuickAdd(row.phrase, now)
			val problems = buildList {
				if (r.title != row.title) add("title \"${r.title}\"")
				if (r.priority != row.priority) add("priority ${r.priority}")
				if (r.priorityStated != row.stated) add("stated ${r.priorityStated}")
				if (row.due != UNCHECKED && r.due != row.due?.let(LocalDate::parse)) add("due ${r.due}")
				if (row.tags != null && r.tags != row.tags) add("tags ${r.tags}")
				if (row.recurrence != null && r.recurrenceFrequency != row.recurrence) {
					add("recurrence ${r.recurrenceFrequency}")
				}
			}
			problems.takeIf { it.isNotEmpty() }?.let { "${row.phrase} → ${it.joinToString(", ")}" }
		}
		assertEquals("rows failing:\n" + failures.joinToString("\n"), emptyList<String>(), failures)
	}

	@Test
	fun roster_still_claims_for_mom_after_the_preposition_is_consumed() {
		val r = parseTaskQuickAdd("Gift for mom by friday", now, listOf(QuickAddMember("u-mom", "Mom", "")))
		assertEquals("u-mom", r.assignedTo)
		assertEquals("Gift", r.title)
		assertEquals(LocalDate.of(2026, 9, 4), r.due)
	}

	@Test
	fun the_31st_clamps_in_a_short_month() {
		// Fri 2026-09-11 → "the 31st" is September's last day, the 30th.
		val r = parseTaskQuickAdd("Pay rent by the 31st", LocalDate.of(2026, 9, 11))
		assertEquals(LocalDate.of(2026, 9, 30), r.due)
	}

	private companion object {
		/** Sentinel: the row does not pin a due date. */
		const val UNCHECKED = "<unchecked>"
	}
}
