package com.familyplanz.app.data

import android.content.Context

/**
 * Which Family Planz server the app talks to. Defaults to the build's
 * `API_BASE_URL` (familyplanz.com); a self-hoster picks their own address under
 * sign-in -> Advanced -> Server. The Retrofit clients are built once per
 * process, so a change takes effect on the next app start (the screen says so).
 *
 * Read synchronously on purpose: the DI graph needs the URL while it is being
 * built. Before [init] (unit tests, previews) it answers the build default.
 */
object ServerConfig {
	private const val PREFS = "fp_server"
	private const val KEY = "base_url"

	@Volatile
	private var override: String? = null

	/** Call once from `Application.onCreate`, before any client is built. */
	fun init(context: Context) {
		override = context.applicationContext
			.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
			.getString(KEY, null)
			?.let(::normalize)
	}

	/** The base URL with exactly one trailing slash (Retrofit requires it). */
	val baseUrl: String
		get() = override ?: com.familyplanz.app.BuildConfig.API_BASE_URL

	/** Stores [input] when it is a usable address; null or blank resets to the build default. Returns false when [input] is unusable. */
	fun save(context: Context, input: String?): Boolean {
		val normalized = if (input.isNullOrBlank()) null else normalize(input) ?: return false
		val editor = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
		if (normalized == null) editor.remove(KEY) else editor.putString(KEY, normalized)
		editor.apply()
		override = normalized
		return true
	}

	/**
	 * `planz.example.ts.net` -> `https://planz.example.ts.net/`. Plain `http://` is kept
	 * only when typed (a LAN address); anything else that is not a host is null.
	 */
	fun normalize(input: String): String? {
		val trimmed = input.trim()
		val hasScheme = trimmed.contains("://")
		val scheme = if (hasScheme) trimmed.substringBefore("://") else "https"
		val host = (if (hasScheme) trimmed.substringAfter("://") else trimmed).trimEnd('/')
		return if (isPlainToken(trimmed) && isWebHost(scheme, host)) "$scheme://$host/" else null
	}

	private fun isPlainToken(s: String): Boolean = s.isNotEmpty() && s.none { it.isWhitespace() }

	private fun isWebHost(scheme: String, host: String): Boolean =
		(scheme == "https" || scheme == "http") && host.isNotEmpty() && !host.startsWith(":")
}
