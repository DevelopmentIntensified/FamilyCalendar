package com.familyplanz.app.phonecal

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import com.familyplanz.app.data.ImportCalendarDto
import com.familyplanz.app.ui.account.AccountSection
import com.familyplanz.app.ui.theme.FamilyPlanzTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** Settings → Phone calendar: the permission states, the pickers and the one-time setup card. */
@RunWith(RobolectricTestRunner::class)
@Config(qualifiers = "w411dp-h2400dp")
class PhoneCalendarCardTest {
	@get:Rule
	val rule = createComposeRule()

	private val taps = mutableListOf<String>()

	private val actions = PhoneCalendarActions(
		onAllow = { taps += "allow" },
		onOpenAppSettings = { taps += "settings" },
		onToggleImport = { taps += "toggle:$it" },
		onExportTarget = { taps += "target:$it" },
		onImport = { taps += "import" },
		onExport = { taps += "export" },
	)

	private fun show(ui: PhoneCalendarUi) {
		rule.setContent {
			FamilyPlanzTheme { Column(Modifier.verticalScroll(rememberScrollState())) { PhoneCalendarCard(ui, actions) } }
		}
	}

	@Test
	fun `the section is addressable as account#phone`() {
		assertEquals(AccountSection.PHONE_CALENDAR, AccountSection.fromHash("/account#phone"))
	}

	@Test
	fun `before access the card explains why and asks`() {
		show(PhoneCalendarUi(access = CalendarAccess.ASK))
		rule.onNodeWithText(SyncCopy.RATIONALE).assertExists()
		rule.onNodeWithText("Allow calendar access").performClick()
		assertEquals(listOf("allow"), taps)
	}

	@Test
	fun `a permanent denial links to the app's settings`() {
		show(PhoneCalendarUi(access = CalendarAccess.BLOCKED))
		rule.onNodeWithText(SyncCopy.BLOCKED).assertExists()
		rule.onNodeWithText("Open app settings").performClick()
		assertEquals(listOf("settings"), taps)
	}

	@Test
	fun `with access the pickers, buttons and result show`() {
		show(
			PhoneCalendarUi(
				access = CalendarAccess.GRANTED,
				deviceCalendars = listOf(
					DeviceCalendar(10, "Personal", "me@example.com", "com.google", writable = true),
					DeviceCalendar(77, "FamilyPlanz", "FamilyPlanz", "LOCAL", writable = true, ours = true),
				),
				fpCalendars = listOf(ImportCalendarDto("c1", "Personal Calendar")),
				fpCalendarId = "c1",
				result = SyncResult(SyncKind.EXPORT, "Exported 2 new events to your phone."),
			),
		)
		// The first match is the import list; the export list repeats writable calendars below it.
		rule.onAllNodesWithText("Personal · me@example.com", useUnmergedTree = true)[0].performScrollTo().performClick()
		rule.onNodeWithText("Import to FamilyPlanz").performScrollTo().performClick()
		rule.onNodeWithText("Export to phone").performScrollTo().performClick()
		rule.onNodeWithText("Exported 2 new events to your phone.").performScrollTo().assertExists()
		assertTrue(taps.containsAll(listOf("toggle:10", "import", "export")))
	}

	@Test
	fun `a running sync shows its pending label at once`() {
		show(PhoneCalendarUi(access = CalendarAccess.GRANTED, busy = SyncKind.IMPORT))
		rule.onNodeWithText("Importing…").performScrollTo().assertExists()
	}

	@Test
	fun `the setup card offers connect and not now`() {
		var connected = 0
		var later = 0
		rule.setContent { FamilyPlanzTheme { PhoneCalendarSetupCard(onConnect = { connected++ }, onNotNow = { later++ }) } }
		rule.onNodeWithText(SyncCopy.SETUP_TITLE).assertExists()
		rule.onNodeWithText("Connect phone calendar").performClick()
		rule.onNodeWithText("Not now").performClick()
		assertEquals(1 to 1, connected to later)
	}
}
