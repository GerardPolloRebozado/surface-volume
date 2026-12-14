package org.surfacevolume.surface

import android.content.Context
import android.content.SharedPreferences

private class SharedPreferencesSettingsStorage(private val preferences: SharedPreferences) : SettingsStorage {
    override fun get(key: String): String? = preferences.getString(key, null)

    override fun put(key: String, value: String) {
        preferences.edit().putString(key, value).apply()
    }

    override fun remove(key: String) {
        preferences.edit().remove(key).apply()
    }
}

actual fun platformSettingsStorage(): SettingsStorage {
    val application = AndroidContextHolder.application ?: return InMemorySettingsStorage()
    return SharedPreferencesSettingsStorage(
        application.getSharedPreferences("surface_settings", Context.MODE_PRIVATE),
    )
}
