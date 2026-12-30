package org.reach.mobile

import android.content.res.Configuration
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import org.reach.mobile.network.SessionCoordinator
import org.reach.mobile.ui.ReachApp

class MainActivity : ComponentActivity() {
    private val session by lazy {
        val context = applicationContext
        if (BuildConfig.API_URL.isEmpty()) null else ViewModelProvider(this, viewModelFactory {
            initializer { createSession(context) }
        })[SessionCoordinator::class.java]
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= 33) setRecentsScreenshotEnabled(false)
        val dark = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK ==
            Configuration.UI_MODE_NIGHT_YES
        appearance(dark)
        setContent { ReachApp(session, ::appearance) }
    }

    override fun onStart() {
        super.onStart()
        session?.foreground()
    }

    private fun appearance(dark: Boolean) {
        val style = if (dark) SystemBarStyle.dark(0) else SystemBarStyle.light(0, 0)
        enableEdgeToEdge(statusBarStyle = style, navigationBarStyle = style)
        if (Build.VERSION.SDK_INT >= 29) window.isNavigationBarContrastEnforced = false
    }
}
