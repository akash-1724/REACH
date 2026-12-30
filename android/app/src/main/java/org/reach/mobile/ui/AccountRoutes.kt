package org.reach.mobile.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import kotlinx.coroutines.launch
import org.reach.mobile.network.MobileIdentity
import org.reach.mobile.network.SessionCoordinator
import java.io.IOException
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

@Composable
internal fun AccountRoutes(session: SessionCoordinator, identity: MobileIdentity, appearance: Appearance) {
    key(identity.id, identity.role) {
        var logout by remember { mutableStateOf(false) }
        var hasDraft by remember { mutableStateOf(false) }
        if (logout) {
            AlertDialog(
                onDismissRequest = { logout = false },
                title = { Text("Sign out?") },
                text = {
                    Text(if (hasDraft) "Unsaved changes will be discarded." else "You can sign in again with your REACH account.")
                },
                confirmButton = {
                    TextButton(onClick = { logout = false; session.logout() }) { Text("Sign out") }
                },
                dismissButton = { TextButton(onClick = { logout = false }) { Text("Cancel") } },
            )
        }
        if (!identity.eligible) {
            ReachPage {
                Heading("This account uses the dashboard")
                Text("This Android app supports affected individuals and authorised caregivers.")
                Button(onClick = { logout = true }) { Text("Sign out") }
            }
        } else {
            val nav = rememberNavController()
            NavHost(navController = nav, startDestination = identity.role) {
                composable(identity.role) {
                    LaunchedEffect(Unit) { hasDraft = false }
                    ReachPage {
                        Heading("Your account")
                        Text(identity.username, style = MaterialTheme.typography.headlineSmall)
                        Text(roleLabel(identity.role), color = MaterialTheme.colorScheme.onSurfaceVariant)
                        HorizontalDivider()
                        if (identity.allows("account:read-self")) {
                            OutlinedButton(onClick = { nav.navigate("profile") }, modifier = Modifier.fillMaxWidth()) {
                                Text("Profile")
                            }
                        }
                        OutlinedButton(onClick = { nav.navigate("appearance") }, modifier = Modifier.fillMaxWidth()) {
                            Text("Settings")
                        }
                        TextButton(onClick = { logout = true }) { Text("Sign out") }
                    }
                }
                composable("profile") {
                    if (identity.allows("account:read-self")) {
                        ProfilePage(
                            session = session,
                            identity = identity,
                            back = { nav.popBackStack() },
                            changePassword = { nav.navigate("password") },
                            logout = { logout = true },
                            draftChanged = { hasDraft = it },
                        )
                    } else LaunchedEffect(Unit) { nav.popBackStack() }
                }
                composable("password") {
                    if (identity.allows("account:change-own-password")) {
                        PasswordPage(session, { nav.popBackStack() }, { logout = true }, { hasDraft = it })
                    } else LaunchedEffect(Unit) { nav.popBackStack() }
                }
                composable("appearance") {
                    LaunchedEffect(Unit) { hasDraft = false }
                    AppearancePage(appearance, back = { nav.popBackStack() }, logout = { logout = true })
                }
            }
        }
    }
}

@Composable
private fun ProfilePage(
    session: SessionCoordinator,
    identity: MobileIdentity,
    back: () -> Unit,
    changePassword: () -> Unit,
    logout: () -> Unit,
    draftChanged: (Boolean) -> Unit,
) {
    val profile by session.profile.collectAsStateWithLifecycle()
    val confirmed = profile.confirmed
    var draft by remember { mutableStateOf<String?>(null) }
    var leave by remember { mutableStateOf(false) }
    var invalid by remember { mutableStateOf(false) }
    val dirty = draft != null && draft != confirmed?.displayName.orEmpty()
    LaunchedEffect(Unit) { session.loadProfile() }
    LaunchedEffect(dirty) { draftChanged(dirty) }
    LaunchedEffect(confirmed, profile.conflict) {
        if (!profile.conflict && confirmed != null && draft?.trim().orEmpty() == confirmed.displayName.orEmpty()) {
            draft = null
        }
    }
    val onBack = { if (!profile.busy) { if (dirty) leave = true else back() } }
    BackHandler(onBack = onBack)
    if (leave) {
        AlertDialog(
            onDismissRequest = { leave = false },
            title = { Text("Discard changes?") },
            text = { Text("Your unsaved display name will be lost.") },
            confirmButton = { TextButton(onClick = back) { Text("Discard changes") } },
            dismissButton = { TextButton(onClick = { leave = false }) { Text("Keep editing") } },
        )
    }
    ReachPage {
        AccountActions(onBack, logout, enabled = !profile.busy)
        Heading("Profile")
        if (profile.busy) CircularProgressIndicator()
        profile.error?.let { Notice(it) }
        if (confirmed == null && !profile.busy) {
            Button(onClick = session::loadProfile) { Text("Reload profile") }
        }
        if (confirmed != null) {
            AccountDetail("Username", confirmed.username.orEmpty())
            AccountDetail("Role", roleLabel(identity.role))
            AccountDetail("Account status", "Active")
            AccountDetail("Created", localTime(confirmed.createdAt))
            AccountDetail("Last updated", localTime(confirmed.updatedAt))
            HorizontalDivider()
            if (identity.allows("account:edit-self")) {
                val text = draft ?: confirmed.displayName.orEmpty()
                val update = {
                    val normalized = text.trim()
                    invalid = text.any { it.isISOControl() } || normalized.codePointCount(0, normalized.length) > 100
                    if (!invalid) session.saveProfile(normalized.ifEmpty { null })
                }
                OutlinedTextField(
                    value = text, onValueChange = { draft = it; invalid = false },
                    label = { Text("Display name") }, isError = invalid,
                    enabled = !profile.busy && !profile.conflict, singleLine = true, modifier = Modifier.fillMaxWidth(),
                    supportingText = {
                        Text(if (invalid) "Use up to 100 characters with no control characters." else "Leave empty to clear.")
                    },
                )
                if (profile.conflict) {
                    Notice("The profile changed elsewhere. Current display name: ${confirmed.displayName ?: "None"}.", false)
                    Button(onClick = { session.dismissConflict(); update() }) { Text("Reapply my edit") }
                } else {
                    Button(onClick = update, enabled = dirty && !profile.busy) { Text("Save changes") }
                }
                if (draft != null || profile.conflict) {
                    TextButton(
                        onClick = { draft = null; invalid = false; session.dismissConflict() },
                        enabled = !profile.busy,
                    ) { Text("Cancel edit") }
                }
            } else {
                AccountDetail("Display name", confirmed.displayName ?: "None")
            }
            if (identity.allows("account:change-own-password") && !dirty && !profile.busy) {
                OutlinedButton(onClick = changePassword) { Text("Change password") }
            }
        }
    }
}

