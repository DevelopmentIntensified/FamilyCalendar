package com.familyplanz.app.phonecal

import android.content.ContentResolver
import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.provider.CalendarContract
import android.provider.CalendarContract.Calendars
import android.provider.CalendarContract.Events
import android.provider.CalendarContract.Instances
import java.util.TimeZone

/**
 * [DeviceCalendarGateway] over `CalendarContract`. Needs READ_CALENDAR /
 * WRITE_CALENDAR (asked at runtime by the Phone calendar section); every
 * call blocks, so callers stay off the main thread.
 *
 * The app's own calendar lives on a local account
 * (`ACCOUNT_TYPE_LOCAL`), where the app is the sync adapter: its rows carry
 * the FamilyPlanz id in `SYNC_DATA1`. Rows written to someone else's
 * calendar (a Google account) are tracked by the [SyncMapStore] only, since
 * only that account's sync adapter may write its sync columns.
 */
class AndroidCalendarGateway(context: Context) : DeviceCalendarGateway {
	private val resolver: ContentResolver = context.applicationContext.contentResolver

	override fun calendars(): List<DeviceCalendar> {
		val projection = arrayOf(
			Calendars._ID,
			Calendars.CALENDAR_DISPLAY_NAME,
			Calendars.ACCOUNT_NAME,
			Calendars.ACCOUNT_TYPE,
			Calendars.CALENDAR_ACCESS_LEVEL,
			Calendars.NAME,
		)
		val out = mutableListOf<DeviceCalendar>()
		resolver.query(Calendars.CONTENT_URI, projection, null, null, "${Calendars.CALENDAR_DISPLAY_NAME} ASC")?.use { c ->
			while (c.moveToNext()) {
				val accountName = c.getString(2).orEmpty()
				val accountType = c.getString(3).orEmpty()
				out += DeviceCalendar(
					id = c.getLong(0),
					name = c.getString(1) ?: c.getString(5).orEmpty(),
					accountName = accountName,
					accountType = accountType,
					writable = c.getInt(4) >= Calendars.CAL_ACCESS_CONTRIBUTOR,
					ours = isOurs(accountName, accountType, c.getString(5)),
				)
			}
		}
		return out
	}

	override fun instances(calendarIds: Set<Long>, fromMillis: Long, toMillis: Long): List<DeviceEvent> {
		if (calendarIds.isEmpty()) return emptyList()
		val uri = Instances.CONTENT_URI.buildUpon().also {
			ContentUris.appendId(it, fromMillis)
			ContentUris.appendId(it, toMillis)
		}.build()
		val projection = arrayOf(
			Instances.EVENT_ID,
			Instances.CALENDAR_ID,
			Instances.TITLE,
			Instances.BEGIN,
			Instances.END,
			Instances.ALL_DAY,
			Instances.EVENT_LOCATION,
			Instances.DESCRIPTION,
			Instances.STATUS,
		)
		val placeholders = calendarIds.joinToString(",") { "?" }
		val selection = "${Instances.CALENDAR_ID} IN ($placeholders)"
		val args = calendarIds.map { it.toString() }.toTypedArray()
		val out = mutableListOf<DeviceEvent>()
		resolver.query(uri, projection, selection, args, "${Instances.BEGIN} ASC")?.use { c ->
			while (c.moveToNext()) {
				if (!c.isNull(8) && c.getInt(8) == Events.STATUS_CANCELED) continue
				out += DeviceEvent(
					eventId = c.getLong(0),
					calendarId = c.getLong(1),
					title = c.getString(2).orEmpty(),
					startMillis = c.getLong(3),
					endMillis = c.getLong(4),
					allDay = c.getInt(5) == 1,
					location = c.getString(6),
					description = c.getString(7),
				)
			}
		}
		return out
	}

	override fun ensureLocalCalendar(): Long {
		findLocalCalendar()?.let { return it }
		val values = ContentValues().apply {
			put(Calendars.ACCOUNT_NAME, LOCAL_ACCOUNT)
			put(Calendars.ACCOUNT_TYPE, CalendarContract.ACCOUNT_TYPE_LOCAL)
			put(Calendars.NAME, LOCAL_CALENDAR_NAME)
			put(Calendars.CALENDAR_DISPLAY_NAME, LOCAL_DISPLAY_NAME)
			put(Calendars.CALENDAR_COLOR, LOCAL_COLOR)
			put(Calendars.CALENDAR_ACCESS_LEVEL, Calendars.CAL_ACCESS_OWNER)
			put(Calendars.OWNER_ACCOUNT, LOCAL_ACCOUNT)
			put(Calendars.VISIBLE, 1)
			put(Calendars.SYNC_EVENTS, 1)
			put(Calendars.CALENDAR_TIME_ZONE, TimeZone.getDefault().id)
		}
		val created = resolver.insert(asLocalSyncAdapter(Calendars.CONTENT_URI), values)
			?: error("The phone refused to create the FamilyPlanz calendar.")
		return ContentUris.parseId(created)
	}

