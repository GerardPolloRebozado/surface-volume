package org.surfacevolume.surface.i18n

import java.util.Locale
import java.util.prefs.Preferences

private const val KEY = "language"

private val preferences: Preferences by lazy {
    Preferences.userRoot().node("org/surfacevolume/surface")
}

actual fun readStoredLanguage(): String? = runCatching { preferences.get(KEY, null) }.getOrNull()

actual fun storeLanguage(code: String) {
    runCatching {
        preferences.put(KEY, code)
        preferences.flush()
    }
}

actual fun systemLanguageCode(): String? = Locale.getDefault().language
