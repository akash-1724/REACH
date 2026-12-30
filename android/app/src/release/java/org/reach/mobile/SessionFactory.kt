package org.reach.mobile

import android.content.Context
import org.reach.mobile.network.SessionCoordinator

@Suppress("UNUSED_PARAMETER")
internal fun createSession(context: Context): SessionCoordinator =
    error("The release build has no development session service.")
