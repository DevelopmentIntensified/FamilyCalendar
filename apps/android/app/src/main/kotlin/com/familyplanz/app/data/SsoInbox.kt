package com.familyplanz.app.data

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/**
 * Hand-off for self-hosted SSO sign-in. The server's OIDC flow
 * (`GET /login/oidc?client=android`) ends by redirecting the browser to
 * `com.familyplanz.app://oidc?token=fp_...`; MainActivity offers that link here
 * and the host screen signs in with the token, exactly like a pasted API token.
 */
object SsoInbox {
	private const val SCHEME = "com.familyplanz.app"
	private const val HOST = "oidc"

	private val pending = MutableStateFlow<String?>(null)
	val token: StateFlow<String?> = pending

	/** The `/login/oidc` URL to open in the browser for [baseUrl] (ServerConfig.baseUrl). */
	fun startUrl(baseUrl: String): String = baseUrl.trimEnd('/') + "/login/oidc?client=android"

	/** The `fp_` token carried by an SSO redirect [link], or null for any other link. */
	fun tokenFrom(link: String?): String? {
		if (link == null) return null
		val uri = runCatching { java.net.URI(link) }.getOrNull() ?: return null
		if (uri.scheme != SCHEME || uri.host != HOST) return null
		val token = uri.rawQuery.orEmpty().split('&')
			.map { it.split('=', limit = 2) }
			.firstOrNull { it[0] == "token" && it.size == 2 }
			?.get(1)
			?.let { java.net.URLDecoder.decode(it, "UTF-8") }
		return token?.takeIf { it.startsWith("fp_") }
	}

	/** Called with an activity's launch link; remembers the token when it is an SSO redirect. */
	fun offer(link: String?) {
		tokenFrom(link)?.let { pending.value = it }
	}

	fun consume() {
		pending.value = null
	}
}
