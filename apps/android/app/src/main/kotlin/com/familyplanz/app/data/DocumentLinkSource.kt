package com.familyplanz.app.data

import kotlinx.serialization.Serializable
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query

/** One titled web link on an event or a task (server migration 031, `document_links`). */
@Serializable
data class DocumentLinkDto(
	val id: String,
	val url: String,
	val title: String = "",
	val createdAt: String = "",
)

@Serializable
data class DocumentLinkListResponse(val links: List<DocumentLinkDto> = emptyList())

@Serializable
data class DocumentLinkRequest(val url: String, val title: String = "")

@Serializable
data class DocumentLinkRemoved(val removed: Boolean = false)

/** `GET /api/nextcloud`: only whether a Nextcloud is connected matters on the phone. */
@Serializable
data class NextcloudStatusDto(val linked: Boolean = false)

/** One file or folder in the person's Nextcloud; [url] is what a document link to it uses. */
@Serializable
data class NextcloudEntryDto(
	val name: String,
	val path: String,
	val folder: Boolean = false,
	val mime: String? = null,
	val url: String,
)

/** `GET /api/nextcloud/browse`: one folder; [parent] is null at the root. */
@Serializable
data class NextcloudFolderDto(
	val path: String = "",
	val parent: String? = null,
	val entries: List<NextcloudEntryDto> = emptyList(),
)

/** Which route a link hangs off: `/api/events/{id}/links` or `/api/tasks/{id}/links`. */
enum class DocumentLinkKind { EVENT, TASK }

/** Retrofit slice for the document-link routes; [FamilyPlanzApi] inherits it. */
interface DocumentLinkApi {
	@GET("api/events/{id}/links")
	suspend fun eventLinks(@Path("id") id: String): DocumentLinkListResponse

	@POST("api/events/{id}/links")
	suspend fun addEventLink(@Path("id") id: String, @Body body: DocumentLinkRequest): DocumentLinkDto

	@DELETE("api/events/{id}/links/{linkId}")
	suspend fun removeEventLink(@Path("id") id: String, @Path("linkId") linkId: String): DocumentLinkRemoved

	@GET("api/tasks/{id}/links")
	suspend fun taskLinks(@Path("id") id: String): DocumentLinkListResponse

	@POST("api/tasks/{id}/links")
	suspend fun addTaskLink(@Path("id") id: String, @Body body: DocumentLinkRequest): DocumentLinkDto

	@DELETE("api/tasks/{id}/links/{linkId}")
	suspend fun removeTaskLink(@Path("id") id: String, @Path("linkId") linkId: String): DocumentLinkRemoved

	@GET("api/nextcloud")
	suspend fun nextcloudStatus(): NextcloudStatusDto

	@GET("api/nextcloud/browse")
	suspend fun nextcloudBrowse(@Query("path") path: String): NextcloudFolderDto
}

/** Plain document links on events and tasks. Defaults answer "unsupported" so test fakes need nothing. */
interface DocumentLinkSource {
	suspend fun documentLinks(kind: DocumentLinkKind, id: String): ApiResult<List<DocumentLinkDto>> =
		ApiResult.Err(ApiError.Unsupported)

	suspend fun addDocumentLink(kind: DocumentLinkKind, id: String, url: String, title: String): ApiResult<DocumentLinkDto> =
		ApiResult.Err(ApiError.Unsupported)

	suspend fun removeDocumentLink(kind: DocumentLinkKind, id: String, linkId: String): ApiResult<Unit> =
		ApiResult.Err(ApiError.Unsupported)

	/** Whether a Nextcloud is connected (connecting stays on the website). */
	suspend fun nextcloudConnected(): ApiResult<Boolean> = ApiResult.Err(ApiError.Unsupported)

	suspend fun browseNextcloud(path: String): ApiResult<NextcloudFolderDto> = ApiResult.Err(ApiError.Unsupported)
}

class NetworkDocumentLinkSource(private val api: DocumentLinkApi) : DocumentLinkSource {
	override suspend fun documentLinks(kind: DocumentLinkKind, id: String): ApiResult<List<DocumentLinkDto>> =
		apiCall {
			when (kind) {
				DocumentLinkKind.EVENT -> api.eventLinks(id).links
				DocumentLinkKind.TASK -> api.taskLinks(id).links
			}
		}

	override suspend fun addDocumentLink(
		kind: DocumentLinkKind,
		id: String,
		url: String,
		title: String,
	): ApiResult<DocumentLinkDto> = apiCall {
		val body = DocumentLinkRequest(url = url.trim(), title = title.trim())
		when (kind) {
			DocumentLinkKind.EVENT -> api.addEventLink(id, body)
			DocumentLinkKind.TASK -> api.addTaskLink(id, body)
		}
	}

	override suspend fun removeDocumentLink(kind: DocumentLinkKind, id: String, linkId: String): ApiResult<Unit> =
		when (
			val result = apiCall {
				when (kind) {
					DocumentLinkKind.EVENT -> api.removeEventLink(id, linkId)
					DocumentLinkKind.TASK -> api.removeTaskLink(id, linkId)
				}
			}
		) {
			is ApiResult.Ok -> ApiResult.Ok(Unit)
			is ApiResult.Err -> result
		}

	override suspend fun nextcloudConnected(): ApiResult<Boolean> = apiCall { api.nextcloudStatus().linked }

	override suspend fun browseNextcloud(path: String): ApiResult<NextcloudFolderDto> =
		apiCall { api.nextcloudBrowse(path) }
}
