package com.familyplanz.app.data

import kotlinx.serialization.Serializable
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Path

/** One task list (server migration 029, `/api/task-lists`): a named batch of Tasks with one due date. */
@Serializable
data class TaskListDto(
	val id: String,
	val title: String,
	val dueDate: String? = null,
	val displayMode: String = "single",
	val taskIds: List<String> = emptyList(),
	val total: Int = 0,
	val done: Int = 0,
)

@Serializable
data class TaskListsResponse(val lists: List<TaskListDto> = emptyList())

@Serializable
data class TaskListOneResponse(val list: TaskListDto)

@Serializable
data class TaskListCreateRequest(val title: String, val taskIds: List<String> = emptyList())

@Serializable
data class TaskListDoneRequest(val done: Boolean)

@Serializable
data class TaskListArchived(val archivedTaskIds: List<String> = emptyList())

@Serializable
data class TaskListRemoved(val success: Boolean = false)

/** Retrofit slice for the task-list routes; [FamilyPlanzApi] inherits it. */
interface TaskListApi {
	@GET("api/task-lists")
	suspend fun taskLists(): TaskListsResponse

	@POST("api/task-lists")
	suspend fun createTaskList(@Body body: TaskListCreateRequest): TaskListOneResponse

	@POST("api/task-lists/{id}/done")
	suspend fun setTaskListDone(@Path("id") id: String, @Body body: TaskListDoneRequest): TaskListOneResponse

	@POST("api/task-lists/{id}/archive")
	suspend fun archiveTaskList(@Path("id") id: String): TaskListArchived

	@DELETE("api/task-lists/{id}")
	suspend fun deleteTaskList(@Path("id") id: String): TaskListRemoved
}

/** Task lists. Defaults answer "unsupported" (an older server, a test fake). */
interface TaskListSource {
	suspend fun taskLists(): ApiResult<List<TaskListDto>> = ApiResult.Err(ApiError.Unsupported)

	suspend fun createTaskList(title: String): ApiResult<TaskListDto> = ApiResult.Err(ApiError.Unsupported)

	/** Check (or reopen) every task in the list at once. */
	suspend fun setTaskListDone(id: String, done: Boolean): ApiResult<TaskListDto> = ApiResult.Err(ApiError.Unsupported)

	/** Complete and archive the list's tasks and the list itself. */
	suspend fun archiveTaskList(id: String): ApiResult<Unit> = ApiResult.Err(ApiError.Unsupported)

	suspend fun deleteTaskList(id: String): ApiResult<Unit> = ApiResult.Err(ApiError.Unsupported)
}

class NetworkTaskListSource(private val api: TaskListApi) : TaskListSource {
	/** 404 = a server that predates task lists: the card stays hidden. */
	override suspend fun taskLists(): ApiResult<List<TaskListDto>> =
		apiCall(statusError = { code -> ApiError.Unsupported.takeIf { code == 404 } }) { api.taskLists().lists }

	override suspend fun createTaskList(title: String): ApiResult<TaskListDto> =
		apiCall { api.createTaskList(TaskListCreateRequest(title.trim())).list }

	override suspend fun setTaskListDone(id: String, done: Boolean): ApiResult<TaskListDto> =
		apiCall { api.setTaskListDone(id, TaskListDoneRequest(done)).list }

	override suspend fun archiveTaskList(id: String): ApiResult<Unit> =
		when (val result = apiCall { api.archiveTaskList(id) }) {
			is ApiResult.Ok -> ApiResult.Ok(Unit)
			is ApiResult.Err -> result
		}

	override suspend fun deleteTaskList(id: String): ApiResult<Unit> =
		when (val result = apiCall { api.deleteTaskList(id) }) {
			is ApiResult.Ok -> ApiResult.Ok(Unit)
			is ApiResult.Err -> result
		}
}
