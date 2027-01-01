package com.familyplanz.app.data

import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/** Document-link wire contract (server migration 031: `/api/events|tasks/{id}/links`). */
class DocumentLinkContractTest {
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
	fun `GET event links parses the list and ignores unknown fields`() = runBlocking {
		server.enqueue(
			MockResponse().setBody(
				"""{"links":[{"id":"l1","url":"https://files.example.com/a.pdf","title":"Lease","createdAt":"2027-01-01T00:00:00.000Z","extra":1}]}""",
			),
		)

		val result = repo.documentLinks(DocumentLinkKind.EVENT, "ev1")

		val recorded = server.takeRequest()
		assertEquals("GET", recorded.method)
		assertEquals("/api/events/ev1/links", recorded.path)
		assertEquals("Bearer fp_token123", recorded.getHeader("Authorization"))
		result as ApiResult.Ok
		assertEquals(listOf("Lease"), result.value.map { it.title })
	}

	@Test
	fun `POST task link sends the trimmed address and title`() = runBlocking {
		server.enqueue(MockResponse().setBody("""{"id":"l2","url":"https://a.example.com/x","title":"x","createdAt":""}"""))

		val result = repo.addDocumentLink(DocumentLinkKind.TASK, "t1", " https://a.example.com/x ", " ")

		val recorded = server.takeRequest()
		assertEquals("POST", recorded.method)
		assertEquals("/api/tasks/t1/links", recorded.path)
		assertTrue(recorded.body.readUtf8().contains("\"url\":\"https://a.example.com/x\""))
		result as ApiResult.Ok
		assertEquals("l2", result.value.id)
	}

	@Test
	fun `DELETE task link answers Ok and a 403 maps to Forbidden`() = runBlocking {
		server.enqueue(MockResponse().setBody("""{"removed":true}"""))
		val deniedBody = """{"error":"Only the person who added a link, or the owner, can remove it."}"""
		server.enqueue(MockResponse().setResponseCode(403).setBody(deniedBody))

		assertEquals(ApiResult.Ok(Unit), repo.removeDocumentLink(DocumentLinkKind.TASK, "t1", "l1"))
		assertEquals("/api/tasks/t1/links/l1", server.takeRequest().path)
		val denied = repo.removeDocumentLink(DocumentLinkKind.EVENT, "ev1", "l9")
		assertTrue(denied is ApiResult.Err && denied.error is ApiError.Forbidden)
	}

	@Test
	fun `GET nextcloud says whether it is connected`() = runBlocking {
		server.enqueue(MockResponse().setBody("""{"linked":true,"baseUrl":"https://c.example.com","username":"sam"}"""))

		val result = repo.nextcloudConnected()

		assertEquals("/api/nextcloud", server.takeRequest().path)
		assertEquals(ApiResult.Ok(true), result)
	}

	@Test
	fun `GET nextcloud browse sends the path and parses entries`() = runBlocking {
		server.enqueue(
			MockResponse().setBody(
				"""{"path":"/Leases","parent":"","entries":[""" +
					"""{"name":"a.pdf","path":"/Leases/a.pdf","folder":false,""" +
					""""mime":"application/pdf","url":"https://c.example.com/f/9"}]}""",
			),
		)

		val result = repo.browseNextcloud("/Leases")

		assertEquals("/api/nextcloud/browse?path=%2FLeases", server.takeRequest().path)
		result as ApiResult.Ok
		assertEquals("https://c.example.com/f/9", result.value.entries.single().url)
		assertEquals("", result.value.parent)
	}
}
