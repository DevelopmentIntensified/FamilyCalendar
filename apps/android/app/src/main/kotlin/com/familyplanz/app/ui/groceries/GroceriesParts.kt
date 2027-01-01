package com.familyplanz.app.ui.groceries

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.familyplanz.app.ui.theme.Accent
import com.familyplanz.app.ui.theme.Slate

@Composable
internal fun Headline() {
	Text("Groceries", fontSize = 24.sp, fontWeight = FontWeight.Bold, color = Slate.S900, modifier = Modifier.testTag("groceries-title"))
}

@Composable
internal fun NoFamilyNote() {
	Text(
		"No family yet — join or create one to use the shared list.",
		fontSize = 12.sp,
		color = Slate.S500,
		modifier = Modifier.testTag("no-family-note"),
	)
}

@Composable
internal fun ErrorStrip(text: String, onDismiss: () -> Unit) {
	Row(
		horizontalArrangement = Arrangement.spacedBy(8.dp),
		verticalAlignment = Alignment.CenterVertically,
		modifier = Modifier.fillMaxWidth().clip(MaterialTheme.shapes.medium).background(Accent.Red50).padding(10.dp).testTag("grocery-error"),
	) {
		Text(text, fontSize = 13.sp, color = Accent.Red700, modifier = Modifier.weight(1f))
		Text("✕", fontSize = 13.sp, color = Accent.Red700, modifier = Modifier.clickable(role = Role.Button, onClick = onDismiss).padding(6.dp))
	}
}

@Composable
internal fun LoadError(message: String, onRetry: () -> Unit) {
	Row(
		horizontalArrangement = Arrangement.spacedBy(8.dp),
		verticalAlignment = Alignment.CenterVertically,
		modifier = Modifier.fillMaxWidth().clip(MaterialTheme.shapes.medium).background(Accent.Red50).padding(12.dp).testTag("groceries-error"),
	) {
		Text("Couldn't load your lists. $message", fontSize = 13.sp, color = Accent.Red700, modifier = Modifier.weight(1f))
		Text("Retry", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = Accent.Red700,
			modifier = Modifier.clickable(role = Role.Button, onClick = onRetry).padding(8.dp))
	}
}
