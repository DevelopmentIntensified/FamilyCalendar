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
}
