package com.familyplanz.app.birthdays

import com.familyplanz.app.data.EventDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

class BirthdayPlannerTest {
	private fun contact(id: Long, name: String, b: Birthday?, raw: Long? = id * 10) = PhoneContact(id, "lk$id", name, raw, b)

	@Test
	fun `import sends contacts with a birthday once, skipping known ones`() {
		val contacts = listOf(
			contact(1, "Sam Lee", Birthday(3, 14, 1985)),
			contact(2, "Ana", Birthday(7, 1)),
			contact(3, "No Birthday", null),
			contact(4, "Grandma", Birthday(1, 2)),
			contact(5, "sam lee", Birthday(3, 14)),
		)
		val plan = BirthdayPlanner.planImport(
			contacts,
			imported = setOf("lk2"),
			fp = listOf(FpBirthday("e1", "Grandma", Birthday(1, 2))),
		)
		assertEquals(listOf("Sam Lee"), plan.toSend.map { it.name })
		assertEquals(1, plan.alreadyImported)
		assertEquals(1, plan.alreadyInFamilyPlanz)
		assertEquals(1, plan.duplicates)
	}

	@Test
	fun `export adds only where the contact has no birthday, and never overwrites`() {
		val contacts = listOf(
			contact(1, "Sam Lee", null),
			contact(2, "Ana", Birthday(7, 1, 1990)),
			contact(3, "Bo", Birthday(5, 5)),
			contact(4, "Twin", null),
			contact(5, "Twin", null),
			contact(6, "Read Only", null, raw = null),
		)
		val fp = listOf(
			FpBirthday("e1", "Sam Lee", Birthday(3, 14)),
			FpBirthday("e2", "Ana", Birthday(7, 1)),
			FpBirthday("e3", "Bo", Birthday(5, 6)),
			FpBirthday("e4", "Twin", Birthday(1, 1)),
			FpBirthday("e5", "Nobody", Birthday(2, 2)),
			FpBirthday("e6", "Read Only", Birthday(2, 2)),
			FpBirthday("e7", "Imported", Birthday(2, 2)),
		)
		val plan = BirthdayPlanner.planExport(fp, contacts, importedEventIds = setOf("e7"))
		assertEquals(listOf("Sam Lee"), plan.writes.map { it.contact.name })
		assertEquals(2, plan.alreadyThere) // Ana (same day, year ignored) + the imported one
		assertEquals(listOf("Nobody"), plan.unmatched)
		assertEquals(3, plan.conflicts.size)
		assertTrue(plan.conflicts.any { it.startsWith("Bo: contact has 5 May, FamilyPlanz has 6 May") })
	}

	@Suppress("LongParameterList")
	private fun event(
		id: String,
		title: String,
		date: String,
		freq: String? = "yearly",
		allDay: Boolean = true,
		master: String? = null,
	) = EventDto(
		id = id,
		title = title,
		start = "${date}T00:00:00.000Z",
		allDay = allDay,
		date = date,
		masterId = master,
		recurrenceFrequency = freq,
	)

	@Test
	fun `birthdays are yearly all-day events titled like one, once per series`() {
		val events = listOf(
			event("m1~2027-03-14T00:00:00.000Z", "Sam's birthday", "2027-03-14", master = "m1"),
			event("m1~2028-03-14T00:00:00.000Z", "Sam's birthday", "2028-03-14", master = "m1"),
			event("x", "Sam's birthday", "2027-04-01", freq = null),
			event("y", "Ana's birthday", "2027-05-01", allDay = false),
			event("m2~2027-06-02T00:00:00.000Z", "Soccer", "2027-06-02", master = "m2"),
			event("m3~2027-01-09T00:00:00.000Z", "🎂 Grandma’s bday", "2027-01-09", master = "m3"),
		)
		val found = BirthdayPlanner.birthdaysIn(events)
		assertEquals(
			listOf(FpBirthday("m1", "Sam", Birthday(3, 14)), FpBirthday("m3", "Grandma", Birthday(1, 9))),
			found,
		)
	}

	@Test
	fun `ics writes one yearly all-day series per contact`() {
		val ics = BirthdayIcs.write(
			listOf(contact(1, "Sam, Jr.", Birthday(3, 14, 1985)), contact(2, "Ana", Birthday(2, 29))),
			Instant.parse("2026-12-13T00:00:00Z"),
		)
		assertTrue(
			ics.contains(
				"SUMMARY:Sam\\, Jr.'s birthday\r\nDTSTART;VALUE=DATE:19850314\r\n" +
					"DTEND;VALUE=DATE:19850315\r\nRRULE:FREQ=YEARLY\r\n",
			),
		)
		assertTrue(ics.contains("DTSTART;VALUE=DATE:20000229\r\nDTEND;VALUE=DATE:20000301\r\n"))
		assertEquals(2, Regex("BEGIN:VEVENT").findAll(ics).count())
	}
}
