package org.surfacevolume.surface.i18n

import platform.Foundation.NSLocale
import platform.Foundation.NSUserDefaults
import platform.Foundation.preferredLanguages

private const val KEY = "language"

actual fun readStoredLanguage(): String? = NSUserDefaults.standardUserDefaults.stringForKey(KEY)

actual fun storeLanguage(code: String) {
    NSUserDefaults.standardUserDefaults.setObject(code, forKey = KEY)
}

actual fun systemLanguageCode(): String? = NSLocale.preferredLanguages.firstOrNull() as? String
