package org.reach.mobile.ui

import android.content.Context
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.emptyPreferences
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.map
import org.reach.mobile.R
import java.io.IOException

internal enum class Appearance(val label: String) {
    System("System"), Light("Light"), Dark("Dark")
}

private val Context.themeStore by preferencesDataStore("appearance")
private val appearanceKey = stringPreferencesKey("appearance")

internal fun appearancePreference(context: Context) = context.themeStore.data
    .catch { if (it is IOException) emit(emptyPreferences()) else throw it }
    .map { values -> Appearance.entries.firstOrNull { it.name == values[appearanceKey] } ?: Appearance.System }

internal suspend fun saveAppearance(context: Context, value: Appearance) {
    context.themeStore.edit { it[appearanceKey] = value.name }
}

private val lightPalette = lightColorScheme(
    primary = Color(0xFF0B1729), onPrimary = Color.White,
    primaryContainer = Color(0xFFEFF6FF), onPrimaryContainer = Color(0xFF1E40AF),
    background = Color(0xFFF8FAFC), onBackground = Color(0xFF0F172A),
    surface = Color.White, onSurface = Color(0xFF0F172A),
    surfaceVariant = Color(0xFFF1F5F9), onSurfaceVariant = Color(0xFF475569),
    outline = Color(0xFF64748B), outlineVariant = Color(0xFFCBD5E1),
    error = Color(0xFFB91C1C), onError = Color.White,
)

private val darkPalette = darkColorScheme(
    primary = Color(0xFFBAD4FF), onPrimary = Color(0xFF142843),
    primaryContainer = Color(0xFF203653), onPrimaryContainer = Color(0xFFD8E8FF),
    background = Color(0xFF111E28), onBackground = Color(0xFFF0F7FA),
    surface = Color(0xFF192C39), onSurface = Color(0xFFF0F7FA),
    surfaceVariant = Color(0xFF243846), onSurfaceVariant = Color(0xFFC2D3DE),
    outline = Color(0xFF9BB0C1), outlineVariant = Color(0xFF536B7E),
    error = Color(0xFFFFB4A8), onError = Color(0xFF680006),
)

private val inter = FontFamily(
    listOf(FontWeight.Normal, FontWeight.Medium, FontWeight.SemiBold, FontWeight.Bold).map { weight ->
        Font(R.font.inter, weight = weight, variationSettings = FontVariation.Settings(FontVariation.weight(weight.weight)))
    },
)
private val base = Typography()
private val type = base.copy(
    headlineLarge = base.headlineLarge.copy(fontFamily = inter, fontWeight = FontWeight.SemiBold),
    headlineSmall = base.headlineSmall.copy(fontFamily = inter, fontWeight = FontWeight.SemiBold),
    titleMedium = base.titleMedium.copy(fontFamily = inter),
    bodyMedium = base.bodyMedium.copy(fontFamily = inter),
    bodyLarge = base.bodyLarge.copy(fontFamily = inter),
    labelLarge = base.labelLarge.copy(fontFamily = inter),
)

@Composable
internal fun ReachTheme(
    appearance: Appearance,
    content: @Composable (dark: Boolean) -> Unit,
) {
    val dark = when (appearance) {
        Appearance.System -> isSystemInDarkTheme()
        Appearance.Light -> false
        Appearance.Dark -> true
    }
    MaterialTheme(colorScheme = if (dark) darkPalette else lightPalette, typography = type) {
        content(dark)
    }
}
