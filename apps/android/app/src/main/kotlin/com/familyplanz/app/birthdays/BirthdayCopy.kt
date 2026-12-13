package com.familyplanz.app.birthdays

enum class BirthdayDirection { IMPORT, EXPORT }

/** The inline result under the buttons. [details] lists conflicts, unmatched names and errors. */
data class BirthdayResult(
	val direction: BirthdayDirection,
	val line: String,
	val details: List<String> = emptyList(),
	val ok: Boolean = true,
)

/** The card's words. */
object BirthdayCopy {
	const val TITLE = "Contact birthdays"
	const val INTRO =
		"Add the birthdays saved in your phone's contacts to FamilyPlanz as yearly events, or add the birthdays you keep " +
			"in FamilyPlanz to the matching contacts. Running either again adds only what's new."
	const val RATIONALE =
		"FamilyPlanz needs contacts access to read your contacts' birthdays and to add a birthday to a contact that has none. " +
			"Nothing is read until you tap a button, and a birthday a contact already has is never changed."
	const val BLOCKED =
		"Contacts access is turned off for FamilyPlanz. Open the app's settings, choose Permissions › Contacts and allow it, " +
			"then come back here."
	const val PICK_A_CALENDAR = "Pick the FamilyPlanz calendar to add birthdays to."
	const val EXPORT_NOTE =
		"Matched by the contact's full name. A FamilyPlanz birthday is an all-day event that repeats yearly, " +
			"titled like “Sam's birthday”."

	private const val SEP = " · "

	@Suppress("CyclomaticComplexMethod", "ReturnCount")
	fun result(direction: BirthdayDirection, r: BirthdayReport): BirthdayResult {
		val head = when (direction) {
			BirthdayDirection.IMPORT -> when {
				r.written > 0 -> "Added ${birthdays(r.written)} to FamilyPlanz"
				r.errors.isNotEmpty() -> "Import failed"
				r.skipped > 0 -> "Nothing new to add"
				else -> return BirthdayResult(direction, "None of your contacts has a birthday saved.")
			}
			BirthdayDirection.EXPORT -> when {
				r.written > 0 -> "Added ${birthdays(r.written)} to your contacts"
				r.errors.isNotEmpty() -> "Export failed"
				r.skipped > 0 || r.conflicts.isNotEmpty() || r.unmatched.isNotEmpty() -> "Nothing new to add"
				else -> return BirthdayResult(direction, "No birthdays in FamilyPlanz yet.")
			}
		}
		val tail = buildList {
			if (r.skipped > 0) add("${r.skipped} already there")
			if (r.conflicts.isNotEmpty()) add("${r.conflicts.size} left as they are")
			if (r.unmatched.isNotEmpty()) add("${r.unmatched.size} with no matching contact")
			if (r.errors.isNotEmpty()) add(if (r.errors.size == 1) "1 error" else "${r.errors.size} errors")
		}
		val unmatched = if (r.unmatched.isEmpty()) emptyList() else listOf("No contact named " + r.unmatched.joinToString(", "))
		val details = r.errors + r.conflicts + unmatched
		return BirthdayResult(direction, (listOf(head) + tail).joinToString(SEP) + ".", details, ok = r.errors.isEmpty())
	}

	private fun birthdays(n: Int) = if (n == 1) "1 birthday" else "$n birthdays"
}
