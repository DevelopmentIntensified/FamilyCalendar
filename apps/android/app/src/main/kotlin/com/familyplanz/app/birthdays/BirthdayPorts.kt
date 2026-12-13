package com.familyplanz.app.birthdays

/**
 * The phone's contacts provider, behind a seam: production is
 * [AndroidContactsGateway] (ContactsContract), tests pass a fake. Every call
 * blocks on the content resolver, so callers run it off the main thread.
 */
interface ContactsGateway {
	/** Every contact with a display name, each with its birthday when it has one. */
	fun contacts(): List<PhoneContact>

	/** Adds a birthday row to [rawContactId]; false when the provider refused it. Never replaces one. */
	fun addBirthday(rawContactId: Long, birthday: Birthday): Boolean
}

/**
 * What keeps repeated syncs from duplicating: contacts already imported
 * (lookup key → FamilyPlanz event id) and FamilyPlanz birthdays already
 * written to a contact (FamilyPlanz event id → lookup key).
 */
interface BirthdaySyncStore {
	fun imported(): Map<String, String>

	fun recordImported(entries: Map<String, String>)

	fun exported(): Map<String, String>

	fun recordExported(entries: Map<String, String>)
}

/** Tests and previews: nothing survives the process. */
class MemoryBirthdaySyncStore : BirthdaySyncStore {
	private val imported = mutableMapOf<String, String>()
	private val exported = mutableMapOf<String, String>()

	override fun imported(): Map<String, String> = imported.toMap()

	override fun recordImported(entries: Map<String, String>) {
		imported += entries
	}

	override fun exported(): Map<String, String> = exported.toMap()

	override fun recordExported(entries: Map<String, String>) {
		exported += entries
	}
}
