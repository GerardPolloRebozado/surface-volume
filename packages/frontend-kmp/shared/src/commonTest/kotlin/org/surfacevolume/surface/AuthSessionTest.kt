package org.surfacevolume.surface

import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class AuthSessionTest {
    @BeforeTest
    fun reset() {
        AuthSession.clear()
        AuthSession.oidcCallbackListener = null
        AuthSession.connectionCallbackListener = null
        AuthSession.consumeOidcCallback()
        AuthSession.consumeConnectionCallback()
    }

    @Test
    fun registeredListenerReceivesCallback() {
        var received: OidcCallback? = null
        AuthSession.oidcCallbackListener = { code, state -> received = OidcCallback(code, state) }

        AuthSession.receiveOidcCallback("code", "state")

        assertEquals(OidcCallback("code", "state"), received)
        assertNull(AuthSession.consumeOidcCallback())
    }

    @Test
    fun callbackIsStoredWhenNoListenerIsRegistered() {
        AuthSession.receiveOidcCallback("code", "state")

        assertEquals(OidcCallback("code", "state"), AuthSession.consumeOidcCallback())
        assertNull(AuthSession.consumeOidcCallback())
    }

    @Test
    fun pendingLinkTokenIsStoredUntilCleared() {
        AuthSession.storePendingOidcLinkToken("link")

        assertEquals("link", AuthSession.pendingOidcLinkToken)

        AuthSession.clearPendingOidcLinkToken()
        assertNull(AuthSession.pendingOidcLinkToken)
    }

    @Test
    fun clearResetsOidcState() {
        AuthSession.storeTokens("access", "refresh")
        AuthSession.storeProfile("name", "mail", "active")
        AuthSession.storePendingOidcLinkToken("link")
        AuthSession.receiveOidcCallback("code", "state")
        AuthSession.receiveConnectionCallback("gmail", "error", "denied")

        AuthSession.clear()

        assertNull(AuthSession.accessToken)
        assertNull(AuthSession.refreshToken)
        assertNull(AuthSession.username)
        assertNull(AuthSession.email)
        assertNull(AuthSession.status)
        assertNull(AuthSession.pendingOidcLinkToken)
        assertNull(AuthSession.consumeOidcCallback())
        assertNull(AuthSession.consumeConnectionCallback())
    }

    @Test
    fun connectionCallbackIsStoredUntilConsumed() {
        AuthSession.receiveConnectionCallback("gmail", "ok", null)

        assertEquals(ConnectionCallback("gmail", "ok", null), AuthSession.consumeConnectionCallback())
        assertNull(AuthSession.consumeConnectionCallback())
    }
}
