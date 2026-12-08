package com.familyplanz.app.phonecal

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test

class PhoneCalendarCopyTest {
	@Test
	fun `access follows grant, first ask, rationale and permanent denial`() {
		assertEquals(CalendarAccess.GRANTED, CalendarAccess.of(granted = true, askedBefore = true, showRationale = false))
		assertEquals(CalendarAccess.ASK, CalendarAccess.of(granted = false, askedBefore = false, showRationale = false))
		assertEquals(CalendarAccess.DENIED, CalendarAccess.of(granted = false, askedBefore = true, showRationale = true))
		assertEquals(CalendarAccess.BLOCKED, CalendarAccess.of(granted = false, askedBefore = true, showRationale = false))
	}

	@Test
	fun `import result names what happened`() {
		assertEquals("Imported 3 events into FamilyPlanz · 2 skipped (already there).", SyncCopy.importLine(SyncReport(written = 3, skipped = 2)))
		assertEquals("Imported 1 event into FamilyPlanz.", SyncCopy.importLine(SyncReport(written = 1)))
		assertEquals("Nothing new to import · 4 skipped (already there).", SyncCopy.importLine(SyncReport(skipped = 4)))
		assertEquals("Nothing to import in that range.", SyncCopy.importLine(SyncReport()))
	}

	@Test
	fun `export result counts new and updated rows`() {
		assertEquals(
			"Exported 2 new and updated 5 events on your phone · 1 skipped.",
			SyncCopy.exportLine(SyncReport(written = 2, updated = 5, skipped = 1)),
		)
		assertEquals("Exported 1 new event to your phone.", SyncCopy.exportLine(SyncReport(written = 1)))
		assertEquals("Updated 3 events on your phone.", SyncCopy.exportLine(SyncReport(updated = 3)))
		assertEquals("No FamilyPlanz events in that range.", SyncCopy.exportLine(SyncReport()))
	}

	@Test
	fun `errors are counted in the line`() {
		assertEquals(
			"Imported 1 event into FamilyPlanz · 2 errors.",
			SyncCopy.importLine(SyncReport(written = 1, errors = listOf("a", "b"))),
		)
	}

	@Test
	fun `copy never carries family emoji outside the approved set`() {
		val all = listOf(SyncCopy.SETUP_TITLE, SyncCopy.SETUP_BODY, SyncCopy.RATIONALE, SyncCopy.BLOCKED)
		// Written as code points so the banned glyphs never appear in the source itself.
		val banned = listOf(0x1F3F3, 0x26A7, 0x1F46B, 0x1F46C, 0x1F46D).map { String(Character.toChars(it)) }
		all.forEach { text -> banned.forEach { assertFalse(text.contains(it)) } }
	}
}
