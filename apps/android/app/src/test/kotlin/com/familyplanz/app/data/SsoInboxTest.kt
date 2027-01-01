package com.familyplanz.app.data

import org.junit.Test
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull

class SsoInboxTest {
	@Test
	fun readsTheTokenFromTheRedirect() {
		assertEquals("fp_abc123", SsoInbox.tokenFrom("com.familyplanz.app://oidc?token=fp_abc123"))
	}

	@Test
	fun ignoresOtherLinksAndNonTokens() {
		assertNull(SsoInbox.tokenFrom(null))
		assertNull(SsoInbox.tokenFrom("https://evil.example/oidc?token=fp_x"))
		assertNull(SsoInbox.tokenFrom("com.familyplanz.app://oidc?token=notfp"))
		assertNull(SsoInbox.tokenFrom("com.familyplanz.app://other?token=fp_x"))
	}

	@Test
	fun buildsTheStartUrl() {
		assertEquals("https://p.example/login/oidc?client=android", SsoInbox.startUrl("https://p.example/"))
	}
}
