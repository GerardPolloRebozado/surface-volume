package org.surfacevolume.surface

import java.util.prefs.Preferences

private class PreferencesSettingsStorage(private val preferences: Preferences) : SettingsStorage {
    override fun get(key: String): String? = preferences.get(key, null)

    override fun put(key: String, value: String) {
        preferences.put(key, value)
        preferences.flush()
    }

    override fun remove(key: String) {
        preferences.remove(key)
        preferences.flush()
    }
}

actual fun platformSettingsStorage(): SettingsStorage =
    PreferencesSettingsStorage(Preferences.userRoot().node("org/surfacevolume/surface"))
