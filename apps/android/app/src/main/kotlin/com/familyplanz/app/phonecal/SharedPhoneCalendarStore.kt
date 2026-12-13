package com.familyplanz.app.phonecal

import android.content.Context
import com.familyplanz.app.data.ApiFactory
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException

/** The one-time setup prompt and the permission-asked flag (permanent denial needs both). */
interface PhoneCalendarPrefs {
	fun setupPromptDone(): Boolean

	fun markSetupPromptDone()

	fun askedForPermission(): Boolean

	fun markAskedForPermission()
}

@Serializable
private data class StoredMaps(
	val imported: Map<String, String> = emptyMap(),
	/** Phone calendar id (as text) → FamilyPlanz id → phone event id. */
	val exported: Map<String, Map<String, Long>> = emptyMap(),
)

private const val PREFS_FILE = "fp_phone_calendar"

/** The setup prompt and permission-asked flags in SharedPreferences, per device. */
class SharedPhoneCalendarPrefs(context: Context) : PhoneCalendarPrefs {
	private val prefs = context.applicationContext.getSharedPreferences(PREFS_FILE, Context.MODE_PRIVATE)

	override fun setupPromptDone(): Boolean = prefs.getBoolean(KEY_SETUP_DONE, false)

	override fun markSetupPromptDone() {
		prefs.edit().putBoolean(KEY_SETUP_DONE, true).apply()
	}

	override fun askedForPermission(): Boolean = prefs.getBoolean(KEY_ASKED, false)

	override fun markAskedForPermission() {
		prefs.edit().putBoolean(KEY_ASKED, true).apply()
	}

	private companion object {
		const val KEY_SETUP_DONE = "setupPromptDone"
		const val KEY_ASKED = "askedForPermission"
	}
}

/**
 * The sync mappings in SharedPreferences, per device. Small JSON: a family
 * calendar is hundreds of rows, not millions.
 */
class SharedPhoneCalendarStore(context: Context) : SyncMapStore {
	private val prefs = context.applicationContext.getSharedPreferences(PREFS_FILE, Context.MODE_PRIVATE)

	private fun load(): StoredMaps {
		val raw = prefs.getString(KEY_MAPS, null) ?: return StoredMaps()
		return try {
			ApiFactory.json.decodeFromString(StoredMaps.serializer(), raw)
		} catch (_: SerializationException) {
			StoredMaps()
		} catch (_: IllegalArgumentException) {
			StoredMaps()
		}
	}

	private fun save(maps: StoredMaps) {
		prefs.edit().putString(KEY_MAPS, ApiFactory.json.encodeToString(StoredMaps.serializer(), maps)).apply()
	}

	@Synchronized
	override fun imported(): Map<String, String> = load().imported

	@Synchronized
	override fun recordImported(entries: Map<String, String>) {
		if (entries.isEmpty()) return
		val maps = load()
		save(maps.copy(imported = maps.imported + entries))
	}

	@Synchronized
	override fun exported(calendarId: Long): Map<String, Long> = load().exported[calendarId.toString()].orEmpty()

	@Synchronized
	override fun exportedEventIds(): Set<Long> = load().exported.values.flatMap { it.values }.toSet()

	@Synchronized
	override fun recordExported(calendarId: Long, entries: Map<String, Long>) {
		if (entries.isEmpty()) return
		val maps = load()
		val key = calendarId.toString()
		save(maps.copy(exported = maps.exported + (key to maps.exported[key].orEmpty() + entries)))
	}

	private companion object {
		const val KEY_MAPS = "maps"
	}
}
