package org.reach.mobile.network

import okhttp3.Cookie
import okhttp3.HttpUrl.Companion.toHttpUrl
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SessionCookieJarTest {
    private val endpoint = "http://127.0.0.1:8000/".toHttpUrl()

    @Test
    fun cookieNeverCrossesPortsAndIsClearedAfterDeletion() {
        val set = checkNotNull(Cookie.parse(endpoint, "reach_session_dev=fixture; Max-Age=600; Path=/; HttpOnly"))
        val delete = checkNotNull(Cookie.parse(endpoint, "reach_session_dev=; Max-Age=0; Path=/; HttpOnly"))
        val jar = SessionCookieJar(endpoint)

        jar.saveFromResponse(endpoint, listOf(set))
        assertEquals(listOf(set), jar.loadForRequest(endpoint))
        assertTrue(jar.loadForRequest(endpoint.newBuilder().port(8001).build()).isEmpty())
        assertTrue(jar.loadForRequest(endpoint.newBuilder().host("localhost").build()).isEmpty())

        jar.saveFromResponse(endpoint, listOf(delete))
        assertTrue(jar.loadForRequest(endpoint).isEmpty())
    }

    @Test
    fun expiresOrRejectsCookiesOutsideApprovedScope() {
        val narrow = checkNotNull(Cookie.parse(endpoint, "reach_session_dev=fixture; Path=/api; HttpOnly"))
        val unprotected = checkNotNull(Cookie.parse(endpoint, "reach_session_dev=fixture; Path=/"))
        val expired = checkNotNull(Cookie.parse(endpoint, "reach_session_dev=fixture; Max-Age=0; Path=/; HttpOnly"))
        val jar = SessionCookieJar(endpoint)
        jar.saveFromResponse(endpoint, listOf(narrow, unprotected, expired))
        assertTrue(jar.loadForRequest(endpoint).isEmpty())
    }
}
