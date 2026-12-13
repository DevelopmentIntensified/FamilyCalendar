package com.familyplanz.app.birthdays

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.familyplanz.app.data.ApiResult
import com.familyplanz.app.data.ImportCalendarDto
import com.familyplanz.app.data.ImportSource
import com.familyplanz.app.phonecal.CalendarAccess
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

data class BirthdaysUi(
	/** Contacts permission, in the same four states as calendar access. */
	val access: CalendarAccess = CalendarAccess.ASK,
	val fpCalendars: List<ImportCalendarDto> = emptyList(),
	val fpCalendarId: String? = null,
	val busy: BirthdayDirection? = null,
	val result: BirthdayResult? = null,
)

/**
 * Settings → Phone calendar → Contact birthdays. Nothing is read until the
 * user grants contacts access and taps a button; both directions are
 * explicit, one tap each.
 */
class BirthdaysViewModel(
	private val sync: BirthdaySync,
	private val importer: ImportSource,
	private val io: CoroutineDispatcher = Dispatchers.IO,
) : ViewModel() {
	private val _ui = MutableStateFlow(BirthdaysUi())
	val ui: StateFlow<BirthdaysUi> = _ui

	fun setAccess(access: CalendarAccess) {
		val before = _ui.value.access
		_ui.update { it.copy(access = access) }
		if (access == CalendarAccess.GRANTED && (before != CalendarAccess.GRANTED || _ui.value.fpCalendars.isEmpty())) loadCalendars()
	}

	private fun loadCalendars() {
		viewModelScope.launch {
			val fp = withContext(io) { importer.calendars() }
			_ui.update { ui ->
				when (fp) {
					is ApiResult.Ok -> ui.copy(
						fpCalendars = fp.value,
						fpCalendarId = ui.fpCalendarId?.takeIf { id -> fp.value.any { it.id == id } } ?: fp.value.firstOrNull()?.id,
					)
					is ApiResult.Err -> ui.copy(
						result = BirthdayResult(BirthdayDirection.IMPORT, "Couldn't load your FamilyPlanz calendars.", listOf(fp.error.message), ok = false),
					)
				}
			}
		}
	}

	fun chooseFpCalendar(id: String) {
		_ui.update { it.copy(fpCalendarId = id) }
	}

	fun runImport() {
		val target = _ui.value.fpCalendarId
		if (target == null) {
			_ui.update { it.copy(result = BirthdayResult(BirthdayDirection.IMPORT, BirthdayCopy.PICK_A_CALENDAR, ok = false)) }
			return
		}
		run(BirthdayDirection.IMPORT) { sync.importInto(target) }
	}

	fun runExport() = run(BirthdayDirection.EXPORT) { sync.exportToContacts() }

	private fun run(direction: BirthdayDirection, block: suspend () -> BirthdayReport) {
		if (_ui.value.busy != null) return
		_ui.update { it.copy(busy = direction, result = null) }
		viewModelScope.launch {
			val report = withContext(io) {
				try {
					block()
				} catch (e: SecurityException) {
					BirthdayReport(errors = listOf(e.message ?: "Contacts access was refused."))
				} catch (e: IllegalStateException) {
					BirthdayReport(errors = listOf(e.message ?: "Your contacts refused the change."))
				}
			}
			_ui.update { it.copy(busy = null, result = BirthdayCopy.result(direction, report)) }
		}
	}
}
