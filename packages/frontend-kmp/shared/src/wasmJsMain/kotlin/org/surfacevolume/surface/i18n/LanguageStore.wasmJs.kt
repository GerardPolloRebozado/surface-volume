package org.surfacevolume.surface.i18n

import web.navigator.navigator
import web.storage.localStorage

private const val KEY = "area.lang"

actual fun readStoredLanguage(): String? = runCatching { localStorage.getItem(KEY) }.getOrNull()

actual fun storeLanguage(code: String) {
    runCatching { localStorage.setItem(KEY, code) }
}

actual fun systemLanguageCode(): String? = navigator.language
