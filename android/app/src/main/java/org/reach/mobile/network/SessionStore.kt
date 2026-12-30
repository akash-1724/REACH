package org.reach.mobile.network

import okhttp3.Cookie

internal data class ResumableSession(val cookie: Cookie, val logoutPending: Boolean) {
    override fun toString() = "ResumableSession(redacted)"
}

/** Called by the session coordinator off the main thread. */
internal interface SessionStore {
    fun load(): ResumableSession?
    fun save(session: ResumableSession)
    fun invalidate()
}
