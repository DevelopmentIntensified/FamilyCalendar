package com.familyplanz.app.ui.tasks

import com.familyplanz.app.data.ApiError
import com.familyplanz.app.data.ApiResult
import com.familyplanz.app.data.TaskDto
import com.familyplanz.app.data.TaskSource
import com.familyplanz.app.data.TaskUpdatePatch
import com.familyplanz.app.domain.Task
import com.familyplanz.app.domain.TaskMapper
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update

/**
 * #345 set inactive and #346 multi-select bulk edits, mirroring the web's
 * TasksPageState: optimistic where the outcome is known, one request per
 * task (no bulk endpoint), the toast names what happened and how many, and
 * a partial failure keeps only the failed rows selected.
 */
class TaskBulkEdits(
	private val source: TaskSource,
	private val ui: MutableStateFlow<TasksUiState>,
) {
	/** Park or un-park one task; the row moves at once, a failure puts it back. */
	suspend fun setInactive(task: Task, inactive: Boolean): MutationOutcome {
		ui.update { it.withTask(task.copy(inactive = inactive)).withBusy(task.id, true) }
		val result = source.updateTask(task.id, TaskUpdatePatch.inactive(inactive))
		ui.update { it.withBusy(task.id, false) }
		return when (result) {
			is ApiResult.Ok -> {
				ui.update { it.withTask(result.value) }
				MutationOutcome(inactiveNote(task.title, inactive))
			}

			is ApiResult.Err -> {
				ui.update { it.withTask(task) }
				result.outcome()
			}
		}
	}

	/** One PUT per selected task with the same [patch]; [label] names the change in the toast. */
	suspend fun patchSelected(patch: TaskUpdatePatch, label: String): MutationOutcome {
		val picked = selectedTasks()
		if (patch.json.containsKey("inactive")) {
			val parked = patch.json["inactive"].toString() == "true"
			ui.update { state -> picked.fold(state) { acc, task -> acc.withTask(task.copy(inactive = parked)) } }
		}
		return settle(picked, label) { source.updateTask(it.id, patch) }
	}

	/** Bulk ✓ Done: open picks only, flipped at once; a failure reopens that row. */
	suspend fun completeSelected(): MutationOutcome {
		val open = selectedTasks().filterNot { it.completed }
		ui.update { state -> open.fold(state) { acc, task -> acc.withTask(task.copy(completed = true)) } }
		return settle(open, "Marked done") { source.toggleComplete(it.id) }
	}

	/** Bulk delete; the server's yes removes the row. */
	suspend fun deleteSelected(): MutationOutcome {
		val picked = selectedTasks()
		val results = fanOut(picked) { task -> source.deleteTask(task.id) }
		val failed = results.filter { it.second is ApiResult.Err }.map { it.first }
		ui.update { state -> results.filter { it.second is ApiResult.Ok }.fold(state) { acc, (task, _) -> acc.withoutTask(task.id) } }
		return finish(results, failed) { "Deleted ${count(it)}." }
	}

	private suspend fun settle(
		tasks: List<Task>,
		label: String,
		call: suspend (Task) -> ApiResult<TaskDto>,
	): MutationOutcome {
		val results = fanOut(tasks, call)
		val failed = results.filter { it.second is ApiResult.Err }.map { it.first }
		ui.update { state ->
			results.fold(state) { acc, (task, result) ->
				when (result) {
					is ApiResult.Ok -> acc.withTask(TaskMapper.fromDto(result.value))
					is ApiResult.Err -> acc.withTask(task)
				}
			}
		}
		return finish(results, failed) { "$label — ${count(it)}." }
	}

	private fun <T> finish(
		results: List<Pair<Task, ApiResult<T>>>,
		failed: List<Task>,
		success: (Int) -> String,
	): MutationOutcome {
		val unauthorized = results.any { (it.second as? ApiResult.Err)?.error is ApiError.Unauthorized }
		return when {
			unauthorized -> MutationOutcome(unauthorized = true)
			failed.isEmpty() -> {
				ui.update { it.withSelecting(false) }
				MutationOutcome(success(results.size))
			}

			else -> {
				ui.update { it.withAllSelected(failed.map(Task::id)) }
				val names = failed.joinToString(", ") { "\"${it.title}\"" }
				MutationOutcome("Couldn't update $names — try again.")
			}
		}
	}

	private fun selectedTasks(): List<Task> {
		val state = ui.value as? TasksUiState.Ready ?: return emptyList()
		return state.tasks.filter { it.id in state.selected }
	}

	private suspend fun <T> fanOut(
		tasks: List<Task>,
		call: suspend (Task) -> ApiResult<T>,
	): List<Pair<Task, ApiResult<T>>> = coroutineScope {
		tasks.map { task -> async { task to call(task) } }.awaitAll()
	}
}

private fun count(n: Int): String = if (n == 1) "1 task" else "$n tasks"

internal fun inactiveNote(title: String, inactive: Boolean): String = if (inactive) {
	"\"$title\" set inactive — it stays below your active tasks."
} else {
	"\"$title\" is active again."
}

private fun ApiResult.Err.outcome(): MutationOutcome =
	if (error is ApiError.Unauthorized) MutationOutcome(unauthorized = true) else MutationOutcome(error.message)
