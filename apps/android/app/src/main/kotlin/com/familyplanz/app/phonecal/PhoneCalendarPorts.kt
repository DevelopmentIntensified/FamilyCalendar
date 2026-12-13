package com.familyplanz.app.phonecal

import com.familyplanz.app.data.ApiResult
import com.familyplanz.app.data.EventDto

/**
 * The phone's calendar provider, behind a seam: production is
 * [AndroidCalendarGateway] (CalendarContract), tests pass a fake. Every call
 * blocks on the content resolver, so callers run it off the main thread.
 */
interface DeviceCalendarGateway {
	fun calendars(): List<DeviceCalendar>

	/** Expanded instances overlapping [fromMillis, toMillis) in [calendarIds]; deleted rows excluded. */
	fun instances(calendarIds: Set<Long>, fromMillis: Long, toMillis: Long): List<DeviceEvent>

	/** The app's own local "FamilyPlanz" calendar, created on first use; its id. */
	fun ensureLocalCalendar(): Long

	/**
	 * Of [remembered] (FamilyPlanz id → phone event id), the rows still alive
	 * in [calendarId]; for the app's own calendar also every row carrying a
	 * FamilyPlanz id in its sync data, so a lost mapping still updates in place.
	 */
	fun existingRows(calendarId: Long, remembered: Map<String, Long>): Map<String, Long>

	/** The new phone event id, or null when the provider refused the row. */
	fun insert(calendarId: Long, row: PhoneEventRow): Long?

	/** False when the row is gone (deleted on the phone) or the provider refused the update. */
	fun update(calendarId: Long, eventId: Long, row: PhoneEventRow): Boolean
}

/** `GET /api/events?from=&to=` (YYYY-MM-DD, at most 62 days apart). */
fun interface FamilyPlanzEvents {
	suspend fun range(from: String, to: String): ApiResult<List<EventDto>>
}

/**
 * The two id mappings that keep repeated syncs from duplicating:
 * imported phone instances (device key → FamilyPlanz id) and exported
 * FamilyPlanz events per phone calendar (FamilyPlanz id → phone event id).
 */
interface SyncMapStore {
	fun imported(): Map<String, String>

	fun recordImported(entries: Map<String, String>)

	fun exported(calendarId: Long): Map<String, Long>

	/** Every phone event id this app has written, in any calendar (imports skip them). */
	fun exportedEventIds(): Set<Long>

	fun recordExported(calendarId: Long, entries: Map<String, Long>)
}

/** Tests and previews: nothing survives the process. */
class MemorySyncMapStore : SyncMapStore {
	private val imported = mutableMapOf<String, String>()
	private val exported = mutableMapOf<Long, MutableMap<String, Long>>()

	override fun imported(): Map<String, String> = imported.toMap()

	override fun recordImported(entries: Map<String, String>) {
		imported += entries
	}

	override fun exported(calendarId: Long): Map<String, Long> = exported[calendarId].orEmpty().toMap()

	override fun exportedEventIds(): Set<Long> = exported.values.flatMap { it.values }.toSet()

	override fun recordExported(calendarId: Long, entries: Map<String, Long>) {
		exported.getOrPut(calendarId) { mutableMapOf() } += entries
	}
}
