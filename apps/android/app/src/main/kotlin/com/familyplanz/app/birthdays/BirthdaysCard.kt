package com.familyplanz.app.birthdays

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.familyplanz.app.phonecal.CalendarAccess
import com.familyplanz.app.phonecal.openAppSettings
import com.familyplanz.app.ui.FpOutlineButton
import com.familyplanz.app.ui.FpPrimaryButton
import com.familyplanz.app.ui.account.AccountCard
import com.familyplanz.app.ui.account.SectionLabel
import com.familyplanz.app.ui.shell.LocalAppModules
import com.familyplanz.app.ui.theme.FpTheme

/** Reading for import, writing for export (a new birthday row only). */
val CONTACTS_PERMISSIONS = arrayOf(Manifest.permission.READ_CONTACTS, Manifest.permission.WRITE_CONTACTS)

data class BirthdaysActions(
	val onAllow: () -> Unit = {},
	val onOpenAppSettings: () -> Unit = {},
	val onFpCalendar: (String) -> Unit = {},
	val onImport: () -> Unit = {},
	val onExport: () -> Unit = {},
)

/** The Contact birthdays card, wired: permission prompt, view model and the resume re-check. */
@Composable
fun BirthdaysSlot() {
	val modules = LocalAppModules.current
	val context = LocalContext.current
	val vm = viewModel { modules.birthdays.viewModel(context.applicationContext) }
	val store = remember { modules.birthdays.store(context.applicationContext) }
	val ui by vm.ui.collectAsStateWithLifecycle()
	var checks by rememberSaveable { mutableIntStateOf(0) }
	val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
		store.markAskedForPermission()
		checks++
	}
	LifecycleResumeEffect(Unit) {
		checks++
		onPauseOrDispose { }
	}
	val access = remember(checks) { contactsAccessOf(context, store.askedForPermission()) }
	LaunchedEffect(access) { vm.setAccess(access) }
	BirthdaysCard(
		ui = ui.copy(access = access),
		actions = BirthdaysActions(
			onAllow = { launcher.launch(CONTACTS_PERMISSIONS) },
			onOpenAppSettings = { openAppSettings(context) },
			onFpCalendar = vm::chooseFpCalendar,
			onImport = vm::runImport,
			onExport = vm::runExport,
		),
	)
}

/** Stateless, for previews and UI tests. */
@Composable
fun BirthdaysCard(ui: BirthdaysUi, actions: BirthdaysActions) {
	AccountCard(BirthdayCopy.TITLE) {
		Text(BirthdayCopy.INTRO, style = MaterialTheme.typography.bodySmall, color = FpTheme.colors.textMuted)
		when (ui.access) {
			CalendarAccess.GRANTED -> Controls(ui, actions)
			CalendarAccess.BLOCKED -> {
				Text(BirthdayCopy.BLOCKED, style = MaterialTheme.typography.bodyMedium, color = FpTheme.colors.textBody)
				FpPrimaryButton(onClick = actions.onOpenAppSettings, modifier = Modifier.fillMaxWidth()) { Text("Open app settings") }
			}
			CalendarAccess.ASK, CalendarAccess.DENIED -> {
				Text(BirthdayCopy.RATIONALE, style = MaterialTheme.typography.bodyMedium, color = FpTheme.colors.textBody)
				FpPrimaryButton(onClick = actions.onAllow, modifier = Modifier.fillMaxWidth()) { Text("Allow contacts access") }
			}
		}
	}
}

@Composable
private fun Controls(ui: BirthdaysUi, actions: BirthdaysActions) {
	val idle = ui.busy == null
	SectionLabel("FROM CONTACTS")
	if (ui.fpCalendars.size > 1) {
		Text("Into", style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold, color = FpTheme.colors.textStrong)
		ui.fpCalendars.forEach { cal ->
			Row(
				modifier = Modifier.fillMaxWidth().heightIn(min = 44.dp).clickable { actions.onFpCalendar(cal.id) },
				verticalAlignment = Alignment.CenterVertically,
			) {
				RadioButton(selected = cal.id == ui.fpCalendarId, onClick = { actions.onFpCalendar(cal.id) })
				Text(cal.name, style = MaterialTheme.typography.bodyMedium, color = FpTheme.colors.textBody,
					modifier = Modifier.weight(1f).padding(start = 4.dp))
			}
		}
	}
	FpPrimaryButton(onClick = actions.onImport, enabled = idle, modifier = Modifier.fillMaxWidth()) {
		Text(if (ui.busy == BirthdayDirection.IMPORT) "Adding birthdays…" else "Add contact birthdays to FamilyPlanz")
	}
	SectionLabel("TO CONTACTS")
	Text(BirthdayCopy.EXPORT_NOTE, style = MaterialTheme.typography.bodySmall, color = FpTheme.colors.textMuted)
	FpOutlineButton(onClick = actions.onExport, enabled = idle, modifier = Modifier.fillMaxWidth()) {
		Text(if (ui.busy == BirthdayDirection.EXPORT) "Adding birthdays…" else "Add FamilyPlanz birthdays to contacts")
	}
	ui.result?.let { result ->
		Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
			Text(
				result.line,
				style = MaterialTheme.typography.bodyMedium,
				fontWeight = FontWeight.SemiBold,
				color = if (result.ok) FpTheme.colors.textStrong else MaterialTheme.colorScheme.error,
			)
			result.details.take(MAX_DETAILS).forEach {
				Text(it, style = MaterialTheme.typography.bodySmall, color = FpTheme.colors.textMuted)
			}
			if (result.details.size > MAX_DETAILS) {
				Text("and ${result.details.size - MAX_DETAILS} more", style = MaterialTheme.typography.bodySmall, color = FpTheme.colors.textMuted)
			}
		}
	}
}

private const val MAX_DETAILS = 6

/** Contacts permission state now, from the system and the remembered first ask. */
fun contactsAccessOf(context: Context, askedBefore: Boolean): CalendarAccess {
	val granted = CONTACTS_PERMISSIONS.all { ContextCompat.checkSelfPermission(context, it) == PackageManager.PERMISSION_GRANTED }
	val activity = context.findActivity()
	val rationale = activity != null && CONTACTS_PERMISSIONS.any { ActivityCompat.shouldShowRequestPermissionRationale(activity, it) }
	return CalendarAccess.of(granted, askedBefore, rationale)
}

private tailrec fun Context.findActivity(): Activity? = when (this) {
	is Activity -> this
	is ContextWrapper -> baseContext.findActivity()
	else -> null
}
