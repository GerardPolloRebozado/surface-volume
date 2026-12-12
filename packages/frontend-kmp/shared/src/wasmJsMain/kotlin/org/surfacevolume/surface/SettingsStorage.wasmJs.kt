package org.surfacevolume.surface

import web.storage.localStorage

private class LocalStorageSettingsStorage : SettingsStorage {
    override fun get(key: String): String? = localStorage.getItem(key)

    override fun put(key: String, value: String) {
        localStorage.setItem(key, value)
    }

    override fun remove(key: String) {
        localStorage.removeItem(key)
    }
}

actual fun platformSettingsStorage(): SettingsStorage = LocalStorageSettingsStorage()
