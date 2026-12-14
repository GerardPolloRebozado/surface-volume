package org.surfacevolume.surface

import androidx.compose.runtime.staticCompositionLocalOf
import io.ktor.http.Url
import org.surfacevolume.surface.i18n.LocalizedException
import org.surfacevolume.surface.i18n.S

private val allowedSchemes = setOf("http", "https")

fun normalizeServerAddress(input: String): Result<String> {
    val trimmed = input.trim()
    if (trimmed.isEmpty()) return invalidAddress(S.ServerAddressEmpty)
    if (trimmed.any { it.isWhitespace() }) return invalidAddress(S.ServerAddressSpaces)
    if ('?' in trimmed || '#' in trimmed) return invalidAddress(S.ServerAddressQuery)

    val withScheme = if ("://" in trimmed) trimmed else "http://$trimmed"
    val scheme = withScheme.substringBefore("://").lowercase()
    if (scheme !in allowedSchemes) return invalidAddress(S.ServerAddressScheme)

    val authority = withScheme.substringAfter("://").substringBefore('/')
    if (authority.isEmpty() || authority.startsWith(':')) {
        return invalidAddress(S.ServerAddressHost)
    }
    runCatching { Url(withScheme) }.getOrElse { return invalidAddress(S.ServerAddressInvalid) }

    return Result.success(withScheme.trimEnd('/'))
}

private fun invalidAddress(key: S): Result<String> =
    Result.failure(LocalizedException(key))

class ServerAddressStore(
    private val storage: SettingsStorage,
    val defaultBaseUrl: String,
) {
    private fun stored(): String? =
        storage.get(KEY)?.let { normalizeServerAddress(it).getOrNull() }

    val isCustom: Boolean
        get() = stored() != null

    fun current(): String = stored() ?: defaultBaseUrl

    fun save(input: String): Result<String> =
        normalizeServerAddress(input).onSuccess { storage.put(KEY, it) }

    fun reset() {
        storage.remove(KEY)
    }

    private companion object {
        const val KEY = "server_base_url"
    }
}

class ServerAddressEditor(
    val defaultBaseUrl: String,
    val save: (String) -> Result<String>,
    val reset: () -> Unit,
)

val LocalServerAddressEditor = staticCompositionLocalOf<ServerAddressEditor?> { null }
