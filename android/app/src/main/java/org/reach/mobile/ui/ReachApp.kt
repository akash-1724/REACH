package org.reach.mobile.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import org.reach.mobile.R
import org.reach.mobile.network.SessionCoordinator
import org.reach.mobile.network.SessionState
import org.reach.mobile.network.SignInMessage
import org.reach.mobile.network.validCredentials

@Composable
internal fun ReachApp(session: SessionCoordinator?, updateSystemBars: (Boolean) -> Unit) {
    val context = LocalContext.current.applicationContext
    val appearance by remember(context) { appearancePreference(context) }
        .collectAsStateWithLifecycle(Appearance.System)
    ReachTheme(appearance) { dark ->
        LaunchedEffect(dark) { updateSystemBars(dark) }
        Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
            if (session == null) {
                Recovery("Service not configured", "This build has no REACH service configured.")
            } else {
                SessionScreen(session, appearance)
            }
        }
    }
}

@Composable
private fun SessionScreen(session: SessionCoordinator, appearance: Appearance) {
    val state by session.state.collectAsStateWithLifecycle()
    var showLogin by rememberSaveable { mutableStateOf(false) }
    when (val current = state) {
        SessionState.Checking -> Recovery("Checking your session", "Connecting to REACH.", busy = true)
        SessionState.SigningIn -> {
            BackHandler(onBack = session::cancelSignIn)
            Recovery(
                "Signing in", "Verifying your account with REACH.", busy = true,
                action = "Cancel sign-in", onAction = session::cancelSignIn,
            )
        }
        is SessionState.SignedOut -> {
            if (showLogin || current.message != null) {
                Login(current.message, session::signIn) {
                    showLogin = false
                    session.clearSignInMessage()
                }
            } else {
                Welcome { showLogin = true }
            }
        }
        is SessionState.SignedIn -> AccountRoutes(session, current.identity, appearance)
        is SessionState.Unreachable -> Recovery(
            title = if (current.timeout) "Connection timed out" else "Cannot connect to REACH",
            detail = if (current.writeUnknown) {
                "The server may have received your change. Retry to check your session before making another change."
            } else {
                "Check the connection and try again to verify your session."
            },
            action = "Retry",
            onAction = session::retryConnection,
        )
        is SessionState.PendingLogout -> Recovery(
            "Signing out",
            if (current.busy) "Confirming sign-out with REACH."
            else "REACH has not confirmed sign-out yet. Your account is locked on this device.",
            busy = current.busy,
            action = if (current.busy) null else "Retry sign-out",
            onAction = session::retryLogout,
        )
        SessionState.Ended -> Recovery(
            "Session ended", "Sign in again to access your REACH account.",
            action = "Go to sign in",
            onAction = { showLogin = true; session.acknowledgeEnded() },
        )
        SessionState.StorageFailure -> Recovery(
            "Saved session unavailable",
            "REACH could not open or protect the saved session. Reset it to continue. This does not confirm server sign-out.",
            action = "Reset saved session",
            onAction = session::clearUnusableLocalState,
        )
        SessionState.SetupFailure -> Recovery(
            "Service configuration problem",
            "This installation could not verify the REACH service. Check the server and app configuration.",
            action = "Try again",
            onAction = session::retrySetup,
        )
    }
}

