package org.reach.mobile.network

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import okhttp3.Cookie
import okhttp3.HttpUrl.Companion.toHttpUrl
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.security.KeyStore
import java.util.UUID

@RunWith(AndroidJUnit4::class)
class EncryptedSessionStoreTest {
    private val context = InstrumentationRegistry.getInstrumentation().targetContext
    private val endpoint = "http://127.0.0.1:8000/".toHttpUrl()
    private val cookie = checkNotNull(
        Cookie.parse(endpoint, "reach_session_dev=storage-test-fixture; Max-Age=600; Path=/; HttpOnly"),
    )

    @Test
    fun pendingLogoutSurvivesReopenWithoutPlaintextCookie() = useStore { name, store, file ->
        assertNull(store.load())
        store.save(ResumableSession(cookie, logoutPending = false))
        store.save(ResumableSession(cookie, logoutPending = true))

        assertFalse(file.readText().contains(cookie.value))
        val reopened = EncryptedSessionStore(context, endpoint, name)
        val restored = checkNotNull(reopened.load())
        assertEquals(cookie.value, restored.cookie.value)
        assertTrue(restored.logoutPending)
        reopened.invalidate()
        assertNull(store.load())
    }

    @Test
    fun rejectsDifferentEndpointAndCorruptData() = useStore { name, store, file ->
        store.save(ResumableSession(cookie, logoutPending = false))
        val differentPort = EncryptedSessionStore(context, endpoint.newBuilder().port(8001).build(), name)
        assertThrows(Exception::class.java) { differentPort.load() }
        file.writeText("{}")
        assertThrows(Exception::class.java) { store.load() }
        assertThrows(Exception::class.java) { store.save(ResumableSession(cookie, logoutPending = true)) }
    }

    @Test
    fun rejectsSessionIfKeystoreKeyIsMissing() = useStore { name, store, _ ->
        store.save(ResumableSession(cookie, logoutPending = false))
        KeyStore.getInstance("AndroidKeyStore").apply {
            load(null)
            deleteEntry("$name-master")
        }
        assertThrows(Exception::class.java) { store.load() }
    }

    private fun useStore(check: (String, EncryptedSessionStore, File) -> Unit) {
        val name = "reach-store-test-${UUID.randomUUID()}"
        val store = EncryptedSessionStore(context, endpoint, name)
        try {
            check(name, store, File(context.noBackupFilesDir, "$name.json"))
        } finally {
            store.invalidate()
        }
    }
}
