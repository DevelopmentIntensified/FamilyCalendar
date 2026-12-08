package com.familyplanz.app.phonecal

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Checkbox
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
import com.familyplanz.app.ui.FpOutlineButton
import com.familyplanz.app.ui.FpPrimaryButton
import com.familyplanz.app.ui.account.AccountCard
import com.familyplanz.app.ui.account.AccountChoiceRow
import com.familyplanz.app.ui.account.SectionLabel
import com.familyplanz.app.ui.shell.LocalAppModules
import com.familyplanz.app.ui.theme.FpTheme

/** Both calendar permissions: reading for import, writing for export. */
val CALENDAR_PERMISSIONS = arrayOf(Manifest.permission.READ_CALENDAR, Manifest.permission.WRITE_CALENDAR)

/** One callback per control of the Phone calendar card. */
data class PhoneCalendarActions(
	val onAllow: () -> Unit = {},
	val onOpenAppSettings: () -> Unit = {},
	val onToggleImport: (Long) -> Unit = {},
	val onFpCalendar: (String) -> Unit = {},
	val onExportTarget: (Long?) -> Unit = {},
	val onRange: (Int) -> Unit = {},
	val onImport: () -> Unit = {},
	val onExport: () -> Unit = {},
)

/** Settings → Phone calendar, wired: permission prompts, the ViewModel and the resume re-check. */
@Composable
fun PhoneCalendarSlot() {
	val modules = LocalAppModules.current
	val context = LocalContext.current
	val vm = viewModel { modules.phoneCalendar.viewModel(context.applicationContext) }
	val prefs = remember { modules.phoneCalendar.prefs(context.applicationContext) }
	val ui by vm.ui.collectAsStateWithLifecycle()
	var checks by rememberSaveable { mutableIntStateOf(0) }
	val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
		prefs.markAskedForPermission()
		checks++
	}
	LifecycleResumeEffect(Unit) {
		checks++
		onPauseOrDispose { }
	}
	// Re-read on every resume (back from the app's settings page) and after the system prompt answers.
	val access = remember(checks) { calendarAccessOf(context, prefs) }
	LaunchedEffect(access) { vm.setAccess(access) }
	PhoneCalendarCard(
		ui = ui.copy(access = access),
		actions = PhoneCalendarActions(
			onAllow = { launcher.launch(CALENDAR_PERMISSIONS) },
			onOpenAppSettings = { openAppSettings(context) },
			onToggleImport = vm::toggleImport,
			onFpCalendar = vm::chooseFpCalendar,
			onExportTarget = vm::chooseExportTarget,
			onRange = vm::setRange,
			onImport = vm::runImport,
			onExport = vm::runExport,
		),
	)
}

/** The card itself, stateless (previews and UI tests drive it directly). */
@Composable
fun PhoneCalendarCard(ui: PhoneCalendarUi, actions: PhoneCalendarActions) {
	AccountCard("Phone calendar") {
		Text(
			"Import events from your phone's calendars into FamilyPlanz, or export your FamilyPlanz events to your phone. " +
				"Running either again updates instead of duplicating.",
			style = MaterialTheme.typography.bodySmall,
			color = FpTheme.colors.textMuted,
		)
		when (ui.access) {
			CalendarAccess.GRANTED -> SyncControls(ui, actions)
			CalendarAccess.BLOCKED -> {
				Text(SyncCopy.BLOCKED, style = MaterialTheme.typography.bodyMedium, color = FpTheme.colors.textBody)
				FpPrimaryButton(onClick = actions.onOpenAppSettings, modifier = Modifier.fillMaxWidth()) { Text("Open app settings") }
			}
			CalendarAccess.ASK, CalendarAccess.DENIED -> {
				Text(SyncCopy.RATIONALE, style = MaterialTheme.typography.bodyMedium, color = FpTheme.colors.textBody)
				FpPrimaryButton(onClick = actions.onAllow, modifier = Modifier.fillMaxWidth()) { Text("Allow calendar access") }
			}
		}
	}
}

