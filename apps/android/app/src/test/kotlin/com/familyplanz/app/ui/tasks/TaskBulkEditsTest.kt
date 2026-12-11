package com.familyplanz.app.ui.tasks

import com.familyplanz.app.data.ApiError
import com.familyplanz.app.data.ApiResult
import com.familyplanz.app.data.CreateTaskRequest
import com.familyplanz.app.data.TaskDto
import com.familyplanz.app.data.TaskSource
import com.familyplanz.app.data.TaskUpdatePatch
import com.familyplanz.app.domain.TaskMapper
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Records every write; ids in [failing] answer a server error. */
private class RecordingSource(private val failing: Set<String> = emptySet()) : TaskSource {
	val puts = mutableListOf<Pair<String, String>>()
	val toggles = mutableListOf<String>()
	val deletes = mutableListOf<String>()

	private fun err() = ApiResult.Err(ApiError.Server("boom"))

	override suspend fun updateTask(id: String, patch: TaskUpdatePatch): ApiResult<TaskDto> {
		puts += id to patch.json.toString()
		if (id in failing) return err()
		val inactive = patch.json["inactive"]?.jsonPrimitive?.content?.toBoolean()
		val priority = patch.json["priority"]?.jsonPrimitive?.content ?: "normal"
		return ApiResult.Ok(TaskDto(id = id, title = id.uppercase(), inactive = inactive, priority = priority))
	}

	override suspend fun toggleComplete(id: String): ApiResult<TaskDto> {
		toggles += id
		return if (id in failing) err() else ApiResult.Ok(TaskDto(id = id, title = id.uppercase(), completedAt = "2026-11-04T12:00:00Z"))
	}

	override suspend fun deleteTask(id: String): ApiResult<Unit> {
		deletes += id
		return if (id in failing) err() else ApiResult.Ok(Unit)
	}

	override suspend fun allTasks(): ApiResult<List<TaskDto>> = error("unused")
	override suspend fun createTask(request: CreateTaskRequest): ApiResult<TaskDto> = error("unused")
	override suspend fun requestFocusStart(taskId: String): ApiResult<Unit> = error("unused")
	override suspend fun requestFocusStop(): ApiResult<Unit> = error("unused")
	override suspend fun respondToAssignment(taskId: String, status: String): ApiResult<TaskDto> = error("unused")
	override suspend fun cachedTasks(): List<TaskDto>? = null
}

/** #345 set inactive + #346 multi-select bulk edits (one request per task, like the web). */
class TaskBulkEditsTest {
	private val rows = listOf("a", "b", "c").map { TaskMapper.fromDto(TaskDto(id = it, title = it.uppercase())) } +
		TaskMapper.fromDto(TaskDto(id = "done", title = "DONE", completedAt = "2026-11-01T00:00:00Z"))
	private val state = MutableStateFlow<TasksUiState>(TasksUiState.Ready(rows, meId = "me"))

	private fun ready() = state.value as TasksUiState.Ready

	private fun selecting(vararg ids: String) {
		state.value = ready().withSelecting(true)
		ids.forEach { state.value = state.value.withSelectionToggled(it) }
	}

	@Test
	fun `selection toggles, select-all takes the shown rows, leaving clears`() {
		selecting("a", "b")
		assertTrue(ready().selecting)
		assertEquals(setOf("a", "b"), ready().selected)
		state.value = state.value.withSelectionToggled("a")
		assertEquals(setOf("b"), ready().selected)
		state.value = state.value.withAllSelected(listOf("a", "b", "c"))
		assertEquals(setOf("a", "b", "c"), ready().selected)
		state.value = state.value.withSelecting(false)
		assertFalse(ready().selecting)
		assertEquals(emptySet<String>(), ready().selected)
	}

	@Test
	fun `set inactive flips the row at once and names what happened`() = runBlocking {
		val source = RecordingSource()
		val outcome = TaskBulkEdits(source, state).setInactive(rows[0], true)
		assertEquals(listOf("a" to """{"inactive":true}"""), source.puts)
		assertTrue(ready().tasks.first { it.id == "a" }.inactive)
		assertEquals("\"A\" set inactive — it stays below your active tasks.", outcome.message)
		val back = TaskBulkEdits(source, state).setInactive(ready().tasks.first { it.id == "a" }, false)
		assertEquals("\"A\" is active again.", back.message)
	}

	@Test
	fun `set inactive failure puts the row back`() = runBlocking {
		val outcome = TaskBulkEdits(RecordingSource(failing = setOf("a")), state).setInactive(rows[0], true)
		assertFalse(ready().tasks.first { it.id == "a" }.inactive)
		assertEquals("boom", outcome.message)
	}

	@Test
	fun `bulk patch sends one PUT per selected task and leaves select mode on success`() = runBlocking {
		selecting("a", "c")
		val source = RecordingSource()
		val outcome = TaskBulkEdits(source, state).patchSelected(TaskUpdatePatch.priority("high"), "Priority set to High")
		assertEquals(setOf("a", "c"), source.puts.map { it.first }.toSet())
		assertTrue(source.puts.all { it.second == """{"priority":"high"}""" })
		assertEquals("Priority set to High — 2 tasks.", outcome.message)
		assertFalse(ready().selecting)
	}

	@Test
	fun `bulk partial failure names the failed tasks and keeps them selected`() = runBlocking {
		selecting("a", "b")
		val outcome = TaskBulkEdits(RecordingSource(failing = setOf("b")), state)
			.patchSelected(TaskUpdatePatch.inactive(true), "Set inactive")
		assertEquals("Couldn't update \"B\" — try again.", outcome.message)
		assertEquals(setOf("b"), ready().selected)
		assertTrue(ready().selecting)
		assertTrue(ready().tasks.first { it.id == "a" }.inactive)
	}

	@Test
	fun `bulk complete only toggles open tasks`() = runBlocking {
		selecting("a", "done")
		val source = RecordingSource()
		val outcome = TaskBulkEdits(source, state).completeSelected()
		assertEquals(listOf("a"), source.toggles)
		assertTrue(ready().tasks.first { it.id == "a" }.completed)
		assertEquals("Marked done — 1 task.", outcome.message)
	}

	@Test
	fun `bulk delete removes what the server deleted`() = runBlocking {
		selecting("a", "b")
		val outcome = TaskBulkEdits(RecordingSource(), state).deleteSelected()
		assertEquals(listOf("c", "done"), ready().tasks.map { it.id })
		assertEquals("Deleted 2 tasks.", outcome.message)
		assertFalse(ready().selecting)
	}
}
