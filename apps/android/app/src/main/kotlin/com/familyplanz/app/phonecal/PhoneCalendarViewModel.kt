package com.familyplanz.app.phonecal

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.familyplanz.app.data.ApiResult
import com.familyplanz.app.data.ImportCalendarDto
import com.familyplanz.app.data.ImportSource
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.LocalDate

enum class SyncKind { IMPORT, EXPORT }

/** The inline result under the buttons: what happened, and each error by name. */
data class SyncResult(val kind: SyncKind, val line: String, val errors: List<String> = emptyList(), val ok: Boolean = errors.isEmpty())

data class PhoneCalendarUi(
	val access: CalendarAccess = CalendarAccess.ASK,
	val loading: Boolean = false,
	val deviceCalendars: List<DeviceCalendar> = emptyList(),
	/** Phone calendars ticked for import. Nothing is preselected: the user chooses. */
	val importFrom: Set<Long> = emptySet(),
	val fpCalendars: List<ImportCalendarDto> = emptyList(),
	val fpCalendarId: String? = null,
	/** Export destination; null = the app's own "FamilyPlanz" phone calendar. */
	val exportTarget: Long? = null,
	/** Both directions cover today → today + [rangeDays]. */
	val rangeDays: Int = DEFAULT_RANGE_DAYS,
	val busy: SyncKind? = null,
	val result: SyncResult? = null,
) {
	/** Any phone calendar but the app's own (importing it back would duplicate). */
	val importSources: List<DeviceCalendar> get() = deviceCalendars.filter { !it.ours }

	/** Writable phone calendars other than the app's own (offered separately as the default). */
	val exportTargets: List<DeviceCalendar> get() = deviceCalendars.filter { it.writable && !it.ours }
}

const val DEFAULT_RANGE_DAYS = 60
val RANGE_CHOICES = listOf(30, 60, 90, 180)
const val PICK_A_CALENDAR = "Pick at least one phone calendar to import from."
const val PICK_A_TARGET = "Pick the FamilyPlanz calendar to import into."

/**
 * Settings → Phone calendar. Reads nothing until calendar access is granted;
 * every provider and network call runs on [io]; the buttons show a pending
 * state at once and the result lands inline.
 */
class PhoneCalendarViewModel(
	private val sync: PhoneCalendarSync,
	private val phone: DeviceCalendarGateway,
	private val importer: ImportSource,
	private val io: CoroutineDispatcher = Dispatchers.IO,
	private val today: () -> LocalDate = LocalDate::now,
) : ViewModel() {
	private val _ui = MutableStateFlow(PhoneCalendarUi())
	val ui: StateFlow<PhoneCalendarUi> = _ui

	fun setAccess(access: CalendarAccess) {
		val before = _ui.value.access
		_ui.update { it.copy(access = access) }
		if (access == CalendarAccess.GRANTED && (before != CalendarAccess.GRANTED || _ui.value.deviceCalendars.isEmpty())) {
			load()
		}
	}

	fun load() {
		_ui.update { it.copy(loading = true) }
		viewModelScope.launch {
			val device = withContext(io) { runCatching { phone.calendars() } }
			val fp = withContext(io) { importer.calendars() }
			_ui.update { ui ->
				val fpList = (fp as? ApiResult.Ok)?.value.orEmpty()
				ui.copy(
					loading = false,
					deviceCalendars = device.getOrDefault(emptyList()),
					fpCalendars = fpList,
					fpCalendarId = ui.fpCalendarId?.takeIf { id -> fpList.any { it.id == id } } ?: fpList.firstOrNull()?.id,
					result = loadProblem(device.exceptionOrNull(), fp) ?: ui.result,
				)
			}
		}
	}

	private fun loadProblem(device: Throwable?, fp: ApiResult<*>): SyncResult? = when {
		device != null -> SyncResult(SyncKind.IMPORT, "Couldn't read your phone calendars.", listOf(device.message.orEmpty()))
		fp is ApiResult.Err -> SyncResult(SyncKind.IMPORT, "Couldn't load your FamilyPlanz calendars.", listOf(fp.error.message))
		else -> null
	}

	fun toggleImport(calendarId: Long) {
		_ui.update { ui -> ui.copy(importFrom = if (calendarId in ui.importFrom) ui.importFrom - calendarId else ui.importFrom + calendarId) }
	}

	fun chooseFpCalendar(id: String) {
		_ui.update { it.copy(fpCalendarId = id) }
	}

	fun chooseExportTarget(calendarId: Long?) {
		_ui.update { it.copy(exportTarget = calendarId) }
	}

	fun setRange(days: Int) {
		_ui.update { it.copy(rangeDays = days) }
	}

	fun dismissResult() {
		_ui.update { it.copy(result = null) }
	}

	fun runImport() {
		val ui = _ui.value
		if (ui.busy != null) return
		val target = ui.fpCalendarId
		when {
			ui.importFrom.isEmpty() -> fail(SyncKind.IMPORT, PICK_A_CALENDAR)
			target == null -> fail(SyncKind.IMPORT, PICK_A_TARGET)
			else -> run(SyncKind.IMPORT) { from, to -> sync.importFrom(ui.importFrom, from, to, target) }
		}
	}

	fun runExport() {
		val ui = _ui.value
		if (ui.busy != null) return
		run(SyncKind.EXPORT) { from, to -> sync.exportTo(ui.exportTarget, from, to) }
	}

	private fun fail(kind: SyncKind, line: String) {
		_ui.update { it.copy(result = SyncResult(kind, line, ok = false)) }
	}

	private fun run(kind: SyncKind, block: suspend (LocalDate, LocalDate) -> SyncReport) {
		val from = today()
		val to = from.plusDays(_ui.value.rangeDays.toLong())
		_ui.update { it.copy(busy = kind, result = null) }
		viewModelScope.launch {
			val report = withContext(io) {
				try {
					block(from, to)
				} catch (e: SecurityException) {
					SyncReport(errors = listOf(e.message ?: "Calendar access was refused."))
				} catch (e: IllegalStateException) {
					SyncReport(errors = listOf(e.message ?: "The phone calendar refused the change."))
				}
			}
			val line = if (kind == SyncKind.IMPORT) SyncCopy.importLine(report) else SyncCopy.exportLine(report)
			_ui.update { it.copy(busy = null, result = SyncResult(kind, line, report.errors)) }
		}
	}
}
