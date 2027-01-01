package com.familyplanz.app.data

import kotlinx.serialization.Serializable
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.PUT
import retrofit2.http.Path

/** A Lodestone person tagged on an event (server migration 034), by Lodestone contact id. */
@Serializable
data class EventPersonDto(val contactId: String, val name: String = "")

/** `GET|PUT /api/lodestone/events/{id}/people`: [linked] on a read, [synced] on a save. */
@Serializable
data class EventPeopleResponse(
	val people: List<EventPersonDto> = emptyList(),
	val linked: Boolean? = null,
	val synced: Boolean? = null,
)

@Serializable
data class EventPeopleRequest(val people: List<EventPersonDto>)

@Serializable
data class LodestonePersonDto(val id: String, val name: String = "")

@Serializable
data class LodestonePeopleResponse(val people: List<LodestonePersonDto> = emptyList())

/** A document linked to a person, kept in Lodestone. */
@Serializable
data class PersonDocumentDto(val id: String, val title: String = "", val url: String = "")

@Serializable
data class PersonDocumentsResponse(val documents: List<PersonDocumentDto> = emptyList())

@Serializable
data class PersonDocumentRequest(val title: String, val url: String)

/** Retrofit slice for `/api/lodestone/...` people and documents; [FamilyPlanzApi] inherits it. */
interface EventPeopleApi {
	@GET("api/lodestone/events/{id}/people")
	suspend fun eventPeople(@Path("id") id: String): EventPeopleResponse

	@PUT("api/lodestone/events/{id}/people")
	suspend fun setEventPeople(@Path("id") id: String, @Body body: EventPeopleRequest): EventPeopleResponse

	@GET("api/lodestone/people")
	suspend fun lodestonePeople(): LodestonePeopleResponse

	@GET("api/lodestone/people/{id}/documents")
	suspend fun personDocuments(@Path("id") id: String): PersonDocumentsResponse

	@POST("api/lodestone/people/{id}/documents")
	suspend fun addPersonDocument(@Path("id") id: String, @Body body: PersonDocumentRequest): PersonDocumentsResponse

	@DELETE("api/lodestone/people/{id}/documents/{docId}")
	suspend fun removePersonDocument(@Path("id") id: String, @Path("docId") docId: String): PersonDocumentsResponse
}

/** Lodestone people on events. Defaults answer "unsupported" so test fakes need nothing. */
interface EventPeopleSource {
	suspend fun eventPeople(eventId: String): ApiResult<EventPeopleResponse> = ApiResult.Err(ApiError.Unsupported)

	suspend fun setEventPeople(eventId: String, people: List<EventPersonDto>): ApiResult<EventPeopleResponse> =
		ApiResult.Err(ApiError.Unsupported)

	suspend fun lodestonePeople(): ApiResult<List<LodestonePersonDto>> = ApiResult.Err(ApiError.Unsupported)

	suspend fun personDocuments(contactId: String): ApiResult<List<PersonDocumentDto>> =
		ApiResult.Err(ApiError.Unsupported)

	suspend fun addPersonDocument(contactId: String, title: String, url: String): ApiResult<List<PersonDocumentDto>> =
		ApiResult.Err(ApiError.Unsupported)

	suspend fun removePersonDocument(contactId: String, documentId: String): ApiResult<List<PersonDocumentDto>> =
		ApiResult.Err(ApiError.Unsupported)
}

class NetworkEventPeopleSource(private val api: EventPeopleApi) : EventPeopleSource {
	override suspend fun eventPeople(eventId: String): ApiResult<EventPeopleResponse> =
		apiCall { api.eventPeople(eventId) }

	override suspend fun setEventPeople(eventId: String, people: List<EventPersonDto>): ApiResult<EventPeopleResponse> =
		apiCall { api.setEventPeople(eventId, EventPeopleRequest(people)) }

	override suspend fun lodestonePeople(): ApiResult<List<LodestonePersonDto>> =
		apiCall { api.lodestonePeople().people }

	override suspend fun personDocuments(contactId: String): ApiResult<List<PersonDocumentDto>> =
		apiCall { api.personDocuments(contactId).documents }

	override suspend fun addPersonDocument(
		contactId: String,
		title: String,
		url: String,
	): ApiResult<List<PersonDocumentDto>> =
		apiCall { api.addPersonDocument(contactId, PersonDocumentRequest(title.trim(), url.trim())).documents }

	override suspend fun removePersonDocument(contactId: String, documentId: String): ApiResult<List<PersonDocumentDto>> =
		apiCall { api.removePersonDocument(contactId, documentId).documents }
}
