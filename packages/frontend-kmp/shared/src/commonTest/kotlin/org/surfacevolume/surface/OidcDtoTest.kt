package org.surfacevolume.surface

import kotlinx.serialization.decodeFromString
import kotlinx.serialization.json.Json
import kotlin.test.Test
import kotlin.test.assertEquals

class OidcDtoTest {
    private val json = Json { ignoreUnknownKeys = true }

    @Test
    fun providersDecodeWithUnknownFields() {
        val response = json.decodeFromString<OidcProvidersResponse>(
            """{"providers":[{"id":"epitech","name":"Epitech","extra":true}]}""",
        )

        assertEquals(listOf(OidcProvider("epitech", "Epitech")), response.providers)
    }

    @Test
    fun callbackResponseDecodesTokensAndProfile() {
        val response = json.decodeFromString<OidcCallbackResponse>(
            """{"accessToken":"a","refreshToken":"r","user":{"id":"i","email":"e","username":"u","status":"active"}}""",
        )

        assertEquals("a", response.accessToken)
        assertEquals("e", response.user.email)
        assertEquals("u", response.user.username)
    }

    @Test
    fun linkRequiredResponseDecodesLinkToken() {
        val response = json.decodeFromString<OidcLinkRequiredResponse>(
            """{"code":"LINK_REQUIRED","linkToken":"link","email":"e"}""",
        )

        assertEquals("LINK_REQUIRED", response.code)
        assertEquals("link", response.linkToken)
        assertEquals("e", response.email)
    }
}
