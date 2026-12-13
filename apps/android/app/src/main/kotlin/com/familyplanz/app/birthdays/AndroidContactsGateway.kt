package com.familyplanz.app.birthdays

import android.content.ContentValues
import android.content.Context
import android.provider.ContactsContract
import android.provider.ContactsContract.CommonDataKinds.Event

/**
 * [ContactsGateway] over `ContactsContract`. Reads need READ_CONTACTS, the one
 * write (a new birthday Data row) needs WRITE_CONTACTS; a missing permission
 * surfaces as a SecurityException the view model reports.
 */
class AndroidContactsGateway(context: Context) : ContactsGateway {
	private val resolver = context.applicationContext.contentResolver

	override fun contacts(): List<PhoneContact> {
		val birthdays = birthdaysByContact()
		val rawIds = firstRawContactIds()
		val out = mutableListOf<PhoneContact>()
		resolver.query(
			ContactsContract.Contacts.CONTENT_URI,
			arrayOf(ContactsContract.Contacts._ID, ContactsContract.Contacts.LOOKUP_KEY, ContactsContract.Contacts.DISPLAY_NAME_PRIMARY),
			"${ContactsContract.Contacts.DISPLAY_NAME_PRIMARY} IS NOT NULL",
			null,
			ContactsContract.Contacts.DISPLAY_NAME_PRIMARY,
		)?.use { c ->
			while (c.moveToNext()) {
				val id = c.getLong(0)
				val name = c.getString(2)?.trim().orEmpty()
				if (name.isEmpty()) continue
				out += PhoneContact(id, c.getString(1).orEmpty(), name, rawIds[id], birthdays[id])
			}
		}
		return out
	}

	/** Contact id → its first readable birthday (TYPE_BIRTHDAY rows only). */
	private fun birthdaysByContact(): Map<Long, Birthday> {
		val out = mutableMapOf<Long, Birthday>()
		resolver.query(
			ContactsContract.Data.CONTENT_URI,
			arrayOf(ContactsContract.Data.CONTACT_ID, Event.START_DATE),
			"${ContactsContract.Data.MIMETYPE} = ? AND ${Event.TYPE} = ?",
			arrayOf(Event.CONTENT_ITEM_TYPE, Event.TYPE_BIRTHDAY.toString()),
			null,
		)?.use { c ->
			while (c.moveToNext()) {
				val contactId = c.getLong(0)
				if (contactId in out) continue
				Birthday.parse(c.getString(1))?.let { out[contactId] = it }
			}
		}
		return out
	}

	/** Contact id → the raw contact a new birthday goes into (the lowest live raw id: the oldest account row). */
	private fun firstRawContactIds(): Map<Long, Long> {
		val out = mutableMapOf<Long, Long>()
		resolver.query(
			ContactsContract.RawContacts.CONTENT_URI,
			arrayOf(ContactsContract.RawContacts.CONTACT_ID, ContactsContract.RawContacts._ID),
			"${ContactsContract.RawContacts.DELETED} = 0",
			null,
			"${ContactsContract.RawContacts._ID} ASC",
		)?.use { c ->
			while (c.moveToNext()) out.putIfAbsent(c.getLong(0), c.getLong(1))
		}
		return out
	}

	override fun addBirthday(rawContactId: Long, birthday: Birthday): Boolean {
		val values = ContentValues().apply {
			put(ContactsContract.Data.RAW_CONTACT_ID, rawContactId)
			put(ContactsContract.Data.MIMETYPE, Event.CONTENT_ITEM_TYPE)
			put(Event.TYPE, Event.TYPE_BIRTHDAY)
			put(Event.START_DATE, birthday.contactValue())
		}
		return resolver.insert(ContactsContract.Data.CONTENT_URI, values) != null
	}
}
