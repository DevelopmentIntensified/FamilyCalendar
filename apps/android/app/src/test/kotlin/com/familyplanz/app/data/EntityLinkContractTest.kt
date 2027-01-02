package com.familyplanz.app.data

import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/** Entity-link wire contract (server migrations 030/033: `/api/links`). */
class EntityLinkContractTest {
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
	fun `GET links sends kind and id and parses the other end`() = runBlocking {
		server.enqueue(
			MockResponse().setBody(
				"""{"links":[{"id":"l1","followDate":true,"other":{"kind":"event","id":"e1","title":"Recital",""" +
					""""at":"2027-03-01T10:00:00.000Z","done":false,"amountCents":null,"extra":1}}]}""",
			),
		)

		val result = repo.entityLinks(LinkItemKind.TASK, "t1")

		val recorded = server.takeRequest()
		assertEquals("GET", recorded.method)
		assertEquals("/api/links?kind=task&id=t1", recorded.path)
		result as ApiResult.Ok
		assertEquals("Recital", result.value.single().other.title)
		assertTrue(result.value.single().followDate)
	}

	@Test
	fun `GET links tolerates a missing followDate`() = runBlocking {
		server.enqueue(MockResponse().setBody("""{"links":[{"id":"l1","other":{"kind":"grocery_item","id":"g1","title":"Balloons"}}]}"""))

		val result = repo.entityLinks(LinkItemKind.EVENT, "e1")

		result as ApiResult.Ok
		assertEquals(false, result.value.single().followDate)
	}

	@Test
	fun `PATCH follow sends followDate and DELETE removes the link`() = runBlocking {
		server.enqueue(MockResponse().setBody("""{"link":{"id":"l1","followDate":true,"other":{"kind":"event","id":"e1","title":"Recital"}}}"""))
		server.enqueue(MockResponse().setBody("""{"success":true}"""))

		val followed = repo.setLinkFollowsDate("l1", true)
		val patch = server.takeRequest()
		assertEquals("PATCH", patch.method)
		assertEquals("/api/links/l1", patch.path)
		assertTrue(patch.body.readUtf8().contains("\"followDate\":true"))
		followed as ApiResult.Ok
		assertTrue(followed.value.followDate)

		val removed = repo.removeEntityLink("l1")
		val delete = server.takeRequest()
		assertEquals("DELETE", delete.method)
		assertEquals("/api/links/l1", delete.path)
		assertTrue(removed is ApiResult.Ok)
	}

	@Test
	fun `POST links sends both ends and parses the link`() = runBlocking {
		server.enqueue(
			MockResponse().setBody(
				"""{"link":{"id":"l9","followDate":false,"other":{"kind":"event","id":"e1","title":"Recital"}}}""",
			),
		)

		val result = repo.addEntityLink(LinkItemKind.TASK, "t1", LinkItemKind.EVENT, "e1")

		val recorded = server.takeRequest()
		assertEquals("POST", recorded.method)
		assertEquals("/api/links", recorded.path)
		val body = recorded.body.readUtf8()
		assertTrue(body.contains("\"aKind\":\"task\""))
		assertTrue(body.contains("\"bKind\":\"event\""))
		result as ApiResult.Ok
		assertEquals("l9", result.value.id)
	}

	@Test
	fun `task candidates skip completed tasks`() = runBlocking {
		server.enqueue(
			MockResponse().setBody(
				"""{"tasks":[{"id":"a","title":"Open","dueDate":"2027-01-05T10:00:00.000Z"},""" +
						"""{"id":"b","title":"Done","completedAt":"2027-01-01T00:00:00Z"}]}""",
			),
		)

		val result = repo.linkCandidates(LinkItemKind.TASK)

		result as ApiResult.Ok
		assertEquals(listOf("Open"), result.value.map { it.title })
		assertEquals("2027-01-05", result.value.single().hint)
	}

	@Test
	fun `event candidates collapse a series to its master id`() = runBlocking {
		server.enqueue(
			MockResponse().setBody(
				"""{"events":[{"id":"m1~2027-01-05","title":"Class","start":"2027-01-05T10:00:00Z"},""" +
						"""{"id":"m1~2027-01-12","title":"Class","start":"2027-01-12T10:00:00Z"}]}""",
			),
		)

		// The picker asks in two date windows; the second has nothing.
		server.enqueue(MockResponse().setBody("""{"events":[]}"""))

		val result = repo.linkCandidates(LinkItemKind.EVENT)

		result as ApiResult.Ok
		assertEquals(listOf("m1"), result.value.map { it.id })
	}
}