@Composable
internal fun ReachPage(content: @Composable ColumnScope.() -> Unit) {
    Box(
        modifier = Modifier.fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(rememberScrollState()),
        contentAlignment = Alignment.TopCenter,
    ) {
        Column(
            modifier = Modifier.widthIn(max = 480.dp).fillMaxWidth().padding(horizontal = 24.dp, vertical = 28.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
            content = content,
        )
    }
}

@Composable
internal fun Heading(text: String) {
    Text(
        text, style = MaterialTheme.typography.headlineLarge,
        modifier = Modifier.semantics { heading() },
    )
}

@Composable
internal fun Notice(text: String, error: Boolean = true) {
    Text(
        text,
        color = if (error) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
    )
}

@Composable
private fun Brand() {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Box(
            Modifier.size(40.dp).background(Color(0xFF1D4ED8), RoundedCornerShape(12.dp)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(painterResource(R.drawable.reach_wave), contentDescription = null, tint = Color.White)
        }
        Text(
            stringResource(R.string.app_name), style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.Bold, letterSpacing = 2.sp,
        )
    }
}

@Composable
private fun Welcome(onLogin: () -> Unit) = ReachPage {
    Brand()
    Heading("Welcome to REACH")
    Text(stringResource(R.string.app_full_name), style = MaterialTheme.typography.bodyLarge)
    Text("Use your existing REACH account to view and manage your details.")
    Button(onClick = onLogin, modifier = Modifier.fillMaxWidth()) { Text("Sign in") }
}

@Composable
private fun Login(message: SignInMessage?, onSubmit: (String, String) -> Unit, onBack: () -> Unit) {
    var username by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var attempted by remember { mutableStateOf(false) }
    val focus = LocalFocusManager.current
    ClearSecretsOnPause { password = "" }
    fun submit() {
        attempted = true
        if (!validCredentials(username, password)) return
        val input = password
        password = ""
        focus.clearFocus()
        onSubmit(username, input)
    }
    BackHandler(onBack = onBack)
    ReachPage {
        Brand()
        Heading("Sign in")
        message?.let {
            Notice(
                when (it) {
                    SignInMessage.Credentials -> "The username or password is incorrect."
                    SignInMessage.InvalidInput -> "Check your sign-in details and try again."
                    SignInMessage.Connection -> "Could not reach REACH. Check the connection and enter your password again."
                    SignInMessage.Timeout -> "The connection timed out. Enter your password to try again."
                    SignInMessage.PasswordChanged -> "Password changed. Sign in with your new password."
                    SignInMessage.SignedOut -> "You are signed out."
                },
                error = it != SignInMessage.SignedOut && it != SignInMessage.PasswordChanged,
            )
        }
        val badUsername = attempted && !validCredentials(username, "x")
        OutlinedTextField(
            value = username, onValueChange = { username = it }, modifier = Modifier.fillMaxWidth(),
            label = { Text("Username") }, singleLine = true, isError = badUsername,
            supportingText = if (badUsername) ({ Text("Enter your REACH username.") }) else null,
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Next),
        )
        PasswordField(
            label = "Password", value = password, onValueChange = { password = it },
            error = if (attempted && password.codePointCount(0, password.length) !in 1..128) {
                "Enter a password of up to 128 characters."
            } else null,
            onDone = ::submit,
        )
        Button(onClick = ::submit, modifier = Modifier.fillMaxWidth()) { Text("Sign in") }
        TextButton(onClick = onBack) { Text("Back to Welcome") }
    }
}

@Composable
internal fun PasswordField(
    label: String,
    value: String,
    onValueChange: (String) -> Unit,
    error: String? = null,
    onDone: (() -> Unit)? = null,
) {
    var unmasked by remember { mutableStateOf(false) }
    ClearSecretsOnPause { unmasked = false }
    OutlinedTextField(
        value = value, onValueChange = onValueChange, modifier = Modifier.fillMaxWidth(),
        label = { Text(label) }, singleLine = true, isError = error != null,
        supportingText = error?.let { text -> { Text(text) } },
        trailingIcon = {
            TextButton(onClick = { unmasked = !unmasked }) {
                Text(if (unmasked) "Hide" else "Show")
            }
        },
        visualTransformation = if (unmasked) VisualTransformation.None else PasswordVisualTransformation(),
        keyboardOptions = KeyboardOptions(
            keyboardType = KeyboardType.Password, autoCorrectEnabled = false,
            imeAction = if (onDone != null) ImeAction.Done else ImeAction.Next,
        ),
        keyboardActions = if (onDone != null) KeyboardActions(onDone = { onDone() }) else KeyboardActions.Default,
    )
}

@Composable
internal fun ClearSecretsOnPause(clear: () -> Unit) {
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val latest by androidx.compose.runtime.rememberUpdatedState(clear)
    DisposableEffect(lifecycle) {
        val observer = LifecycleEventObserver { _, event -> if (event == Lifecycle.Event.ON_PAUSE) latest() }
        lifecycle.addObserver(observer)
        onDispose { lifecycle.removeObserver(observer) }
    }
}

@Composable
private fun Recovery(
    title: String,
    detail: String,
    busy: Boolean = false,
    action: String? = null,
    onAction: () -> Unit = {},
) = ReachPage {
    Brand()
    Heading(title)
    Notice(detail, error = false)
    if (busy) CircularProgressIndicator(Modifier.size(24.dp))
    if (action != null) Button(onClick = onAction, modifier = Modifier.fillMaxWidth()) { Text(action) }
}
