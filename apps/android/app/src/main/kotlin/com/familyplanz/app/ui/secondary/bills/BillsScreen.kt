package com.familyplanz.app.ui.secondary.bills

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.familyplanz.app.data.BudgetBillDto
import com.familyplanz.app.ui.secondary.ActionButton
import com.familyplanz.app.ui.secondary.ButtonLook
import com.familyplanz.app.ui.secondary.CardHeading
import com.familyplanz.app.ui.secondary.Load
import com.familyplanz.app.ui.secondary.LoadGate
import com.familyplanz.app.ui.secondary.PageCard
import com.familyplanz.app.ui.secondary.PageLead
import com.familyplanz.app.ui.secondary.PageTitle
import com.familyplanz.app.ui.theme.Slate

const val BILLS_TITLE = "Bills"

/** Budget's own button green (the look the owner asked to keep) on Family Planz's page. */
private val BudgetButton = ButtonLook(Color(0xFF24302A), Color(0xFFF3EFE6), null, bold = true)
private val Overdue = Color(0xFFB4532A)
private val PaidGreen = Color(0xFF3F7A50)

private fun money(amount: Double): String = "$" + String.format(java.util.Locale.US, "%,.2f", amount)

/** `/calendar/bills` at phone width: connect card, then Overdue / Coming up / Paid with "Mark paid". */
@Composable
@Suppress("LongParameterList")
fun BillsScreen(
	state: Load<BillsUi>,
	busy: Boolean,
	onRetry: () -> Unit,
	onConnect: (String, String) -> Unit,
	onDisconnect: () -> Unit,
	onMarkPaid: (String) -> Unit,
) {
	PageTitle(BILLS_TITLE)
	PageLead("From your Budget app. Budget keeps sending its own reminders; this page sends none.")
	LoadGate(state, onRetry) { ui ->
		if (!ui.connection.connected || ui.connection.needsNewToken) {
			ConnectCard(ui.connection.baseUrl.orEmpty(), busy, onConnect)
		} else {
			val unpaid = ui.bills.filter { !it.paid }
			PageCard(fill = Color(0xFF1B221E), borderColor = Color(0xFF1B221E)) {
				Text("Still to pay", color = Color(0xFF9AA69E), fontSize = 13.sp)
				Text(money(unpaid.sumOf { it.amount }), color = Color(0xFFF3EFE6), fontSize = 28.sp, modifier = Modifier.testTag("bills-total"))
				ActionButton("Disconnect", onDisconnect, BudgetButton, shape = RoundedCornerShape(50))
			}
			BillGroup("Overdue", Overdue, unpaid.filter { it.overdue }.sortedBy { it.dueDate }, onMarkPaid)
			BillGroup("Coming up", Slate.S900, unpaid.filter { !it.overdue }.sortedBy { it.dueDate }, onMarkPaid)
			BillGroup("Paid", PaidGreen, ui.bills.filter { it.paid }.sortedByDescending { it.dueDate }, onMarkPaid)
			if (ui.bills.isEmpty()) PageLead("You're all caught up. No bills are due soon; bills you add in Budget show up here.")
		}
	}
}

@Composable
private fun ConnectCard(knownAddress: String, busy: Boolean, onConnect: (String, String) -> Unit) {
	var address by rememberSaveable(knownAddress) { mutableStateOf(knownAddress) }
	var token by rememberSaveable { mutableStateOf("") }
	PageCard {
		CardHeading("Connect Budget")
		PageLead("In Budget open Settings, Connected apps, make a token, and paste it here with your Budget address.")
		OutlinedTextField(
			address,
			{ address = it },
			label = { Text("Budget address") },
			singleLine = true,
			modifier = Modifier.fillMaxWidth().testTag("budget-address"),
		)
		OutlinedTextField(
			token,
			{ token = it },
			label = { Text("Token (lbt_…)") },
			singleLine = true,
			visualTransformation = PasswordVisualTransformation(),
			modifier = Modifier.fillMaxWidth().testTag("budget-token"),
		)
		ActionButton("Connect", { onConnect(address, token); token = "" }, BudgetButton, enabled = !busy, shape = RoundedCornerShape(50))
	}
}

@Composable
private fun BillGroup(title: String, tone: Color, bills: List<BudgetBillDto>, onMarkPaid: (String) -> Unit) {
	if (bills.isEmpty()) return
	Text(title, color = tone, fontSize = 22.sp, fontWeight = FontWeight.SemiBold)
	PageCard(padding = androidx.compose.foundation.layout.PaddingValues(0.dp)) {
		bills.forEach { bill ->
			Row(
				modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp).testTag("bill-row"),
				verticalAlignment = Alignment.CenterVertically,
				horizontalArrangement = Arrangement.spacedBy(12.dp),
			) {
				Column(modifier = Modifier.weight(1f)) {
					Text(bill.title, fontWeight = FontWeight.Medium, textDecoration = if (bill.paid) TextDecoration.LineThrough else null)
					val sub = if (bill.paid && bill.paidOn != null) "Paid ${bill.paidOn}" else "Due ${bill.dueDate}"
					Text(if (bill.category.isNotEmpty()) "$sub · ${bill.category}" else sub, color = Slate.S500, fontSize = 13.sp)
				}
				Text(money(bill.amount), fontWeight = FontWeight.Medium)
				if (!bill.paid) ActionButton("Mark paid", { onMarkPaid(bill.id) }, BudgetButton, shape = RoundedCornerShape(50))
			}
		}
	}
}
