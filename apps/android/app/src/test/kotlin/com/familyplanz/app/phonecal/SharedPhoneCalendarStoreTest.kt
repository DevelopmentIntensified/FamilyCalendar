package com.familyplanz.app.phonecal

import android.content.Context
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment

/** The mappings and the setup flag survive a new store instance (process restart). */
@RunWith(RobolectricTestRunner::class)
class SharedPhoneCalendarStoreTest {
	private val context: Context = RuntimeEnvironment.getApplication()

	@Test
	fun `mappings persist across instances and merge`() {
		val a = SharedPhoneCalendarStore(context)
		a.recordImported(mapOf("1@100" to "fp-1"))
		a.recordImported(mapOf("2@200" to "fp-2"))
		a.recordExported(77, mapOf("fp-9" to 5L))
		a.recordExported(20, mapOf("fp-8" to 6L))

		val b = SharedPhoneCalendarStore(context)
		assertEquals(mapOf("1@100" to "fp-1", "2@200" to "fp-2"), b.imported())
		assertEquals(mapOf("fp-9" to 5L), b.exported(77))
		assertEquals(setOf(5L, 6L), b.exportedEventIds())
	}

	@Test
	fun `the setup prompt is shown once`() {
		val prefs = SharedPhoneCalendarPrefs(context)
		assertFalse(prefs.setupPromptDone())
		prefs.markSetupPromptDone()
		assertTrue(SharedPhoneCalendarPrefs(context).setupPromptDone())
	}

	@Test
	fun `a refused permission is remembered so a later refusal reads as permanent`() {
		val prefs = SharedPhoneCalendarPrefs(context)
		assertFalse(prefs.askedForPermission())
		prefs.markAskedForPermission()
		assertTrue(SharedPhoneCalendarPrefs(context).askedForPermission())
	}
}
