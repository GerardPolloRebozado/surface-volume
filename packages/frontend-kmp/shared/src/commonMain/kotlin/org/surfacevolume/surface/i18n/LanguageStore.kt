package org.surfacevolume.surface.i18n

expect fun readStoredLanguage(): String?

expect fun storeLanguage(code: String)

expect fun systemLanguageCode(): String?
