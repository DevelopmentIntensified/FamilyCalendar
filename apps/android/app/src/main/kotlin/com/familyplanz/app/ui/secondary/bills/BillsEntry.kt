package com.familyplanz.app.ui.secondary.bills

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.familyplanz.app.ui.nav.AppNav
import com.familyplanz.app.ui.secondary.PageEffects
import com.familyplanz.app.ui.secondary.PageScaffold
import com.familyplanz.app.ui.shell.LocalAppModules

/** The menu's Bills page: the bills of the person's Budget app. */
@Composable
fun BillsEntry(nav: AppNav) {
	val modules = LocalAppModules.current
	val vm = viewModel { modules.secondary.billsViewModel() }
	val state by vm.ui.collectAsStateWithLifecycle()
	val busy by vm.busy.collectAsStateWithLifecycle()
	PageEffects(vm)
	PageScaffold(BILLS_TITLE, nav) {
		BillsScreen(state, busy, onRetry = vm::load, onConnect = vm::connect, onDisconnect = vm::disconnect, onMarkPaid = vm::markPaid)
	}
}
