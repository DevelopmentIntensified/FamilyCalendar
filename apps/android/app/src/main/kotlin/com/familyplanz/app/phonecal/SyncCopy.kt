package com.familyplanz.app.phonecal

/** Calendar permission state, as the Phone calendar section shows it. */
enum class CalendarAccess {
	GRANTED,

	/** Never asked: the system prompt can show. */
	ASK,

	/** Refused once: explain, then the system prompt can show again. */
	DENIED,

	/** "Don't ask again" (or policy): only the app's settings page can grant it. */
	BLOCKED,
	;

	companion object {
		/**
		 * Android reports no "permanently denied" flag: after an ask, a refusal
		 * with no rationale to show means the system prompt will not appear again.
		 */
		fun of(granted: Boolean, askedBefore: Boolean, showRationale: Boolean): CalendarAccess = when {
			granted -> GRANTED
			!askedBefore -> ASK
			showRationale -> DENIED
			else -> BLOCKED
		}
	}
}

/** The section's words: result lines and the permission copy. */
object SyncCopy {
	const val SETUP_TITLE = "Connect your phone calendar?"
	const val SETUP_BODY =
		"Bring events from your phone into FamilyPlanz, or put your family's plans on your phone's calendar. " +
			"You can change this any time in Settings › Phone calendar."
	const val RATIONALE =
		"FamilyPlanz needs calendar access to read the events you choose to import and to write your family's " +
			"events into a phone calendar. Nothing is read until you tap Import."
	const val BLOCKED =
		"Calendar access is turned off for FamilyPlanz. Open the app's settings, choose Permissions › Calendar " +
			"and allow it, then come back here."

	private const val SEP = " · "

	fun importLine(report: SyncReport): String {
		val head = when {
			report.written > 0 -> "Imported ${events(report.written)} into FamilyPlanz"
			report.skipped > 0 -> "Nothing new to import"
			report.errors.isEmpty() -> return "Nothing to import in that range."
			else -> "Import failed"
		}
		val tail = buildList {
			if (report.skipped > 0) add("${report.skipped} skipped (already there)")
			if (report.errors.isNotEmpty()) add(errors(report.errors.size))
		}
		return (listOf(head) + tail).joinToString(SEP) + "."
	}

	fun exportLine(report: SyncReport): String {
		val head = when {
			report.written > 0 && report.updated > 0 ->
				"Exported ${report.written} new and updated ${events(report.updated)} on your phone"
			report.written > 0 -> "Exported ${report.written} new ${noun(report.written)} to your phone"
			report.updated > 0 -> "Updated ${events(report.updated)} on your phone"
			report.errors.isEmpty() && report.skipped == 0 -> return "No FamilyPlanz events in that range."
			report.errors.isEmpty() -> "Nothing to export"
			else -> "Export failed"
		}
		val tail = buildList {
			if (report.skipped > 0) add("${report.skipped} skipped")
			if (report.errors.isNotEmpty()) add(errors(report.errors.size))
		}
		return (listOf(head) + tail).joinToString(SEP) + "."
	}

	private fun noun(n: Int) = if (n == 1) "event" else "events"

	private fun events(n: Int) = "$n ${noun(n)}"

	private fun errors(n: Int) = if (n == 1) "1 error" else "$n errors"
}