@Composable
private fun PasswordPage(
    session: SessionCoordinator,
    back: () -> Unit,
    logout: () -> Unit,
    draftChanged: (Boolean) -> Unit,
) {
    var current by remember { mutableStateOf("") }
    var replacement by remember { mutableStateOf("") }
    var confirmation by remember { mutableStateOf("") }
    var localError by remember { mutableStateOf<String?>(null) }
    val busy by session.passwordBusy.collectAsStateWithLifecycle()
    val serverError by session.passwordError.collectAsStateWithLifecycle()
    val dirty = current.isNotEmpty() || replacement.isNotEmpty() || confirmation.isNotEmpty()
    fun clear() {
        current = ""
        replacement = ""
        confirmation = ""
    }
    fun submit() {
        if (busy) return
        localError = when {
            current.codePointCount(0, current.length) !in 1..128 -> "Enter your current password."
            replacement.codePointCount(0, replacement.length) !in 12..128 -> "Use 12 to 128 characters for the new password."
            current == replacement -> "Choose a password different from your current one."
            confirmation != replacement -> "The new passwords do not match."
            else -> null
        }
        if (localError != null) return
        session.changePassword(current, replacement)
        clear()
    }
    ClearSecretsOnPause(::clear)
    LaunchedEffect(Unit) { session.clearPasswordError() }
    LaunchedEffect(dirty) { draftChanged(dirty) }
    BackHandler(busy) {}
    ReachPage {
        AccountActions(back, logout, enabled = !busy)
        Heading("Change password")
        Text("After changing your password, sign in again on each of your devices.")
        (localError ?: serverError)?.let { Notice(it) }
        if (busy) {
            CircularProgressIndicator()
        } else {
            PasswordField("Current password", current, { current = it })
            PasswordField("New password", replacement, { replacement = it })
            PasswordField("Confirm new password", confirmation, { confirmation = it }, onDone = ::submit)
            Button(onClick = ::submit) { Text("Change password") }
        }
    }
}

@Composable
private fun AppearancePage(appearance: Appearance, back: () -> Unit, logout: () -> Unit) {
    val context = LocalContext.current.applicationContext
    val scope = rememberCoroutineScope()
    var error by remember { mutableStateOf(false) }
    ReachPage {
        AccountActions(back, logout)
        Heading("Settings")
        Text("Appearance", style = MaterialTheme.typography.titleMedium)
        if (error) Notice("Could not save your appearance preference.")
        Column(Modifier.selectableGroup()) {
            for (option in Appearance.entries) {
                Row(
                    Modifier.fillMaxWidth().heightIn(min = 48.dp).selectable(
                        selected = appearance == option,
                        role = Role.RadioButton,
                        onClick = {
                            scope.launch {
                                error = try {
                                    saveAppearance(context, option)
                                    false
                                } catch (_: IOException) {
                                    true
                                }
                            }
                        },
                    ),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    RadioButton(selected = appearance == option, onClick = null)
                    Text(option.label)
                }
            }
        }
    }
}

@Composable
private fun AccountActions(back: () -> Unit, logout: () -> Unit, enabled: Boolean = true) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        TextButton(onClick = back, enabled = enabled) { Text("Back") }
        TextButton(onClick = logout, enabled = enabled) { Text("Sign out") }
    }
}

@Composable
private fun AccountDetail(label: String, value: String) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(label, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, style = MaterialTheme.typography.bodyLarge)
    }
}

private fun MobileIdentity.allows(permission: String) = permission in permissions

private fun roleLabel(role: String): String = when (role) {
    "affected_individual" -> "Affected individual"
    "authorised_caregiver" -> "Authorised caregiver"
    else -> "Unsupported role"
}

private fun localTime(value: String?): String = value?.let {
    runCatching {
        DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM).withZone(ZoneId.systemDefault()).format(Instant.parse(it))
    }.getOrNull()
} ?: "Unavailable"
