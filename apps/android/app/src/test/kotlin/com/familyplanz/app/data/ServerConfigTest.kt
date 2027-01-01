package com.familyplanz.app.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ServerConfigTest {
	@Test
	fun `a bare host becomes https with one trailing slash`() {
		assertEquals("https://planz.example.ts.net/", ServerConfig.normalize("planz.example.ts.net"))
		assertEquals("https://planz.example.ts.net/", ServerConfig.normalize("  https://planz.example.ts.net// "))
	}

	@Test
	fun `a typed http scheme and port are kept for LAN servers`() {
		assertEquals("http://192.168.1.20:3000/", ServerConfig.normalize("http://192.168.1.20:3000"))
	}

	@Test
	fun `junk is refused`() {
		assertNull(ServerConfig.normalize(""))
		assertNull(ServerConfig.normalize("not a url"))
		assertNull(ServerConfig.normalize("ftp://host"))
		assertNull(ServerConfig.normalize("https://"))
	}
}
