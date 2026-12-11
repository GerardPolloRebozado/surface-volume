package org.surfacevolume.surface

import androidx.compose.runtime.staticCompositionLocalOf
import io.ktor.http.Url

private val allowedSchemes = setOf("http", "https")

fun normalizeServerAddress(input: String): Result<String> {
    val trimmed = input.trim()
    if (trimmed.isEmpty()) return invalidAddress("Enter the server address")
    if (trimmed.any { it.isWhitespace() }) return invalidAddress("The address cannot contain spaces")
    if ('?' in trimmed || '#' in trimmed) return invalidAddress("Remove the query or fragment from the address")

    val withScheme = if ("://" in trimmed) trimmed else "http://$trimmed"
    val scheme = withScheme.substringBefore("://").lowercase()
    if (scheme !in allowedSchemes) return invalidAddress("Use an http:// or https:// address")

    val authority = withScheme.substringAfter("://").substringBefore('/')
    if (authority.isEmpty() || authority.startsWith(':')) {
        return invalidAddress("The address needs a host, for example 192.168.1.10:8080")
    }
    runCatching { Url(withScheme) }.getOrElse { return invalidAddress("This is not a valid address") }

    return Result.success(withScheme.trimEnd('/'))
}

private fun invalidAddress(message: String): Result<String> =
    Result.failure(IllegalArgumentException(message))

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