@Composable
private fun SyncControls(ui: PhoneCalendarUi, actions: PhoneCalendarActions) {
	val idle = ui.busy == null
	AccountChoiceRow(
		label = "Range (from today)",
		options = RANGE_CHOICES.map { it.toString() to "$it days" },
		selected = ui.rangeDays.toString(),
		onSelect = { actions.onRange(it.toInt()) },
	)
	SectionLabel("IMPORT FROM PHONE")
	if (ui.loading) {
		Text("Loading your calendars…", style = MaterialTheme.typography.bodySmall, color = FpTheme.colors.textMuted)
	} else if (ui.importSources.isEmpty()) {
		Text("No calendars found on this phone.", style = MaterialTheme.typography.bodySmall, color = FpTheme.colors.textMuted)
	}
	ui.importSources.forEach { cal ->
		ChoiceLine(calendarLabel(cal), selected = cal.id in ui.importFrom, radio = false) { actions.onToggleImport(cal.id) }
	}
	if (ui.fpCalendars.size > 1) {
		Text("Into", style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold, color = FpTheme.colors.textStrong)
		ui.fpCalendars.forEach { cal ->
			ChoiceLine(cal.name, selected = cal.id == ui.fpCalendarId, radio = true) { actions.onFpCalendar(cal.id) }
		}
	}
	FpPrimaryButton(onClick = actions.onImport, enabled = idle, modifier = Modifier.fillMaxWidth()) {
		Text(if (ui.busy == SyncKind.IMPORT) "Importing…" else "Import to FamilyPlanz")
	}
	SectionLabel("EXPORT TO PHONE")
	ChoiceLine(OWN_CALENDAR_LABEL, selected = ui.exportTarget == null, radio = true) { actions.onExportTarget(null) }
	ui.exportTargets.forEach { cal ->
		ChoiceLine(calendarLabel(cal), selected = cal.id == ui.exportTarget, radio = true) { actions.onExportTarget(cal.id) }
	}
	FpOutlineButton(onClick = actions.onExport, enabled = idle, modifier = Modifier.fillMaxWidth()) {
		Text(if (ui.busy == SyncKind.EXPORT) "Exporting…" else "Export to phone")
	}
	ui.result?.let { ResultBlock(it) }
}

@Composable
private fun ResultBlock(result: SyncResult) {
	Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
		Text(
			result.line,
			style = MaterialTheme.typography.bodyMedium,
			fontWeight = FontWeight.SemiBold,
			color = if (result.ok) FpTheme.colors.textStrong else MaterialTheme.colorScheme.error,
		)
		result.errors.take(MAX_ERRORS_SHOWN).forEach {
			Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
		}
		if (result.errors.size > MAX_ERRORS_SHOWN) {
			Text("and ${result.errors.size - MAX_ERRORS_SHOWN} more", style = MaterialTheme.typography.bodySmall,
				color = MaterialTheme.colorScheme.error)
		}
	}
}

@Composable
private fun ChoiceLine(label: String, selected: Boolean, radio: Boolean, onClick: () -> Unit) {
	Row(
		modifier = Modifier.fillMaxWidth().heightIn(min = 44.dp).clickable(onClick = onClick),
		verticalAlignment = Alignment.CenterVertically,
	) {
		if (radio) RadioButton(selected = selected, onClick = onClick) else Checkbox(checked = selected, onCheckedChange = { onClick() })
		Text(label, style = MaterialTheme.typography.bodyMedium, color = FpTheme.colors.textBody,
			modifier = Modifier.weight(1f).padding(start = 4.dp))
	}
}

private fun calendarLabel(cal: DeviceCalendar): String =
	if (cal.accountName.isBlank() || cal.accountName == cal.name) cal.name else "${cal.name} · ${cal.accountName}"

private const val MAX_ERRORS_SHOWN = 5

private const val OWN_CALENDAR_LABEL = "FamilyPlanz (a calendar on this phone only)"

/** The permission state right now, from the system and the remembered first ask. */
fun calendarAccessOf(context: Context, prefs: PhoneCalendarPrefs): CalendarAccess {
	val granted = CALENDAR_PERMISSIONS.all { ContextCompat.checkSelfPermission(context, it) == PackageManager.PERMISSION_GRANTED }
	val activity = context.findActivity()
	val rationale = activity != null && CALENDAR_PERMISSIONS.any { ActivityCompat.shouldShowRequestPermissionRationale(activity, it) }
	return CalendarAccess.of(granted, prefs.askedForPermission(), rationale)
}

fun openAppSettings(context: Context) {
	context.startActivity(
		Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null))
			.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
	)
}

private tailrec fun Context.findActivity(): Activity? = when (this) {
	is Activity -> this
	is ContextWrapper -> baseContext.findActivity()
	else -> null
}
