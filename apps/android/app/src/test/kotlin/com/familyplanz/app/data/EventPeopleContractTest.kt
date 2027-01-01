package com.familyplanz.app.data

import com.familyplanz.app.ui.pickerMatches
import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/** Lodestone people and documents wire contract (server migration 034: `/api/lodestone/...`). */
class EventPeopleContractTest {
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
	fun `GET people reads the tags and the linked flag`() = runBlocking {
		server.enqueue(MockResponse().setBody("""{"people":[{"contactId":"p1","name":"Sam Lee"}],"linked":true}"""))

		val result = repo.eventPeople("e1")

		assertEquals("/api/lodestone/events/e1/people", server.takeRequest().path)
		result as ApiResult.Ok
		assertEquals("Sam Lee", result.value.people.single().name)
		assertEquals(true, result.value.linked)
	}

	@Test
	fun `PUT people sends the whole list and reads synced`() = runBlocking {
		server.enqueue(MockResponse().setBody("""{"people":[{"contactId":"p1","name":"Sam Lee"}],"synced":false}"""))

		val result = repo.setEventPeople("e1", listOf(EventPersonDto("p1", "Sam Lee")))

		val recorded = server.takeRequest()
		assertEquals("PUT", recorded.method)
		assertTrue(recorded.body.readUtf8().contains(""""contactId":"p1""""))
		result as ApiResult.Ok
		assertEquals(false, result.value.synced)
	}

	@Test
	fun `documents list add and remove hit the person routes`() = runBlocking {
		server.enqueue(MockResponse().setBody("""{"documents":[{"id":"d1","title":"Lease","url":"https://x.example/l"}]}"""))
		server.enqueue(MockResponse().setBody("""{"documents":[]}"""))
		server.enqueue(MockResponse().setBody("""{"documents":[]}"""))

		val listed = repo.personDocuments("p1")
		repo.addPersonDocument("p1", " Scan ", " https://x.example/s ")
		repo.removePersonDocument("p1", "d1")

		assertEquals("/api/lodestone/people/p1/documents", server.takeRequest().path)
		val add = server.takeRequest()
		assertEquals("POST", add.method)
		assertTrue(add.body.readUtf8().contains(""""title":"Scan""""))
		val remove = server.takeRequest()
		assertEquals("DELETE", remove.method)
		assertEquals("/api/lodestone/people/p1/documents/d1", remove.path)
		listed as ApiResult.Ok
		assertEquals("Lease", listed.value.single().title)
	}

	@Test
	fun `picker hides tagged people and puts prefix matches first`() {
		val everyone = listOf(LodestonePersonDto("a", "Sam Lee"), LodestonePersonDto("b", "Pat Kim"), LodestonePersonDto("c", "Rosa Sam"))
		val tagged = listOf(EventPersonDto("b", "Pat Kim"))

		assertEquals(listOf("a", "c"), pickerMatches(everyone, tagged, "sam").map { it.id })
		assertEquals(listOf("c", "a"), pickerMatches(everyone, tagged, "").map { it.id })
	}
}