	override fun existingRows(calendarId: Long, remembered: Map<String, Long>): Map<String, Long> {
		val alive = mutableMapOf<Long, String?>()
		val projection = arrayOf(Events._ID, Events.SYNC_DATA1)
		val selection = "${Events.CALENDAR_ID}=? AND ${Events.DELETED}=0"
		resolver.query(Events.CONTENT_URI, projection, selection, arrayOf(calendarId.toString()), null)?.use { c ->
			while (c.moveToNext()) alive[c.getLong(0)] = c.getString(1)
		}
		val out = remembered.filterValues { it in alive }.toMutableMap()
		if (calendarId == findLocalCalendar()) {
			alive.forEach { (id, fpId) -> if (!fpId.isNullOrBlank()) out.putIfAbsent(fpId, id) }
		}
		return out
	}

	override fun insert(calendarId: Long, row: PhoneEventRow): Long? {
		val ours = calendarId == findLocalCalendar()
		val values = valuesOf(row, ours).apply { put(Events.CALENDAR_ID, calendarId) }
		val uri = if (ours) asLocalSyncAdapter(Events.CONTENT_URI) else Events.CONTENT_URI
		return runCatching { resolver.insert(uri, values)?.let(ContentUris::parseId) }.getOrNull()
	}

	override fun update(calendarId: Long, eventId: Long, row: PhoneEventRow): Boolean {
		val ours = calendarId == findLocalCalendar()
		val base = if (ours) asLocalSyncAdapter(Events.CONTENT_URI) else Events.CONTENT_URI
		val uri = ContentUris.withAppendedId(base, eventId)
		return runCatching { resolver.update(uri, valuesOf(row, ours), null, null) > 0 }.getOrDefault(false)
	}

	private fun valuesOf(row: PhoneEventRow, ours: Boolean) = ContentValues().apply {
		put(Events.TITLE, row.title)
		put(Events.DTSTART, row.startMillis)
		put(Events.DTEND, row.endMillis)
		put(Events.ALL_DAY, if (row.allDay) 1 else 0)
		put(Events.EVENT_TIMEZONE, row.timeZone)
		put(Events.EVENT_LOCATION, row.location)
		put(Events.DESCRIPTION, row.description)
		if (ours) put(Events.SYNC_DATA1, row.fpId)
	}

	private fun findLocalCalendar(): Long? {
		val selection = "${Calendars.ACCOUNT_TYPE}=? AND ${Calendars.ACCOUNT_NAME}=? AND ${Calendars.NAME}=?"
		val args = arrayOf(CalendarContract.ACCOUNT_TYPE_LOCAL, LOCAL_ACCOUNT, LOCAL_CALENDAR_NAME)
		return resolver.query(Calendars.CONTENT_URI, arrayOf(Calendars._ID), selection, args, null)?.use { c ->
			if (c.moveToFirst()) c.getLong(0) else null
		}
	}

	private fun asLocalSyncAdapter(uri: Uri): Uri = uri.buildUpon()
		.appendQueryParameter(CalendarContract.CALLER_IS_SYNCADAPTER, "true")
		.appendQueryParameter(Calendars.ACCOUNT_NAME, LOCAL_ACCOUNT)
		.appendQueryParameter(Calendars.ACCOUNT_TYPE, CalendarContract.ACCOUNT_TYPE_LOCAL)
		.build()

	private fun isOurs(accountName: String, accountType: String, name: String?): Boolean =
		accountType == CalendarContract.ACCOUNT_TYPE_LOCAL && accountName == LOCAL_ACCOUNT && name == LOCAL_CALENDAR_NAME

	companion object {
		const val LOCAL_ACCOUNT = "FamilyPlanz"
		const val LOCAL_CALENDAR_NAME = "familyplanz"
		const val LOCAL_DISPLAY_NAME = "FamilyPlanz"

		/** The calendar's colour in the phone's calendar app (blue-600, the web's default `#3b82f6` family). */
		private const val LOCAL_COLOR = 0xFF2563EB.toInt()
	}
}
