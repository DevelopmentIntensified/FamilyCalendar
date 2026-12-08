package com.familyplanz.app.phonecal

/*
 * Phone-calendar sync's plain shapes: no Android types, so the planners that
 * use them run on the JVM. The Android edge (CalendarContract) converts to
 * and from these in AndroidCalendarGateway.
 */

/** A calendar on the phone (`CalendarContract.Calendars`). */
data class DeviceCalendar(
	val id: Long,
	val name: String,
	val accountName: String,
	val accountType: String,
	/** True when the app may write events into it (contributor access or above). */
	val writable: Boolean,
	/** True for the app's own local "FamilyPlanz" calendar. */
	val ours: Boolean = false,
)

/**
 * One phone event instance (`CalendarContract.Instances`): recurring series
 * arrive expanded, so each occurrence imports as its own FamilyPlanz event.
 * All-day instances carry UTC midnights with an exclusive end, as the
 * provider stores them.
 */
data class DeviceEvent(
	val eventId: Long,
	val calendarId: Long,
	val title: String,
	val startMillis: Long,
	val endMillis: Long,
	val allDay: Boolean,
	val location: String? = null,
	val description: String? = null,
) {
	/** Stable per occurrence: the event row plus the instance start. */
	val key: String get() = "$eventId@$startMillis"
}

/**
 * A FamilyPlanz event as the phone stores it. All-day rows hold UTC
 * midnights, an exclusive end and the UTC zone (the provider's rule).
 */
data class PhoneEventRow(
	val fpId: String,
	val title: String,
	val startMillis: Long,
	val endMillis: Long,
	val allDay: Boolean,
	val location: String?,
	val description: String?,
	val timeZone: String,
)

/** What one import or export did, for the result line. */
data class SyncReport(
	val written: Int = 0,
	val updated: Int = 0,
	val skipped: Int = 0,
	val errors: List<String> = emptyList(),
)

/** The title a blank phone or FamilyPlanz title becomes (the server drops a row without one). */
const val UNTITLED_EVENT = "Untitled event"

/** The server keeps 200 title characters (`icsImportService.ts`). */
private const val MAX_TITLE = 200

internal fun displayTitle(title: String?): String = title?.trim()?.takeIf { it.isNotEmpty() }?.take(MAX_TITLE) ?: UNTITLED_EVENT

/** The server's dedupe key shape (`dedupeKey` in icsImportPreview.ts): lower-cased title + start. */
internal fun matchKey(title: String?, startMillis: Long): String = "${displayTitle(title).lowercase()}|$startMillis"
