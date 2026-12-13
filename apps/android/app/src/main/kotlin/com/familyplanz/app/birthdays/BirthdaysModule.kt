package com.familyplanz.app.birthdays

import android.content.Context
import com.familyplanz.app.AppServices
import com.familyplanz.app.data.ImportApi
import com.familyplanz.app.data.ImportSource
import com.familyplanz.app.data.NetworkImportSource
import com.familyplanz.app.data.apiCall
import com.familyplanz.app.phonecal.FamilyPlanzEvents
import com.familyplanz.app.phonecal.PhoneEventsApi
import com.familyplanz.app.ui.secondary.webRetrofit

/** The contact-birthdays lane's DI seam; each `…Override` is a test seam. */
class BirthdaysModule(private val services: AppServices) {
	private val retrofit by lazy { webRetrofit(services) }

	var importOverride: ImportSource? = null
	var eventsOverride: FamilyPlanzEvents? = null
	var gatewayOverride: ContactsGateway? = null
	var storeOverride: BirthdaySyncStore? = null

	private fun importer(): ImportSource = importOverride ?: NetworkImportSource(retrofit.create(ImportApi::class.java))

	private fun events(): FamilyPlanzEvents = eventsOverride ?: run {
		val api = retrofit.create(PhoneEventsApi::class.java)
		FamilyPlanzEvents { from, to -> apiCall { api.events(from, to).events } }
	}

	fun store(context: Context): SharedBirthdayStore = SharedBirthdayStore(context)

	fun viewModel(context: Context): BirthdaysViewModel {
		val gateway = gatewayOverride ?: AndroidContactsGateway(context)
		val importer = importer()
		return BirthdaysViewModel(BirthdaySync(gateway, storeOverride ?: store(context), importer, events()), importer)
	}
}
