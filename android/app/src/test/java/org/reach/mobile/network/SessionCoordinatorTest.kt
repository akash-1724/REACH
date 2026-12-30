package org.reach.mobile.network

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import okhttp3.Cookie
import okhttp3.HttpUrl.Companion.toHttpUrl
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class SessionCoordinatorTest {
    private val cookie = checkNotNull(
        Cookie.parse("http://127.0.0.1:8000/".toHttpUrl(), "reach_session_dev=fixture; Max-Age=600; Path=/; HttpOnly"),
    )

    @Test
    fun restoreNeedsServerAndForegroundRejectionEndsSession() = runTest {
        val dispatcher = StandardTestDispatcher(testScheduler)
        Dispatchers.setMain(dispatcher)
        try {
            val gateway = FixtureGateway()
            val store = MemoryStore(ResumableSession(cookie, false))
            val session = SessionCoordinator(gateway, store, dispatcher)
            session.foreground()
            assertEquals(SessionState.Checking, session.state.value)
            advanceUntilIdle()
            assertTrue(session.state.value is SessionState.SignedIn)

            gateway.me = AccountResult.Rejected(401, "authentication_required")
            session.foreground()
            advanceUntilIdle()
            assertEquals(SessionState.Ended, session.state.value)
            assertNull(store.value)
        } finally {
            Dispatchers.resetMain()
        }
    }

    @Test
    fun interruptedLogoutIsPersistedBeforeRequestAndNeverRestores() = runTest {
        val dispatcher = StandardTestDispatcher(testScheduler)
        Dispatchers.setMain(dispatcher)
        try {
            val gateway = FixtureGateway()
            val store = MemoryStore(ResumableSession(cookie, false))
            val original = SessionCoordinator(gateway, store, dispatcher)
            original.foreground()
            advanceUntilIdle()
            gateway.onLogout = {
                assertTrue(store.value?.logoutPending == true)
                AccountResult.TimedOut
            }
            original.logout()
            advanceUntilIdle()
            assertEquals(SessionState.PendingLogout(false), original.state.value)

            val restarted = SessionCoordinator(gateway, store, dispatcher)
            restarted.foreground()
            advanceUntilIdle()
            assertEquals(SessionState.PendingLogout(false), restarted.state.value)
            assertEquals(1, gateway.identityCalls)
            gateway.onLogout = { AccountResult.Rejected(401, "authentication_required") }
            restarted.retryLogout()
            advanceUntilIdle()
            assertEquals(SessionState.SignedOut(SignInMessage.SignedOut), restarted.state.value)
            assertNull(store.value)
        } finally {
            Dispatchers.resetMain()
        }
    }

    @Test
    fun cancelledSignInCannotSubmitOrPersistLateIdentity() = runTest {
        val dispatcher = StandardTestDispatcher(testScheduler)
        Dispatchers.setMain(dispatcher)
        try {
            val login = CompletableDeferred<AccountResult<Cookie>>()
            val gateway = FixtureGateway().apply { onLogin = { login.await() } }
            val store = MemoryStore()
            val session = SessionCoordinator(gateway, store, dispatcher)
            session.foreground()
            advanceUntilIdle()
            session.signIn("fixture", "fixture-password")
            runCurrent()
            assertEquals(SessionState.SigningIn, session.state.value)
            session.cancelSignIn()
            login.complete(AccountResult.Confirmed(cookie))
            advanceUntilIdle()
            assertEquals(SessionState.SignedOut(), session.state.value)
            assertEquals(0, gateway.identityCalls)
            assertNull(store.value)
        } finally {
            Dispatchers.resetMain()
        }
    }

    private class MemoryStore(var value: ResumableSession? = null) : SessionStore {
        override fun load() = value
        override fun save(session: ResumableSession) {
            value = session
        }
        override fun invalidate() {
            value = null
        }
    }

    private class FixtureGateway : AccountGateway {
        var me: AccountResult<IdentityResponse> = AccountResult.Confirmed(
            IdentityResponse(
                "975e756c-4a38-4edd-94dc-87961308a0e7", "fixture", "affected_individual",
                listOf("account:read-self"),
            ),
        )
        var onLogin: suspend () -> AccountResult<Cookie> = { error("Unexpected login") }
        var onLogout: suspend () -> AccountResult<Unit> = { error("Unexpected logout") }
        var identityCalls = 0

        override suspend fun login(credentials: LoginRequest) = onLogin()
        override suspend fun identity(cookie: Cookie): AccountResult<IdentityResponse> {
            identityCalls++
            return me
        }
        override suspend fun profile(cookie: Cookie): AccountResult<ProfileResponse> = error("Unexpected profile")
        override suspend fun editProfile(cookie: Cookie, edit: ProfileEdit): AccountResult<ProfileResponse> =
            error("Unexpected profile edit")
        override suspend fun changePassword(cookie: Cookie, passwords: PasswordRequest): AccountResult<Unit> =
            error("Unexpected password change")
        override suspend fun logout(cookie: Cookie) = onLogout()
    }
}
