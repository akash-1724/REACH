package org.reach.mobile.network

import kotlinx.coroutines.CancellationException
import okhttp3.Cookie
import okhttp3.HttpUrl
import org.json.JSONException
import org.json.JSONObject
import retrofit2.Response
import java.io.IOException
import java.net.SocketTimeoutException

internal sealed interface AccountResult<out T> {
    data class Confirmed<T>(val value: T) : AccountResult<T>
    data class Rejected(val status: Int, val code: String?) : AccountResult<Nothing>
    data object TimedOut : AccountResult<Nothing>
    data object Unavailable : AccountResult<Nothing>
    data object InvalidResponse : AccountResult<Nothing>
}

internal interface AccountGateway {
    suspend fun login(credentials: LoginRequest): AccountResult<Cookie>
    suspend fun identity(cookie: Cookie): AccountResult<IdentityResponse>
    suspend fun profile(cookie: Cookie): AccountResult<ProfileResponse>
    suspend fun editProfile(cookie: Cookie, edit: ProfileEdit): AccountResult<ProfileResponse>
    suspend fun changePassword(cookie: Cookie, passwords: PasswordRequest): AccountResult<Unit>
    suspend fun logout(cookie: Cookie): AccountResult<Unit>
}

internal class AccountService(
    private val endpoint: HttpUrl,
    origin: String,
) : AccountGateway {
    private val transport = ReachTransport(endpoint, origin)

    override suspend fun login(credentials: LoginRequest): AccountResult<Cookie> {
        val jar = SessionCookieJar(endpoint)
        return request({ transport.api(jar).login(credentials) }) {
            if (it.code() == 204) jar.snapshot() else null
        }
    }

    override suspend fun identity(cookie: Cookie): AccountResult<IdentityResponse> =
        request({ api(cookie).identity() }) { it.body()?.takeIf { _ -> it.code() == 200 } }

    override suspend fun profile(cookie: Cookie): AccountResult<ProfileResponse> =
        request({ api(cookie).profile() }) { it.body()?.takeIf { _ -> it.code() == 200 } }

    override suspend fun editProfile(cookie: Cookie, edit: ProfileEdit): AccountResult<ProfileResponse> =
        request({ api(cookie).editProfile(edit) }) { it.body()?.takeIf { _ -> it.code() == 200 } }

    override suspend fun changePassword(cookie: Cookie, passwords: PasswordRequest): AccountResult<Unit> =
        request({ api(cookie).changePassword(passwords) }) { if (it.code() == 204) Unit else null }

    override suspend fun logout(cookie: Cookie): AccountResult<Unit> =
        request({ api(cookie).logout() }) { if (it.code() == 204) Unit else null }

    private fun api(cookie: Cookie): ReachApi = transport.api(SessionCookieJar(endpoint, cookie))

    private suspend fun <R, T> request(
        call: suspend () -> Response<R>,
        accepted: (Response<R>) -> T?,
    ): AccountResult<T> = try {
        val response = call()
        when {
            response.isSuccessful ->
                accepted(response)?.let { AccountResult.Confirmed(it) } ?: AccountResult.InvalidResponse
            response.code() >= 500 -> {
                response.errorBody()?.close()
                AccountResult.Unavailable
            }
            else -> AccountResult.Rejected(response.code(), errorCode(response))
        }
    } catch (error: CancellationException) {
        throw error
    } catch (_: SocketTimeoutException) {
        AccountResult.TimedOut
    } catch (_: IOException) {
        AccountResult.Unavailable
    } catch (_: RuntimeException) {
        AccountResult.InvalidResponse
    }

    private fun errorCode(response: Response<*>): String? = try {
        response.errorBody()?.use { body ->
            JSONObject(body.string()).optJSONObject("error")?.optString("code")
        }
    } catch (_: JSONException) {
        null
    }
}
