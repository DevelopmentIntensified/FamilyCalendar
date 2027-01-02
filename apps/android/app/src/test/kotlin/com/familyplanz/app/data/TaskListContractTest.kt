package com.familyplanz.app.data

import com.familyplanz.app.ui.tasks.collapsedListTaskIds
import com.familyplanz.app.ui.tasks.taskListDueText
import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/** Task-list wire contract (server migration 029: `/api/task-lists`). */
class TaskListContractTest {
	private lateinit var server: MockWebServer
	private lateinit var repo: TaskRepository

	@Before
	fun setUp() {
		server = MockWebServer()
		server.start()
		repo = NetworkTaskRepository(ApiFactory.create(server.url("/").toString()) { "fp_token123" })
	}

	@After
	fun tearDown() {
		server.shutdown()
	}

	@Test
	fun `GET task-lists parses lists and ignores unknown fields`() = runBlocking {
		server.enqueue(
			MockResponse().setBody(
				"""{"lists":[{"id":"l1","title":"Party prep","dueDate":"2027-03-10T12:00:00.000Z",""" +
					""""displayMode":"single","taskIds":["a","b"],"total":2,"done":1,"createdAt":"x","updatedAt":"y"}]}""",
			),
		)

		val result = repo.taskLists()

		assertEquals("GET", server.takeRequest().method)
		val lists = (result as ApiResult.Ok).value
		assertEquals(1, lists.size)
		assertEquals("Party prep", lists[0].title)
		assertEquals(1, lists[0].done)
		assertEquals(listOf("a", "b"), lists[0].taskIds)
	}

	@Test
	fun `a server without task lists answers Unsupported`() = runBlocking {
		server.enqueue(MockResponse().setResponseCode(404).setBody("""{"error":"not found"}"""))

		val result = repo.taskLists()

		assertTrue(result is ApiResult.Err && result.error == ApiError.Unsupported)
	}

	@Test
	fun `checking a list posts done and archive posts to the archive route`() = runBlocking {
		server.enqueue(
			MockResponse().setBody("""{"list":{"id":"l1","title":"P","taskIds":["a"],"total":1,"done":1}}"""),
		)
		server.enqueue(MockResponse().setBody("""{"archivedTaskIds":["a"]}"""))

		val checked = repo.setTaskListDone("l1", true)
		val first = server.takeRequest()
		val archived = repo.archiveTaskList("l1")
		val second = server.takeRequest()

		assertEquals("POST", first.method)
		assertEquals("/api/task-lists/l1/done", first.path)
		assertEquals("""{"done":true}""", first.body.readUtf8())
		assertEquals(1, (checked as ApiResult.Ok).value.done)
		assertEquals("/api/task-lists/l1/archive", second.path)
		assertTrue(archived is ApiResult.Ok)
	}

	@Test
	fun `due text shows the calendar day or No date`() {
		assertEquals("No date", taskListDueText(null))
		assertTrue(taskListDueText("2027-03-10T12:00:00.000Z").endsWith("10"))
	}

	@Test
	fun `only lists shown as one row fold their tasks out of the main list`() {
		val single = TaskListDto(id = "l1", title = "A", taskIds = listOf("a", "b"))
		val expanded = TaskListDto(id = "l2", title = "B", displayMode = "expanded", taskIds = listOf("c"))

		assertEquals(setOf("a", "b"), collapsedListTaskIds(listOf(single, expanded)))
	}

	@Test
	fun `adding tasks patches the list and creating in a list posts a listId`() = runBlocking {
		server.enqueue(MockResponse().setBody("""{"list":{"id":"l1","title":"P","taskIds":["a","b"],"total":2,"done":0}}"""))
		server.enqueue(MockResponse().setBody("""{"success":true,"task":{"id":"t9","title":"Balloons"}}"""))

		val added = repo.addTasksToList("l1", listOf("b"))
		val patch = server.takeRequest()
		val created = repo.createTaskInList("l1", " Balloons ")
		val post = server.takeRequest()

		assertEquals("PATCH", patch.method)
		assertEquals("/api/task-lists/l1", patch.path)
		assertEquals("""{"addTaskIds":["b"]}""", patch.body.readUtf8())
		assertEquals(2, (added as ApiResult.Ok).value.total)
		assertEquals("POST", post.method)
		assertEquals("/api/tasks", post.path)
		assertTrue(post.body.readUtf8().contains(""""listId":"l1""""))
		assertTrue(created is ApiResult.Ok)
	}
}
