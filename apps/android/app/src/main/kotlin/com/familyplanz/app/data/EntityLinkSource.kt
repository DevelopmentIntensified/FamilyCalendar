package com.familyplanz.app.data

import kotlinx.serialization.Serializable
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.PATCH
import retrofit2.http.Path
import retrofit2.http.Query

/** The other end of a link (server migration 030): what a Task, Event, shopping item or Bill is linked to. */
@Serializable
data class LinkEndDto(
	val kind: String,
	val id: String,
	val title: String = "",
	val at: String? = null,
	val done: Boolean = false,
	val amountCents: Int? = null,
)

/** One link seen from the item you asked about; [followDate] is the Task <-> Event "due date follows" switch (033). */
@Serializable
data class EntityLinkDto(
	val id: String,
	val other: LinkEndDto,
	val followDate: Boolean = false,
)

@Serializable
data class EntityLinkListResponse(val links: List<EntityLinkDto> = emptyList())

@Serializable
data class EntityLinkResponse(val link: EntityLinkDto)

@Serializable
data class EntityLinkFollowRequest(val followDate: Boolean)

@Serializable
data class EntityLinkRemoved(val success: Boolean = false)

/** The kinds the server links; the wire spelling is [wire]. */
enum class LinkItemKind(val wire: String) { TASK("task"), EVENT("event"), BILL("bill"), GROCERY_ITEM("grocery_item") }

/** Retrofit slice for `/api/links`; [FamilyPlanzApi] inherits it. */
interface EntityLinkApi {
	@GET("api/links")
	suspend fun entityLinks(@Query("kind") kind: String, @Query("id") id: String): EntityLinkListResponse

	@PATCH("api/links/{id}")
	suspend fun followEntityLink(@Path("id") id: String, @Body body: EntityLinkFollowRequest): EntityLinkResponse

	@DELETE("api/links/{id}")
	suspend fun removeEntityLink(@Path("id") id: String): EntityLinkRemoved
}

/** What a Task, Event or shopping item is linked to. Defaults answer "unsupported" so test fakes need nothing. */
interface EntityLinkSource {
	suspend fun entityLinks(kind: LinkItemKind, id: String): ApiResult<List<EntityLinkDto>> =
		ApiResult.Err(ApiError.Unsupported)

	suspend fun setLinkFollowsDate(linkId: String, follow: Boolean): ApiResult<EntityLinkDto> =
		ApiResult.Err(ApiError.Unsupported)

	suspend fun removeEntityLink(linkId: String): ApiResult<Unit> = ApiResult.Err(ApiError.Unsupported)
}

class NetworkEntityLinkSource(private val api: EntityLinkApi) : EntityLinkSource {
	override suspend fun entityLinks(kind: LinkItemKind, id: String): ApiResult<List<EntityLinkDto>> =
		apiCall { api.entityLinks(kind.wire, id).links }

	override suspend fun setLinkFollowsDate(linkId: String, follow: Boolean): ApiResult<EntityLinkDto> =
		apiCall { api.followEntityLink(linkId, EntityLinkFollowRequest(follow)).link }

	override suspend fun removeEntityLink(linkId: String): ApiResult<Unit> =
		when (val result = apiCall { api.removeEntityLink(linkId) }) {
			is ApiResult.Ok -> ApiResult.Ok(Unit)
			is ApiResult.Err -> result
		}
}
