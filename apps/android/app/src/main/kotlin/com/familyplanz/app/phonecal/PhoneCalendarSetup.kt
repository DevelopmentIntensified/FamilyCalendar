package com.familyplanz.app.phonecal

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.familyplanz.app.ui.shell.LocalAppModules
import com.familyplanz.app.ui.theme.FpTheme

/**
 * The one-time "Connect your phone calendar?" card after sign-in. Yes asks
 * for calendar access and opens Settings → Phone calendar, where the first
 * import/export runs; either answer is remembered, so it shows once. The
 * section stays reachable from Settings afterwards.
 */
@Composable
fun PhoneCalendarSetupSlot(onOpenSection: () -> Unit) {
	val modules = LocalAppModules.current
	val context = LocalContext.current
	val prefs = remember { modules.phoneCalendar.prefs(context.applicationContext) }
	var done by rememberSaveable { mutableStateOf(prefs.setupPromptDone()) }
	val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
		prefs.markAskedForPermission()
		onOpenSection()
	}
	if (done) return
	PhoneCalendarSetupCard(
		onConnect = {
			prefs.markSetupPromptDone()
			done = true
			if (calendarAccessOf(context, prefs) == CalendarAccess.GRANTED) onOpenSection() else launcher.launch(CALENDAR_PERMISSIONS)
		},
		onNotNow = {
			prefs.markSetupPromptDone()
			done = true
		},
	)
}

@Composable
fun PhoneCalendarSetupCard(onConnect: () -> Unit, onNotNow: () -> Unit) {
	val colors = FpTheme.colors
	Surface(
		modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
		shape = MaterialTheme.shapes.large,
		color = MaterialTheme.colorScheme.surface,
		border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
		shadowElevation = 1.dp,
	) {
		Column(modifier = Modifier.padding(start = 16.dp, end = 8.dp, top = 12.dp, bottom = 4.dp)) {
			Text(SyncCopy.SETUP_TITLE, style = MaterialTheme.typography.titleSmall, color = colors.textStrong)
			Text(
				SyncCopy.SETUP_BODY,
				style = MaterialTheme.typography.bodyMedium,
				color = colors.textBody,
				modifier = Modifier.padding(top = 2.dp, end = 8.dp),
			)
			Row(horizontalArrangement = Arrangement.End, modifier = Modifier.fillMaxWidth()) {
				TextButton(
					onClick = onNotNow,
					colors = ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.onSurfaceVariant),
				) { Text("Not now") }
				TextButton(onClick = onConnect) { Text("Connect phone calendar") }
			}
		}
	}
}
