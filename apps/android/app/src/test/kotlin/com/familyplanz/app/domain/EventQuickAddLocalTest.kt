package com.familyplanz.app.domain

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.LocalDate

class EventQuickAddLocalTest {
	// Tuesday 2026-12-29.
	private val today = LocalDate.of(2026, 12, 29)

	@Test
	fun `the_screenshot_phrase_fills_title_date_and_location`() {
		val p = EventQuickAddLocal.parse("new years eve party at my house on Thursday", today)!!
		assertEquals("New years eve party", p.title)
		assertEquals("2026-12-31", p.date)
		assertEquals("House", p.location)
	}

	@Test
	fun `a_time_and_a_day_are_read`() {
		val p = EventQuickAddLocal.parse("Lunch Friday at noon with John", today)!!
		assertEquals("2027-01-01", p.date)
		assertEquals("12:00", p.startTime)
	}

	@Test
	fun `pm_times_and_tomorrow`() {
		val p = EventQuickAddLocal.parse("dentist tomorrow 3:30pm", today)!!
		assertEquals("2026-12-30", p.date)
		assertEquals("15:30", p.startTime)
	}

	@Test
	fun `blank_input_gives_nothing`() {
		assertNull(EventQuickAddLocal.parse("   ", today))
	}
}
