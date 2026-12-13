package com.familyplanz.app.phonecal

import android.content.Context
import com.familyplanz.app.AppServices
import com.familyplanz.app.data.EventsResponse
import com.familyplanz.app.data.ImportApi
import com.familyplanz.app.data.ImportSource
import com.familyplanz.app.data.NetworkImportSource
import com.familyplanz.app.data.apiCall
import com.familyplanz.app.ui.secondary.webRetrofit
import retrofit2.http.GET
import retrofit2.http.Query

internal interface PhoneEventsApi {
	/** Issue 082's ranged read: at most 62 days, strict YYYY-MM-DD. */
	@GET("api/events")
	suspend fun events(@Query("from") from: String, @Query("to") to: String): EventsResponse
}

/**
 * The phone-calendar lane's DI seam: the import flow and the ranged events
 * read over the app's bearer client, plus the device edge. Each `…Override`
 * is a test seam; production builds the network sources on first use.
 */
class PhoneCalendarModule(private val services: AppServices) {
	private val retrofit by lazy { webRetrofit(services) }

	var importOverride: ImportSource? = null
	var eventsOverride: FamilyPlanzEvents? = null
	var gatewayOverride: DeviceCalendarGateway? = null
	var storeOverride: SyncMapStore? = null
	var prefsOverride: PhoneCalendarPrefs? = null

	private fun importer(): ImportSource = importOverride ?: NetworkImportSource(retrofit.create(ImportApi::class.java))

	private fun events(): FamilyPlanzEvents = eventsOverride ?: run {
		val api = retrofit.create(PhoneEventsApi::class.java)
		FamilyPlanzEvents { from, to -> apiCall { api.events(from, to).events } }
	}

	private fun store(context: Context): SyncMapStore = storeOverride ?: SharedPhoneCalendarStore(context)

	fun prefs(context: Context): PhoneCalendarPrefs = prefsOverride ?: SharedPhoneCalendarPrefs(context)

	fun viewModel(context: Context): PhoneCalendarViewModel {
		val gateway = gatewayOverride ?: AndroidCalendarGateway(context)
		val importer = importer()
		return PhoneCalendarViewModel(PhoneCalendarSync(gateway, store(context), importer, events()), gateway, importer)
	}
}
