package com.familyplanz.app.birthdays

import android.content.Context
import com.familyplanz.app.data.ApiFactory
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException

@Serializable
private data class StoredBirthdayMaps(
	/** Contact lookup key → FamilyPlanz event id. */
	val imported: Map<String, String> = emptyMap(),
	/** FamilyPlanz event id → contact lookup key. */
	val exported: Map<String, String> = emptyMap(),
)

/** The birthday sync mappings and the permission-asked flag, in SharedPreferences, per device. */
class SharedBirthdayStore(context: Context) : BirthdaySyncStore {
	private val prefs = context.applicationContext.getSharedPreferences(PREFS_FILE, Context.MODE_PRIVATE)

	private fun load(): StoredBirthdayMaps {
		val raw = prefs.getString(KEY_MAPS, null) ?: return StoredBirthdayMaps()
		return try {
			ApiFactory.json.decodeFromString(StoredBirthdayMaps.serializer(), raw)
		} catch (_: SerializationException) {
			StoredBirthdayMaps()
		} catch (_: IllegalArgumentException) {
			StoredBirthdayMaps()
		}
	}

	private fun save(maps: StoredBirthdayMaps) {
		prefs.edit().putString(KEY_MAPS, ApiFactory.json.encodeToString(StoredBirthdayMaps.serializer(), maps)).apply()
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
	override fun exported(): Map<String, String> = load().exported

	@Synchronized
	override fun recordExported(entries: Map<String, String>) {
		if (entries.isEmpty()) return
		val maps = load()
		save(maps.copy(exported = maps.exported + entries))
	}

	fun askedForPermission(): Boolean = prefs.getBoolean(KEY_ASKED, false)

	fun markAskedForPermission() {
		prefs.edit().putBoolean(KEY_ASKED, true).apply()
	}

	private companion object {
		const val PREFS_FILE = "fp_contact_birthdays"
		const val KEY_MAPS = "maps"
		const val KEY_ASKED = "askedForPermission"
	}
}
