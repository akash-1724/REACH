package org.reach.mobile.network

import androidx.annotation.MainThread
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.Cookie
import java.util.UUID

internal data class MobileIdentity(
    val id: UUID,
    val username: String,
    val role: String,
    val permissions: Set<String>,
) {
    val eligible: Boolean get() = role == "affected_individual" || role == "authorised_caregiver"
}

internal sealed interface SessionState {
    data object Checking : SessionState
    data object SigningIn : SessionState
    data class SignedOut(val message: SignInMessage? = null) : SessionState
    data class SignedIn(val identity: MobileIdentity) : SessionState
    data class Unreachable(val timeout: Boolean = false, val writeUnknown: Boolean = false) : SessionState
    data class PendingLogout(val busy: Boolean) : SessionState
    data object Ended : SessionState
    data object StorageFailure : SessionState
    data object SetupFailure : SessionState
}

internal enum class SignInMessage { Credentials, InvalidInput, Connection, Timeout, PasswordChanged, SignedOut }

internal data class ProfileState(
    val confirmed: ProfileResponse? = null,
    val busy: Boolean = false,
    val conflict: Boolean = false,
    val error: String? = null,
)

@MainThread
internal class SessionCoordinator(
    private val api: AccountGateway,
    private val store: SessionStore,
    private val storageDispatcher: CoroutineDispatcher = Dispatchers.IO,
) : ViewModel() {
    private val mutableState = MutableStateFlow<SessionState>(SessionState.Checking)
    val state = mutableState.asStateFlow()
    private val mutableProfile = MutableStateFlow(ProfileState())
    val profile = mutableProfile.asStateFlow()
    private val mutablePasswordBusy = MutableStateFlow(false)
    val passwordBusy = mutablePasswordBusy.asStateFlow()
    private val mutablePasswordError = MutableStateFlow<String?>(null)
    val passwordError = mutablePasswordError.asStateFlow()
    private var record: ResumableSession? = null
    private var hydrated = false
    private var job: Job? = null
    private var recheckAfterOperation = false
    private var generation = 0L

    fun foreground() {
        if (job?.isActive == true) {
            if (mutableState.value is SessionState.SignedIn) {
                recheckAfterOperation = true
                mutableState.value = SessionState.Checking
            }
            return
        }
        if (!hydrated) {
            start {
                try {
                    record = withContext(storageDispatcher) { store.load() }
                    hydrated = true
                    restore()
                } catch (failure: Exception) {
                    storageFailed(failure)
                }
            }
        } else if (mutableState.value is SessionState.SignedIn || mutableState.value is SessionState.Checking) {
            start { restore() }
        }
    }

    fun retryConnection() {
        if (mutableState.value is SessionState.Unreachable) start { restore() }
    }

    fun acknowledgeEnded() {
        if (mutableState.value == SessionState.Ended) {
            mutableState.value = SessionState.SignedOut()
        }
    }

    fun clearSignInMessage() {
        if (mutableState.value is SessionState.SignedOut) mutableState.value = SessionState.SignedOut()
    }

    fun retrySetup() {
        if (mutableState.value == SessionState.SetupFailure) start { restore() }
    }

    fun loadProfile() {
        withAccount("account:read-self") { identity, cookie ->
            mutableProfile.value = ProfileState(busy = true)
            when (val result = api.profile(cookie)) {
                is AccountResult.Confirmed -> mutableProfile.value =
                    if (result.value.matches(identity)) ProfileState(confirmed = result.value)
                    else ProfileState(error = "The server returned an unusable profile.")
                else -> if (!handleAccountFailure(result, "account:read-self")) {
                    mutableProfile.value = ProfileState(error = "Could not load your profile.")
                }
            }
        }
    }

    fun saveProfile(displayName: String?) {
        val previous = mutableProfile.value.confirmed ?: return
        if (mutableProfile.value.conflict) return
        val version = previous.version ?: return
        withAccount("account:edit-self") { identity, cookie ->
            mutableProfile.value = ProfileState(previous, busy = true)
            when (val result = api.editProfile(cookie, ProfileEdit(displayName, version))) {
                is AccountResult.Confirmed -> mutableProfile.value =
                    if (result.value.matches(identity)) ProfileState(confirmed = result.value)
                    else ProfileState(previous, error = "The server returned an unusable profile.")
                is AccountResult.Rejected -> when (result.status) {
                    409 -> reloadConflict(identity, cookie)
                    422 -> mutableProfile.value = ProfileState(previous, error = "Check the display name and try again.")
                    else -> if (!handleAccountFailure(result, "account:edit-self")) {
                        mutableProfile.value = ProfileState(previous, error = "The server did not accept the edit.")
                    }
                }
                else -> handleAccountFailure(result, "account:edit-self", write = true)
            }
        }
    }

    fun dismissConflict() {
        mutableProfile.value = mutableProfile.value.copy(conflict = false)
    }

    fun changePassword(current: String, replacement: String) {
        withAccount("account:change-own-password") { _, cookie ->
            mutablePasswordBusy.value = true
            mutablePasswordError.value = null
            try {
                when (val result = api.changePassword(cookie, PasswordRequest(current, replacement))) {
                    is AccountResult.Confirmed -> if (discard()) {
                        mutableState.value = SessionState.SignedOut(SignInMessage.PasswordChanged)
                    }
                    is AccountResult.Rejected -> if (
                        result.status == 400 && result.code == "password_change_rejected"
                    ) {
                        mutablePasswordError.value = "Check your current password and choose a different new password."
                    } else if (!handleAccountFailure(result, "account:change-own-password")) {
                        mutablePasswordError.value = "The server did not accept the password change."
                    }
                    else -> handleAccountFailure(result, "account:change-own-password", write = true)
                }
            } finally {
                mutablePasswordBusy.value = false
            }
        }
    }

    fun clearPasswordError() {
        mutablePasswordError.value = null
    }

    fun signIn(username: String, password: String) {
        if (mutableState.value !is SessionState.SignedOut) return
        if (!validCredentials(username, password)) {
            mutableState.value = SessionState.SignedOut(SignInMessage.InvalidInput)
            return
        }
        start {
            val attempt = generation
            mutableState.value = SessionState.SigningIn
            val result = api.login(LoginRequest(username.trim(), password))
            if (attempt != generation) return@start
            when (result) {
                is AccountResult.Confirmed -> validateFresh(result.value, attempt)
                is AccountResult.Rejected -> mutableState.value = when (result.status) {
                    401 -> SessionState.SignedOut(SignInMessage.Credentials)
                    422 -> SessionState.SignedOut(SignInMessage.InvalidInput)
                    else -> SessionState.SetupFailure
                }
                AccountResult.TimedOut -> mutableState.value = SessionState.SignedOut(SignInMessage.Timeout)
                AccountResult.Unavailable -> mutableState.value = SessionState.SignedOut(SignInMessage.Connection)
                AccountResult.InvalidResponse -> mutableState.value = SessionState.SetupFailure
            }
        }
    }

    fun cancelSignIn() {
        if (mutableState.value != SessionState.SigningIn) return
        generation++
        job?.cancel()
        job = null
        mutableState.value = SessionState.SignedOut()
    }

    fun logout() {
        if (mutableState.value !is SessionState.SignedIn) return
        val pending = record?.copy(logoutPending = true) ?: return
        start {
            mutableState.value = SessionState.PendingLogout(busy = true)
            if (persist(pending)) revoke(pending)
        }
    }

    fun retryLogout() {
        val pending = record?.takeIf(ResumableSession::logoutPending) ?: return
        if (mutableState.value is SessionState.PendingLogout) start { revoke(pending) }
    }

    fun clearUnusableLocalState() {
        if (mutableState.value != SessionState.StorageFailure) return
        start {
            if (discard()) {
                hydrated = true
                mutableState.value = SessionState.SignedOut()
            }
        }
    }

    private suspend fun restore() {
        val candidate = record
        if (candidate == null) {
            mutableState.value = SessionState.SignedOut()
            return
        }
        if (candidate.logoutPending) {
            mutableState.value = SessionState.PendingLogout(busy = false)
            return
        }
        mutableState.value = SessionState.Checking
        if (candidate.cookie.expiresAt <= System.currentTimeMillis()) {
            endSession()
            return
        }
        when (val response = api.identity(candidate.cookie)) {
            is AccountResult.Confirmed -> mutableState.value =
                response.value.toIdentity()?.let { SessionState.SignedIn(it) } ?: SessionState.SetupFailure
            is AccountResult.Rejected -> if (response.status == 401) {
                endSession()
            } else {
                mutableState.value = SessionState.SetupFailure
            }
            AccountResult.Unavailable -> mutableState.value = SessionState.Unreachable()
            AccountResult.TimedOut -> mutableState.value = SessionState.Unreachable(timeout = true)
            AccountResult.InvalidResponse -> mutableState.value = SessionState.SetupFailure
        }
    }

    private suspend fun validateFresh(cookie: Cookie, attempt: Long) {
        val response = api.identity(cookie)
        if (attempt != generation) return
        // Once persistence begins, wait for its atomic outcome before allowing another action.
        mutableState.value = SessionState.Checking
        val identity = (response as? AccountResult.Confirmed)?.value?.toIdentity()
        if (identity == null) {
            api.logout(cookie)
            mutableState.value = when (response) {
                AccountResult.TimedOut -> SessionState.SignedOut(SignInMessage.Timeout)
                AccountResult.Unavailable -> SessionState.SignedOut(SignInMessage.Connection)
                else -> SessionState.SetupFailure
            }
            return
        }
        if (persist(ResumableSession(cookie, logoutPending = false))) {
            mutableState.value = SessionState.SignedIn(identity)
        } else {
            api.logout(cookie)
        }
    }

    private suspend fun revoke(pending: ResumableSession) {
        mutableState.value = SessionState.PendingLogout(busy = true)
        val result = api.logout(pending.cookie)
        val revoked = result is AccountResult.Confirmed || result is AccountResult.Rejected && result.status == 401
        if (revoked) {
            if (discard()) mutableState.value = SessionState.SignedOut(SignInMessage.SignedOut)
        } else {
            mutableState.value = SessionState.PendingLogout(busy = false)
        }
    }

    private suspend fun endSession() {
        if (discard()) mutableState.value = SessionState.Ended
    }

    private suspend fun persist(value: ResumableSession): Boolean = try {
        withContext(storageDispatcher) { store.save(value) }
        record = value
        true
    } catch (failure: Exception) {
        storageFailed(failure)
        false
    }

    private suspend fun discard(): Boolean = try {
        record = null
        mutableProfile.value = ProfileState()
        mutablePasswordError.value = null
        withContext(storageDispatcher) { store.invalidate() }
        true
    } catch (failure: Exception) {
        if (failure is CancellationException) throw failure
        mutableState.value = SessionState.StorageFailure
        false
    }

    private suspend fun storageFailed(failure: Exception) {
        if (failure is CancellationException) throw failure
        val prior = record
        mutableState.value = SessionState.StorageFailure
        discard()
        if (prior != null) api.logout(prior.cookie)
    }

    private fun start(action: suspend () -> Unit) {
        if (job?.isActive == true) return
        generation++
        job = viewModelScope.launch {
            action()
            if (recheckAfterOperation) {
                recheckAfterOperation = false
                if (mutableState.value == SessionState.Checking) restore()
            }
        }
    }

    private fun withAccount(grant: String, action: suspend (MobileIdentity, Cookie) -> Unit) {
        val signedIn = mutableState.value as? SessionState.SignedIn ?: return
        val identity = signedIn.identity
        if (!identity.eligible || grant !in identity.permissions) return
        val cookie = record?.takeUnless(ResumableSession::logoutPending)?.cookie ?: return
        start { action(identity, cookie) }
    }

    private suspend fun reloadConflict(identity: MobileIdentity, cookie: Cookie) {
        when (val result = api.profile(cookie)) {
            is AccountResult.Confirmed -> mutableProfile.value =
                if (result.value.matches(identity)) ProfileState(confirmed = result.value, conflict = true)
                else ProfileState(error = "Could not load the latest profile.")
            else -> if (!handleAccountFailure(result, "account:read-self")) {
                mutableProfile.value = ProfileState(error = "Could not load the latest profile.")
            }
        }
    }

    private suspend fun handleAccountFailure(
        failure: AccountResult<*>,
        grant: String,
        write: Boolean = false,
    ): Boolean {
        when (failure) {
            is AccountResult.Rejected -> when {
                failure.status == 401 -> endSession()
                failure.code == "invalid_origin" -> mutableState.value = SessionState.SetupFailure
                failure.status == 403 -> {
                    restore()
                    val refreshed = mutableState.value as? SessionState.SignedIn
                    if (refreshed != null) {
                        mutableState.value = SessionState.SignedIn(
                            refreshed.identity.copy(permissions = refreshed.identity.permissions - grant),
                        )
                    }
                }
                else -> return false
            }
            AccountResult.TimedOut -> mutableState.value = SessionState.Unreachable(timeout = true, writeUnknown = write)
            AccountResult.Unavailable -> mutableState.value = SessionState.Unreachable(writeUnknown = write)
            AccountResult.InvalidResponse -> if (write) {
                mutableState.value = SessionState.Unreachable(writeUnknown = true)
            } else {
                mutableState.value = SessionState.SetupFailure
            }
            is AccountResult.Confirmed -> return false
        }
        mutableProfile.value = ProfileState()
        return true
    }
}

private fun IdentityResponse.toIdentity(): MobileIdentity? {
    val id = id?.let { runCatching { UUID.fromString(it) }.getOrNull() } ?: return null
    val username = username?.takeIf(String::isNotBlank) ?: return null
    val role = role?.takeIf(String::isNotBlank) ?: return null
    val permissions = permissions?.toSet() ?: return null
    if ("account:read-self" !in permissions) return null
    return MobileIdentity(id, username, role, permissions)
}

internal fun validCredentials(username: String, password: String): Boolean =
    username.codePointCount(0, username.length) <= 128 &&
        USERNAME.matches(username.trim()) &&
        password.codePointCount(0, password.length) in 1..128

private val USERNAME = Regex("[a-zA-Z0-9._-]{3,64}")

private fun ProfileResponse.matches(identity: MobileIdentity): Boolean =
    id == identity.id.toString() && role == identity.role && username == identity.username &&
        active == true && version != null && version > 0
