package com.familyplanz.app.data

import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/** Bills wire contract (`/api/budget`, server migration 035). */
class BudgetContractTest {
	private lateinit var server: MockWebServer
	private lateinit var source: BudgetSource
	private lateinit var links: EntityLinkSource

	@Before
	fun setUp() {
		server = MockWebServer()
		server.start()
		val api = ApiFactory.create(server.url("/").toString()) { "fp_token123" }
		source = NetworkBudgetSource(api)
		links = NetworkEntityLinkSource(api)
	}

	@After
	fun tearDown() {
		server.shutdown()
	}

	@Test
	fun `connect sends address and token and never reads a token back`() = runBlocking {
		server.enqueue(MockResponse().setBody("""{"connection":{"connected":true,"baseUrl":"https://b.example.com"}}"""))

		val result = source.connect(" https://b.example.com ", " lbt_abcdefghij ")

		val recorded = server.takeRequest()
		assertEquals("PUT", recorded.method)
		assertEquals("/api/budget", recorded.path)
		assertTrue(recorded.body.readUtf8().contains(""""baseUrl":"https://b.example.com","token":"lbt_abcdefghij""""))
		assertTrue((result as ApiResult.Ok).value.connected)
	}

	@Test
	fun `bills and mark paid use Budget ids`() = runBlocking {
		server.enqueue(
			MockResponse().setBody(
				"""{"bills":[{"id":"rent:2027-01","title":"Rent","amount":1200.5,""" +
					""""dueDate":"2027-01-01","overdue":true,"extra":1}]}""",
			),
		)
		server.enqueue(
			MockResponse().setBody(
				"""{"bill":{"id":"rent:2027-01","title":"Rent","amount":1200.5,""" +
					""""dueDate":"2027-01-01","paid":true},"alreadyPaid":false}""",
			),
		)

		val bills = (source.bills() as ApiResult.Ok).value
		val paid = (source.markPaid("rent:2027-01") as ApiResult.Ok).value

		assertEquals(1200.5, bills.single().amount, 0.0)
		assertEquals("/api/budget/bills?includePaid=true", server.takeRequest().path)
		assertEquals("/api/budget/bills/rent:2027-01/paid", server.takeRequest().path)
		assertTrue(paid.paid)
	}

	@Test
	fun `the link picker offers unpaid bills`() = runBlocking {
		server.enqueue(
			MockResponse().setBody(
				"""{"bills":[{"id":"a:2027-01","title":"A","amount":1,"dueDate":"2027-01-02"},""" +
					"""{"id":"b:2027-01","title":"B","amount":1,"dueDate":"2027-01-03","paid":true}]}""",
			),
		)

		val candidates = (links.linkCandidates(LinkItemKind.BILL) as ApiResult.Ok).value

		assertEquals(listOf("a:2027-01"), candidates.map { it.id })
	}

	@Test
	fun `the event picker asks in windows the server allows`() = runBlocking {
		server.enqueue(MockResponse().setBody("""{"events":[{"id":"e1~2027-01-05","title":"A","start":"2027-01-05T10:00:00Z"}]}"""))
		server.enqueue(MockResponse().setBody("""{"events":[{"id":"e2","title":"B","start":"2027-03-01T10:00:00Z"}]}"""))

		val candidates = (links.linkCandidates(LinkItemKind.EVENT) as ApiResult.Ok).value

		assertEquals(listOf("e1", "e2"), candidates.map { it.id })
		repeat(2) {
			val url = server.takeRequest().requestUrl!!
			val span = java.time.temporal.ChronoUnit.DAYS.between(
				java.time.LocalDate.parse(url.queryParameter("from")),
				java.time.LocalDate.parse(url.queryParameter("to")),
			)
			assertTrue("range $span days must fit the server's 62", span <= 62)
		}
	}
}
