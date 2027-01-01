package com.familyplanz.app.data

import kotlinx.serialization.Serializable
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.PUT
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query

/** `GET /api/budget`: where this person's Budget app is and whether it is connected. The token never comes back. */
@Serializable
data class BudgetConnectionDto(
	val connected: Boolean = false,
	val baseUrl: String? = null,
	val needsNewToken: Boolean = false,
)

@Serializable
data class BudgetConnectionResponse(val connection: BudgetConnectionDto = BudgetConnectionDto())

@Serializable
data class BudgetConnectRequest(val baseUrl: String, val token: String? = null)

/** One bill as Budget sends it (id is `ruleId:yyyy-MM`); [amount] is dollars. */
@Serializable
data class BudgetBillDto(
	val id: String,
	val title: String = "",
	val amount: Double = 0.0,
	val dueDate: String = "",
	val category: String = "",
	val paid: Boolean = false,
	val paidOn: String? = null,
	val overdue: Boolean = false,
)

@Serializable
data class BudgetBillsResponse(val bills: List<BudgetBillDto> = emptyList())

@Serializable
data class BudgetPaidResponse(val bill: BudgetBillDto, val alreadyPaid: Boolean = false)

@Serializable
data class BudgetPaidRequest(val paidOn: String? = null)

@Serializable
data class BudgetDisconnected(val success: Boolean = false)

/** Retrofit slice for `/api/budget`; [FamilyPlanzApi] inherits it so links can offer bills too. */
interface BudgetApi {
	@GET("api/budget")
	suspend fun budgetConnection(): BudgetConnectionResponse

	@PUT("api/budget")
	suspend fun connectBudget(@Body body: BudgetConnectRequest): BudgetConnectionResponse

	@DELETE("api/budget")
	suspend fun disconnectBudget(): BudgetDisconnected

	@GET("api/budget/bills")
	suspend fun budgetBills(@Query("includePaid") includePaid: Boolean = false): BudgetBillsResponse

	@POST("api/budget/bills/{id}/paid")
	suspend fun markBudgetBillPaid(@Path("id") id: String, @Body body: BudgetPaidRequest = BudgetPaidRequest()): BudgetPaidResponse
}

/** The Bills page's data. */
interface BudgetSource {
	suspend fun connection(): ApiResult<BudgetConnectionDto>

	suspend fun connect(baseUrl: String, token: String?): ApiResult<BudgetConnectionDto>

	suspend fun disconnect(): ApiResult<Unit>

	suspend fun bills(): ApiResult<List<BudgetBillDto>>

	suspend fun markPaid(id: String): ApiResult<BudgetBillDto>
}

class NetworkBudgetSource(private val api: BudgetApi) : BudgetSource {
	override suspend fun connection() = apiCall { api.budgetConnection().connection }

	override suspend fun connect(baseUrl: String, token: String?) =
		apiCall { api.connectBudget(BudgetConnectRequest(baseUrl.trim(), token?.trim()?.ifEmpty { null })).connection }

	override suspend fun disconnect(): ApiResult<Unit> =
		when (val result = apiCall { api.disconnectBudget() }) {
			is ApiResult.Ok -> ApiResult.Ok(Unit)
			is ApiResult.Err -> result
		}

	override suspend fun bills() = apiCall { api.budgetBills(includePaid = true).bills }

	override suspend fun markPaid(id: String) = apiCall { api.markBudgetBillPaid(id).bill }
}
