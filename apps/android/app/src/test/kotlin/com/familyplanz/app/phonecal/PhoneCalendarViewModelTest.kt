package com.familyplanz.app.phonecal

import android.os.Looper
import com.familyplanz.app.data.ApiResult
import com.familyplanz.app.data.EventDto
import kotlinx.coroutines.Dispatchers
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/** The Phone calendar section's state machine over fakes: access, pickers, import, export, results. */
@RunWith(RobolectricTestRunner::class)
class PhoneCalendarViewModelTest {
	private val zone = ZoneId.of("America/Chicago")
	private val today = LocalDate.parse("2026-12-08")
	private val phone = FakeGateway().apply {
		calendarList = listOf(
			DeviceCalendar(10, "Personal", "me@example.com", "com.google", writable = true),
			DeviceCalendar(11, "Holidays", "me@example.com", "com.google", writable = false),
			DeviceCalendar(77, "FamilyPlanz", "FamilyPlanz", "LOCAL", writable = true, ours = true),
		)
		events += DeviceEvent(1, 10, "Dentist", ms("2026-12-09T15:00:00Z"), ms("2026-12-09T16:00:00Z"), false)
	}
	private val server = FakeImportServer()
	private val swim = EventDto(id = "e", title = "Swim", start = "2026-12-10T15:00:00Z")
	private val fpEvents = FamilyPlanzEvents { _, _ -> ApiResult.Ok(listOf(swim)) }
	private val vm = PhoneCalendarViewModel(
		sync = PhoneCalendarSync(phone, MemorySyncMapStore(), server, fpEvents, zone),
		phone = phone,
		importer = server,
		io = Dispatchers.Unconfined,
		today = { today },
	)

	private fun ms(iso: String) = Instant.parse(iso).toEpochMilli()

	private fun idle() {
		val looper = shadowOf(Looper.getMainLooper())
		repeat(20) {
			looper.idle()
			Thread.sleep(5)
		}
	}

	@Test
	fun `nothing is read before access is granted`() {
		idle()
		assertEquals(CalendarAccess.ASK, vm.ui.value.access)
		assertTrue(vm.ui.value.deviceCalendars.isEmpty())
	}

	@Test
	fun `granting access loads phone and FamilyPlanz calendars with sensible defaults`() {
		vm.setAccess(CalendarAccess.GRANTED)
		idle()
		val ui = vm.ui.value
		assertEquals(listOf(10L, 11L), ui.importSources.map { it.id })
		assertEquals(listOf(10L), ui.exportTargets.map { it.id })
		assertEquals("cal-1", ui.fpCalendarId)
		assertNull(ui.exportTarget)
		assertEquals(60, ui.rangeDays)
		assertEquals(emptySet<Long>(), ui.importFrom)
	}

	@Test
	fun `import without a picked calendar explains instead of running`() {
		vm.setAccess(CalendarAccess.GRANTED)
		idle()
		vm.runImport()
		idle()
		assertEquals(PICK_A_CALENDAR, vm.ui.value.result?.line)
		assertFalse(vm.ui.value.result!!.ok)
		assertEquals(0, server.previews)
	}

	@Test
	fun `import reports the count and clears the busy state`() {
		vm.setAccess(CalendarAccess.GRANTED)
		idle()
		vm.toggleImport(10)
		vm.runImport()
		idle()
		assertNull(vm.ui.value.busy)
		assertEquals("Imported 1 event into FamilyPlanz.", vm.ui.value.result?.line)
		assertTrue(vm.ui.value.result!!.ok)
	}

	@Test
	fun `export to the FamilyPlanz calendar reports what it wrote`() {
		vm.setAccess(CalendarAccess.GRANTED)
		idle()
		vm.runExport()
		idle()
		assertEquals("Exported 1 new event to your phone.", vm.ui.value.result?.line)
		assertEquals(FakeGateway.LOCAL_ID, phone.rows.values.single().first)
	}

	@Test
	fun `export can target a chosen phone calendar and a longer range`() {
		vm.setAccess(CalendarAccess.GRANTED)
		idle()
		vm.chooseExportTarget(10)
		vm.setRange(90)
		vm.runExport()
		idle()
		assertEquals(10L, phone.rows.values.single().first)
		assertEquals(90, vm.ui.value.rangeDays)
	}

	@Test
	fun `a provider failure is shown, not thrown`() {
		val broken = object : DeviceCalendarGateway by phone {
			override fun ensureLocalCalendar(): Long = throw SecurityException("no WRITE_CALENDAR")
		}
		val vm2 = PhoneCalendarViewModel(PhoneCalendarSync(broken, MemorySyncMapStore(), server, fpEvents, zone), broken, server,
			Dispatchers.Unconfined) { today }
		vm2.setAccess(CalendarAccess.GRANTED)
		idle()
		vm2.runExport()
		idle()
		assertFalse(vm2.ui.value.result!!.ok)
		assertEquals(listOf("no WRITE_CALENDAR"), vm2.ui.value.result!!.errors)
	}
}
