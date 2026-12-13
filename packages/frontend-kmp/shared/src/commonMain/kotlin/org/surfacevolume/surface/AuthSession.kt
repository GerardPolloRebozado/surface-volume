package org.surfacevolume.surface

data class OidcCallback(val code: String, val state: String)

data class ConnectionCallback(val app: String, val status: String, val reason: String?)

object AuthSession {
    var accessToken: String? = null
        private set

    var refreshToken: String? = null
        private set

    var username: String? = null
        private set

    var email: String? = null
        private set

    var status: String? = null
        private set

    var pendingOidcLinkToken: String? = null
        private set

    var oidcCallbackListener: ((code: String, state: String) -> Unit)? = null

    var connectionCallbackListener: ((ConnectionCallback) -> Unit)? = null

    private var pendingOidcCallback: OidcCallback? = null

    private var pendingConnectionCallback: ConnectionCallback? = null

    fun storeTokens(access: String?, refresh: String?) {
        accessToken = access
        refreshToken = refresh
    }

    fun storeProfile(name: String?, mail: String?, accountStatus: String?) {
        username = name
        email = mail
        status = accountStatus
    }

    fun storePendingOidcLinkToken(token: String) {
        pendingOidcLinkToken = token
    }

    fun clearPendingOidcLinkToken() {
        pendingOidcLinkToken = null
    }

    fun receiveOidcCallback(code: String, state: String) {
        val listener = oidcCallbackListener
        if (listener != null) {
            listener(code, state)
        } else {
            pendingOidcCallback = OidcCallback(code, state)
        }
    }

    fun consumeOidcCallback(): OidcCallback? {
        val callback = pendingOidcCallback
        pendingOidcCallback = null
        return callback
    }

    fun receiveConnectionCallback(app: String, status: String, reason: String?) {
        val callback = ConnectionCallback(app, status, reason)
        val listener = connectionCallbackListener
        if (listener != null) {
            listener(callback)
        } else {
            pendingConnectionCallback = callback
        }
    }

    fun consumeConnectionCallback(): ConnectionCallback? {
        val callback = pendingConnectionCallback
        pendingConnectionCallback = null
        return callback
    }

    fun clear() {
        accessToken = null
        refreshToken = null
        username = null
        email = null
        status = null
        pendingOidcLinkToken = null
        pendingOidcCallback = null
        pendingConnectionCallback = null
    }
}
