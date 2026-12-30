package org.reach.mobile

import android.content.Context
import okhttp3.HttpUrl.Companion.toHttpUrl
import org.reach.mobile.network.AccountService
import org.reach.mobile.network.EncryptedSessionStore
import org.reach.mobile.network.SessionCoordinator

internal fun createSession(context: Context): SessionCoordinator {
    val endpoint = BuildConfig.API_URL.toHttpUrl()
    return SessionCoordinator(
        AccountService(endpoint, BuildConfig.BROWSER_ORIGIN),
        EncryptedSessionStore(context.applicationContext, endpoint),
    )
}
