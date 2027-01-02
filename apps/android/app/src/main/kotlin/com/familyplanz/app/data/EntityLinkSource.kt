package com.familyplanz.app.data

import kotlinx.serialization.Serializable
import java.time.LocalDate
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.PATCH
import retrofit2.http.POST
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
data class EntityLinkCreateRequest(val aKind: String, val aId: String, val bKind: String, val bId: String)

/** One thing the "Link…" picker can offer: an open Task, an upcoming Event or an open shopping item. */
data class LinkCandidate(val id: String, val title: String, val hint: String? = null)

@Serializable
data class LinkTaskCandidate(val id: String, val title: String, val completedAt: String? = null, val dueDate: String? = null)

@Serializable
data class LinkTaskCandidates(val tasks: List<LinkTaskCandidate> = emptyList())

@Serializable
data class LinkEventCandidate(val id: String, val title: String, val start: String = "")

@Serializable
data class LinkEventCandidates(val events: List<LinkEventCandidate> = emptyList())

@Serializable
data class LinkGroceryCandidate(val id: String, val name: String)

@Serializable
data class LinkGroceryCandidates(val items: List<LinkGroceryCandidate> = emptyList())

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

	@POST("api/links")
	suspend fun addEntityLink(@Body body: EntityLinkCreateRequest): EntityLinkResponse

	@GET("api/tasks")
	suspend fun linkTaskCandidates(): LinkTaskCandidates

	@GET("api/events")
	suspend fun linkEventCandidates(@Query("from") from: String, @Query("to") to: String): LinkEventCandidates

	@GET("api/groceries")
	suspend fun linkGroceryCandidates(@Query("scope") scope: String): LinkGroceryCandidates

	/** Unpaid bills from the person's Budget (an empty list or an error when it is not connected). */
	@GET("api/budget/bills")
	suspend fun linkBillCandidates(): BudgetBillsResponse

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

	/** Link two items (a Task on one side); an existing pair answers with its row. */
	suspend fun addEntityLink(self: LinkItemKind, selfId: String, other: LinkItemKind, otherId: String): ApiResult<EntityLinkDto> =
		ApiResult.Err(ApiError.Unsupported)

	/** What a [kind] picker offers: open Tasks, Events from a week ago to 90 days ahead, or open shopping items. */
	suspend fun linkCandidates(kind: LinkItemKind): ApiResult<List<LinkCandidate>> = ApiResult.Err(ApiError.Unsupported)
}

class NetworkEntityLinkSource(private val api: EntityLinkApi) : EntityLinkSource {
	override suspend fun entityLinks(kind: LinkItemKind, id: String): ApiResult<List<EntityLinkDto>> =
		apiCall { api.entityLinks(kind.wire, id).links }

	override suspend fun setLinkFollowsDate(linkId: String, follow: Boolean): ApiResult<EntityLinkDto> =
		apiCall { api.followEntityLink(linkId, EntityLinkFollowRequest(follow)).link }

	override suspend fun addEntityLink(
		self: LinkItemKind,
		selfId: String,
		other: LinkItemKind,
		otherId: String,
	): ApiResult<EntityLinkDto> =
		apiCall { api.addEntityLink(EntityLinkCreateRequest(self.wire, selfId, other.wire, otherId)).link }

	override suspend fun linkCandidates(kind: LinkItemKind): ApiResult<List<LinkCandidate>> = apiCall {
		when (kind) {
			LinkItemKind.TASK -> api.linkTaskCandidates().tasks
				.filter { it.completedAt == null }
				.map { LinkCandidate(it.id, it.title, it.dueDate?.take(DATE_CHARS)) }
			LinkItemKind.EVENT -> {
				// /api/events serves at most 62 days per request, so ask in two windows.
				val today = LocalDate.now()
				val windows = listOf(
					today.minusDays(EVENT_DAYS_BACK) to today.plusDays(EVENT_FIRST_WINDOW_END),
					today.plusDays(EVENT_FIRST_WINDOW_END + 1) to today.plusDays(EVENT_DAYS_AHEAD),
				)
				windows.flatMap { (from, to) -> api.linkEventCandidates(from.toString(), to.toString()).events }
					.distinctBy { it.id.substringBefore('~') }
					.map { LinkCandidate(it.id.substringBefore('~'), it.title, it.start.take(DATE_CHARS)) }
			}
			LinkItemKind.GROCERY_ITEM -> listOf("mine", "family").flatMap { scope ->
				runCatching { api.linkGroceryCandidates(scope).items }.getOrDefault(emptyList())
					.map { LinkCandidate(it.id, it.name, scope) }
			}
			LinkItemKind.BILL -> api.linkBillCandidates().bills
				.filter { !it.paid }
				.map { LinkCandidate(it.id, it.title, it.dueDate) }
		}
	}

	override suspend fun removeEntityLink(linkId: String): ApiResult<Unit> =
		when (val result = apiCall { api.removeEntityLink(linkId) }) {
			is ApiResult.Ok -> ApiResult.Ok(Unit)
			is ApiResult.Err -> result
		}
}

private const val DATE_CHARS = 10
private const val EVENT_DAYS_BACK = 7L
private const val EVENT_DAYS_AHEAD = 90L
private const val EVENT_FIRST_WINDOW_END = 50L
