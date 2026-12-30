package org.reach.mobile.network

import kotlinx.coroutines.runBlocking
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Test
import java.net.SocketTimeoutException
import java.util.concurrent.TimeUnit

class ReachTransportTest {
    private val origin = "http://127.0.0.1:5173"

    @Test
    fun profileAndPasswordUseExistingWireContract() = runBlocking {
        MockWebServer().use { server ->
            server.start()
            val api = ReachTransport(server.url("/"), origin).api()
            server.enqueue(MockResponse.Builder().code(200).body("{}").build())
            assertEquals(200, api.profile().code())
            val read = checkNotNull(server.takeRequest(1, TimeUnit.SECONDS))
            assertEquals("GET /api/v1/account/profile HTTP/1.1", read.requestLine)
            assertNull(read.headers["Origin"])

            server.enqueue(MockResponse.Builder().code(200).body("{}").build())
            assertEquals(200, api.editProfile(ProfileEdit(null, 7)).code())
            val edit = checkNotNull(server.takeRequest(1, TimeUnit.SECONDS))
            assertEquals("PATCH /api/v1/account/profile HTTP/1.1", edit.requestLine)
            assertEquals(listOf(origin), edit.headers.values("Origin"))
            assertEquals("""{"display_name":null,"version":7}""", edit.body!!.utf8())

            server.enqueue(MockResponse.Builder().code(204).build())
            assertEquals(204, api.changePassword(PasswordRequest("old fixture", "new fixture")).code())
            val change = checkNotNull(server.takeRequest(1, TimeUnit.SECONDS))
            assertEquals("POST /api/v1/auth/password HTTP/1.1", change.requestLine)
            assertEquals(listOf(origin), change.headers.values("Origin"))
            assertEquals("""{"current_password":"old fixture","new_password":"new fixture"}""", change.body!!.utf8())
        }
    }

    @Test
    fun mutationsDoNotFollowRedirectsOrRetryImmediateServiceErrors() = runBlocking {
        MockWebServer().use { server ->
            server.start()
            val api = ReachTransport(server.url("/"), origin).api()
            server.enqueue(
                MockResponse.Builder().code(307).addHeader("Location", server.url("/unexpected").toString()).build(),
            )
            server.enqueue(MockResponse.Builder().code(503).addHeader("Retry-After", "0").build())
            server.enqueue(MockResponse.Builder().code(204).build())

            assertEquals(307, api.login(LoginRequest("fixture", "fixture password")).code())
            assertEquals(503, api.logout().code())
            assertEquals(2, server.requestCount)
        }
    }

    @Test
    fun stalledMutationUsesTheReadDeadlineAndIsNotReplayed() {
        MockWebServer().use { server ->
            server.start()
            val api = ReachTransport(server.url("/"), origin).api()
            server.enqueue(MockResponse.Builder().code(204).headersDelay(12, TimeUnit.SECONDS).build())
            assertThrows(SocketTimeoutException::class.java) { runBlocking { api.logout() } }
            assertEquals(1, server.requestCount)
        }
    }
}
