package com.familyplanz.app.ui.secondary.bills

import androidx.lifecycle.viewModelScope
import com.familyplanz.app.data.ApiResult
import com.familyplanz.app.data.BudgetBillDto
import com.familyplanz.app.data.BudgetConnectionDto
import com.familyplanz.app.data.BudgetSource
import com.familyplanz.app.ui.secondary.Load
import com.familyplanz.app.ui.secondary.PageViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch

/** What the Bills page shows: whether Budget is connected and, when it is, the bills. */
data class BillsUi(val connection: BudgetConnectionDto = BudgetConnectionDto(), val bills: List<BudgetBillDto> = emptyList())

/** Bills (`/calendar/bills`): the person's Budget bills, connect form, mark paid. The token is never kept here. */
class BillsViewModel(private val source: BudgetSource) : PageViewModel() {
	private val _ui = MutableStateFlow<Load<BillsUi>>(Load.Loading)
	val ui: StateFlow<Load<BillsUi>> = _ui

	private val _busy = MutableStateFlow(false)
	val busy: StateFlow<Boolean> = _busy

	init {
		load()
	}

	fun load() {
		_ui.value = Load.Loading
		viewModelScope.launch {
			when (val c = source.connection()) {
				is ApiResult.Err -> _ui.value = Load.Failed(describe(c.error))
				is ApiResult.Ok -> _ui.value = Load.Loaded(loadBills(c.value))
			}
		}
	}

	private suspend fun loadBills(connection: BudgetConnectionDto): BillsUi {
		if (!connection.connected) return BillsUi(connection)
		return when (val b = source.bills()) {
			is ApiResult.Ok -> BillsUi(connection, b.value)
			is ApiResult.Err -> {
				showSnack(describe(b.error))
				BillsUi(connection)
			}
		}
	}

	fun connect(baseUrl: String, token: String) {
		viewModelScope.launch {
			_busy.value = true
			when (val r = source.connect(baseUrl, token)) {
				is ApiResult.Err -> showSnack(describe(r.error))
				is ApiResult.Ok -> _ui.value = Load.Loaded(loadBills(r.value))
			}
			_busy.value = false
		}
	}

	fun disconnect() {
		viewModelScope.launch {
			when (val r = source.disconnect()) {
				is ApiResult.Err -> showSnack(describe(r.error))
				is ApiResult.Ok -> _ui.value = Load.Loaded(BillsUi())
			}
		}
	}

	fun markPaid(id: String) {
		val before = (_ui.value as? Load.Loaded)?.value ?: return
		_ui.value = Load.Loaded(before.copy(bills = before.bills.map { if (it.id == id) it.copy(paid = true, overdue = false) else it }))
		viewModelScope.launch {
			when (val r = source.markPaid(id)) {
				is ApiResult.Err -> {
					_ui.value = Load.Loaded(before)
					showSnack(describe(r.error))
				}
				is ApiResult.Ok -> (_ui.value as? Load.Loaded)?.value?.let { now ->
					_ui.value = Load.Loaded(now.copy(bills = now.bills.map { if (it.id == id) r.value else it }))
				}
			}
		}
	}
}
