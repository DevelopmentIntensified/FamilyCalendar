package com.familyplanz.app.birthdays

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.LocalDate

class BirthdayModelTest {
	@Test
	fun `contact START_DATE shapes parse`() {
		assertEquals(Birthday(3, 14, 1985), Birthday.parse("1985-03-14"))
		assertEquals(Birthday(3, 14, 1985), Birthday.parse("19850314"))
		assertEquals(Birthday(3, 14, 1985), Birthday.parse("1985-03-14T00:00:00Z"))
		assertEquals(Birthday(3, 14), Birthday.parse("--03-14"))
		assertEquals(Birthday(3, 14), Birthday.parse("--0314"))
		assertEquals(Birthday(3, 14, 1985), Birthday.parse("3/14/1985"))
		assertEquals(Birthday(12, 1), Birthday.parse("12/1"))
	}

	@Test
	fun `unreadable or impossible days are null`() {
		assertNull(Birthday.parse(null))
		assertNull(Birthday.parse(""))
		assertNull(Birthday.parse("next tuesday"))
		assertNull(Birthday.parse("1985-04-31"))
		assertNull(Birthday.parse("--13-01"))
	}

	@Test
	fun `a placeholder year 1604 (some phones) counts as no year`() {
		assertEquals(Birthday(5, 2), Birthday.parse("1604-05-02"))
	}

	@Test
	fun `29 February keeps with or without a leap year`() {
		assertEquals(Birthday(2, 29), Birthday.parse("--02-29"))
		assertEquals(Birthday(2, 29, 1999), Birthday.parse("1999-02-29"))
		assertEquals(LocalDate.of(2000, 2, 29), Birthday(2, 29).seriesStart())
	}

	@Test
	fun `contact value and series start`() {
		assertEquals("1985-03-14", Birthday(3, 14, 1985).contactValue())
		assertEquals("--03-04", Birthday(3, 4).contactValue())
		assertEquals(LocalDate.of(1985, 3, 14), Birthday(3, 14, 1985).seriesStart())
		assertEquals(LocalDate.of(2000, 3, 14), Birthday(3, 14).seriesStart())
	}

	@Test
	fun `birthday titles name the person`() {
		assertEquals("Sam", BirthdayTitles.nameIn("Sam's birthday"))
		assertEquals("Sam Lee", BirthdayTitles.nameIn("Sam Lee’s Birthday"))
		assertEquals("James", BirthdayTitles.nameIn("James' birthday"))
		assertEquals("Grandma", BirthdayTitles.nameIn("🎂 Grandma's bday!"))
		assertEquals("Ana", BirthdayTitles.nameIn("Birthday: Ana"))
		assertEquals("Ana", BirthdayTitles.nameIn("Birthday - Ana"))
		assertEquals("Mom", BirthdayTitles.nameIn("Mom birthday"))
	}

	@Test
	fun `titles that are not one person's birthday are ignored`() {
		assertNull(BirthdayTitles.nameIn("Sam's birthday party"))
		assertNull(BirthdayTitles.nameIn("Birthday"))
		assertNull(BirthdayTitles.nameIn("My birthday"))
		assertNull(BirthdayTitles.nameIn("Happy birthday"))
		assertNull(BirthdayTitles.nameIn("Dentist"))
		assertNull(BirthdayTitles.nameIn(null))
	}

	@Test
	fun `title round-trips and names compare loosely`() {
		assertEquals("Zoë Smith", BirthdayTitles.nameIn(BirthdayTitles.titleFor("Zoë Smith")))
		assertEquals(BirthdayTitles.matchKey("zoe  SMITH"), BirthdayTitles.matchKey("Zoë Smith"))
		assertEquals(BirthdayTitles.matchKey("O'Neil, Pat"), BirthdayTitles.matchKey("o neil pat"))
	}
}
