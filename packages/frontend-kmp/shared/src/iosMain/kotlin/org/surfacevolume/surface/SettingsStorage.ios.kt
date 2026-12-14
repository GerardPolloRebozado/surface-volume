package org.surfacevolume.surface

import platform.Foundation.NSUserDefaults

private class UserDefaultsSettingsStorage(private val defaults: NSUserDefaults) : SettingsStorage {
    override fun get(key: String): String? = defaults.stringForKey(key)

    override fun put(key: String, value: String) {
        defaults.setObject(value, forKey = key)
    }

    override fun remove(key: String) {
        defaults.removeObjectForKey(key)
    }
}

actual fun platformSettingsStorage(): SettingsStorage =
    UserDefaultsSettingsStorage(NSUserDefaults.standardUserDefaults)
