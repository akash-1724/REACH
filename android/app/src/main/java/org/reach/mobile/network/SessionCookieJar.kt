package org.reach.mobile.network

import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.HttpUrl

/**
 * One request sequence gets its own jar. The session coordinator may commit its
 * snapshot only while that sequence still owns the active session generation.
 */
internal class SessionCookieJar(
    private val endpoint: HttpUrl,
    initial: Cookie? = null,
    private val now: () -> Long = System::currentTimeMillis,
) : CookieJar {
    private val secure = endpoint.isHttps
    private val name = if (secure) "__Host-reach_session" else "reach_session_dev"
    private var session = initial?.takeIf { accepted(it) && it.expiresAt > now() }

    @Synchronized
    override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) {
        if (!sameEndpoint(url)) return
        for (cookie in cookies) {
            if (accepted(cookie)) session = cookie.takeIf { it.expiresAt > now() }
        }
    }

    @Synchronized
    override fun loadForRequest(url: HttpUrl): List<Cookie> {
        if (!sameEndpoint(url)) return emptyList()
        return listOfNotNull(snapshot()?.takeIf { it.matches(url) })
    }

    @Synchronized
    fun snapshot(): Cookie? {
        if (session?.let { it.expiresAt <= now() } == true) session = null
        return session
    }

    private fun sameEndpoint(url: HttpUrl): Boolean =
        url.scheme == endpoint.scheme && url.host == endpoint.host && url.port == endpoint.port

    private fun accepted(cookie: Cookie): Boolean =
        cookie.name == name && cookie.domain == endpoint.host && cookie.hostOnly &&
            cookie.path == "/" && cookie.httpOnly && cookie.secure == secure
}
