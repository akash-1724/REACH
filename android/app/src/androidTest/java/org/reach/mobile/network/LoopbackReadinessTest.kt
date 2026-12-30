package org.reach.mobile.network

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.runBlocking
import okhttp3.HttpUrl.Companion.toHttpUrl
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.reach.mobile.BuildConfig

@RunWith(AndroidJUnit4::class)
class LoopbackReadinessTest {
    @Test
    fun reachesMigratedFastApiThroughAdbReverse() = runBlocking {
        assumeTrue(InstrumentationRegistry.getArguments().getString("reachLive") == "true")
        val api = ReachTransport(BuildConfig.API_URL.toHttpUrl(), BuildConfig.BROWSER_ORIGIN).api()
        val response = api.readiness()
        response.errorBody()?.close()
        assertEquals(200, response.code())
        checkNotNull(response.body()).use { body ->
            assertEquals("ready", JSONObject(body.string()).getString("status"))
        }
    }
}
