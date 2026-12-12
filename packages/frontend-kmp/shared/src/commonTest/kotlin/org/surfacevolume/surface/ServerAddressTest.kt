package org.surfacevolume.surface

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class ServerAddressTest {
    private val defaultBaseUrl = "http://10.0.2.2:8080"

    @Test
    fun addressWithoutSchemeGetsHttp() {
        assertEquals("http://192.168.1.10:8080", normalizeServerAddress("192.168.1.10:8080").getOrThrow())
    }

    @Test
    fun surroundingSpacesAndTrailingSlashAreRemoved() {
        assertEquals("http://localhost:8080", normalizeServerAddress("  http://localhost:8080/ ").getOrThrow())
    }

    @Test
    fun httpsAddressKeepsItsPathPrefix() {
        assertEquals("https://area.example.com/api", normalizeServerAddress("https://area.example.com/api/").getOrThrow())
    }

    @Test
    fun invalidAddressesAreRejected() {
        listOf("", "   ", "ftp://example.com", "http://", "http://exa mple.com", "http://x:8080/?a=1", "http://x#top")
            .forEach { input ->
                assertTrue(normalizeServerAddress(input).isFailure, "expected '$input' to be rejected")
            }
    }

    @Test
    fun storeUsesDefaultWhenNothingIsSaved() {
        val store = ServerAddressStore(InMemorySettingsStorage(), defaultBaseUrl)

        assertEquals(defaultBaseUrl, store.current())
        assertFalse(store.isCustom)
    }

    @Test
    fun savedAddressSurvivesANewStoreOnTheSameStorage() {
        val storage = InMemorySettingsStorage()
        ServerAddressStore(storage, defaultBaseUrl).save("192.168.1.10:8080").getOrThrow()

        val restarted = ServerAddressStore(storage, defaultBaseUrl)

        assertEquals("http://192.168.1.10:8080", restarted.current())
        assertTrue(restarted.isCustom)
    }

    @Test
    fun invalidInputIsNotSaved() {
        val storage = InMemorySettingsStorage()
        val store = ServerAddressStore(storage, defaultBaseUrl)

        assertTrue(store.save("ftp://example.com").isFailure)
        assertEquals(defaultBaseUrl, store.current())
    }

    @Test
    fun resetFallsBackToTheDefault() {
        val store = ServerAddressStore(InMemorySettingsStorage(), defaultBaseUrl)
        store.save("https://area.example.com").getOrThrow()

        store.reset()

        assertEquals(defaultBaseUrl, store.current())
        assertFalse(store.isCustom)
    }

    @Test
    fun corruptStoredValueFallsBackToTheDefault() {
        val storage = InMemorySettingsStorage()
        storage.put("server_base_url", "not a url")

        assertEquals(defaultBaseUrl, ServerAddressStore(storage, defaultBaseUrl).current())
    }
}
