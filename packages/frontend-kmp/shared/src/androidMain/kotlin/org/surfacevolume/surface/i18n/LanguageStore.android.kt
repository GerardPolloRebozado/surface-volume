package org.surfacevolume.surface.i18n

import android.content.Context
import java.util.Locale
import org.surfacevolume.surface.AndroidContextHolder

private const val PREFERENCES = "surface_volume_preferences"
private const val KEY = "language"

private fun preferences() =
    AndroidContextHolder.application?.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)

actual fun readStoredLanguage(): String? = preferences()?.getString(KEY, null)

actual fun storeLanguage(code: String) {
    preferences()?.edit()?.putString(KEY, code)?.apply()
}

actual fun systemLanguageCode(): String? = Locale.getDefault().language
