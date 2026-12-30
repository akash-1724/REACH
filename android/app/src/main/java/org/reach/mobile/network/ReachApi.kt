package org.reach.mobile.network

import com.google.gson.GsonBuilder
import com.google.gson.annotations.SerializedName
import okhttp3.CookieJar
import okhttp3.HttpUrl
import okhttp3.OkHttpClient
import okhttp3.ResponseBody
import retrofit2.Response
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.PATCH
import retrofit2.http.POST
import java.io.IOException
import java.util.concurrent.TimeUnit

internal data class LoginRequest(val username: String, val password: String) {
    override fun toString() = "LoginRequest(redacted)"
}

internal data class PasswordRequest(
    @SerializedName("current_password") val currentPassword: String,
    @SerializedName("new_password") val newPassword: String,
) {
    override fun toString() = "PasswordRequest(redacted)"
}

internal data class ProfileEdit(
    @SerializedName("display_name") val displayName: String?,
    val version: Int,
)

internal data class IdentityResponse(
    val id: String?,
    val username: String?,
    val role: String?,
    val permissions: List<String>?,
)

internal data class ProfileResponse(
    val id: String?,
    val username: String?,
    @SerializedName("display_name") val displayName: String?,
    val role: String?,
    val active: Boolean?,
    @SerializedName("created_at") val createdAt: String?,
    @SerializedName("updated_at") val updatedAt: String?,
    val version: Int?,
)

internal interface ReachApi {
    @GET("api/v1/health/ready")
    suspend fun readiness(): Response<ResponseBody>

    @POST("api/v1/auth/login")
    suspend fun login(@Body credentials: LoginRequest): Response<Unit>

    @GET("api/v1/auth/me")
    suspend fun identity(): Response<IdentityResponse>

    @GET("api/v1/account/profile")
    suspend fun profile(): Response<ProfileResponse>

    @PATCH("api/v1/account/profile")
    suspend fun editProfile(@Body edit: ProfileEdit): Response<ProfileResponse>

    @POST("api/v1/auth/password")
    suspend fun changePassword(@Body passwords: PasswordRequest): Response<Unit>

    @POST("api/v1/auth/logout")
    suspend fun logout(): Response<Unit>
}

internal class ReachTransport(
    private val endpoint: HttpUrl,
    private val mutationOrigin: String,
) {
    private val client = OkHttpClient.Builder()
        .followRedirects(false)
        .followSslRedirects(false)
        .retryOnConnectionFailure(false)
        .connectTimeout(5, TimeUnit.SECONDS)
        .readTimeout(10, TimeUnit.SECONDS)
        .callTimeout(15, TimeUnit.SECONDS)
        .addInterceptor { chain ->
            val request = chain.request()
            val url = request.url
            if (url.scheme != endpoint.scheme || url.host != endpoint.host || url.port != endpoint.port) {
                throw IOException("The request does not match the configured REACH endpoint.")
            }
            val builder = request.newBuilder().removeHeader("Origin")
            if (request.method != "GET") builder.header("Origin", mutationOrigin)
            chain.proceed(builder.build())
        }
        .addNetworkInterceptor { chain ->
            val request = chain.request()
            val response = chain.proceed(request)
            // OkHttp can retry a 503 with Retry-After: 0 even with connection retries disabled.
            if (request.method != "GET" && response.code == 503) {
                response.newBuilder().removeHeader("Retry-After").build()
            } else {
                response
            }
        }
        .build()

    private val retrofit = Retrofit.Builder()
        .baseUrl(endpoint)
        .addConverterFactory(GsonConverterFactory.create(GsonBuilder().serializeNulls().create()))
        .client(client)
        .build()

    fun api(cookieJar: CookieJar = CookieJar.NO_COOKIES): ReachApi = retrofit.newBuilder()
        .client(client.newBuilder().cookieJar(cookieJar).build())
        .build()
        .create(ReachApi::class.java)
}
