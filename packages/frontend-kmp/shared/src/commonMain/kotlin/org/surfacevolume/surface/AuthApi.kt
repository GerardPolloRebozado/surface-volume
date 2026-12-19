package org.surfacevolume.surface

import surfacevolume.api.client.AuthApi
import surfacevolume.api.models.RefreshTokenDto
import surfacevolume.api.models.SignInDto
import surfacevolume.api.models.SignUpDto
import surfacevolume.api.models.VerifyEmailDto
import org.openapitools.client.infrastructure.HttpResponse
import kotlin.Result
import org.surfacevolume.surface.i18n.LocalizedException
import org.surfacevolume.surface.i18n.S

object AuthApi {

    private fun createClient(baseUrl: String): AuthApi = AuthApi(baseUrl = baseUrl)

    suspend fun signIn(config: ApiConfig, email: String, password: String): Result<String> {
        val client = createClient(config.baseUrl)
        return try {
            val dto = SignInDto(email.trim(), password)
            val response: HttpResponse<surfacevolume.api.models.SignInResponseDto> = client.authControllerSignIn(dto)
            if (!response.success) {
                return Result.failure(LocalizedException(S.AuthInvalidCredentials))
            }
            val tokens = response.body()
            AuthSession.storeTokens(tokens.accessToken, tokens.refreshToken)

            // Fetch user profile
            val meResponse: HttpResponse<surfacevolume.api.models.UserResponseDto> = client.authControllerGetMe()
            if (meResponse.success) {
                val user = meResponse.body()
                AuthSession.storeProfile(user.username, user.email, user.status)
            }
            val pendingLinkToken = AuthSession.pendingOidcLinkToken
            if (pendingLinkToken != null) {
                linkOidc(config, pendingLinkToken).onSuccess {
                    AuthSession.clearPendingOidcLinkToken()
                }
            }
            Result.success(email.trim())
        } catch (e: Exception) {
            println("AuthApi.signIn failed: $e")
            Result.failure(LocalizedException(S.CommonNetworkError))
        }
    }

    suspend fun signUp(
        config: ApiConfig,
        username: String,
        email: String,
        password: String,
    ): Result<Unit> {
        val client = createClient(config.baseUrl)
        return try {
            val dto = SignUpDto(username.trim(), email.trim(), password)
            val response: HttpResponse<kotlin.Unit> = client.authControllerSignUp(dto)
            if (!response.success) {
                return Result.failure(LocalizedException(S.AuthAlreadyRegistered))
            }
            Result.success(Unit)
        } catch (e: Exception) {
            println("AuthApi.signUp failed: $e")
            Result.failure(LocalizedException(S.CommonNetworkError))
        }
    }

    suspend fun getMe(config: ApiConfig, token: String): Result<surfacevolume.api.models.UserResponseDto?> {
        val client = createClient(config.baseUrl)
        return try {
            val response: HttpResponse<surfacevolume.api.models.UserResponseDto> = client.authControllerGetMe()
            if (!response.success) {
                return Result.failure(LocalizedException(S.AuthProfileFailed))
            }
            Result.success(response.body())
        } catch (e: Exception) {
            println("AuthApi.getMe failed: $e")
            Result.failure(LocalizedException(S.CommonNetworkError))
        }
    }

    suspend fun refreshToken(config: ApiConfig, refreshToken: String): Result<surfacevolume.api.models.SignInResponseDto> {
        val client = createClient(config.baseUrl)
        return try {
            val dto = RefreshTokenDto(refreshToken)
            val response: HttpResponse<surfacevolume.api.models.SignInResponseDto> = client.authControllerRefresh(dto)
            if (!response.success) {
                return Result.failure(LocalizedException(S.AuthRefreshFailed))
            }
            Result.success(response.body())
        } catch (e: Exception) {
            println("AuthApi.refreshToken failed: $e")
            Result.failure(LocalizedException(S.CommonNetworkError))
        }
    }

    suspend fun signOut(config: ApiConfig, token: String?): Result<Boolean> {
        val client = createClient(config.baseUrl)
        return try {
            val response: HttpResponse<kotlin.Unit> = client.authControllerSignOut()
            AuthSession.clear()
            Result.success(response.success)
        } catch (e: Exception) {
            println("AuthApi.signOut failed: $e")
            Result.failure(LocalizedException(S.CommonNetworkError))
        }
    }

    suspend fun verifyEmail(config: ApiConfig, email: String): Result<Unit> {
        val client = createClient(config.baseUrl)
        return try {
            val dto = VerifyEmailDto(email.trim())
            val response: HttpResponse<surfacevolume.api.models.VerifyEmailResponseDto> = client.emailVerificationControllerVerify(dto)
            if (!response.success) {
                return Result.failure(LocalizedException(S.AuthVerifyFailed))
            }
            Result.success(Unit)
        } catch (e: Exception) {
            println("AuthApi.verifyEmail failed: $e")
            Result.failure(LocalizedException(S.CommonNetworkError))
        }
    }

    suspend fun oidcProviders(config: ApiConfig): Result<List<OidcProvider>> =
        try {
            Result.success(MobileApi.oidcProviders(config).providers)
        } catch (e: Exception) {
            Result.failure(LocalizedException(S.CommonNetworkError))
        }

    suspend fun oidcAuthorize(config: ApiConfig, provider: String?): Result<String> =
        try {
            Result.success(MobileApi.oidcAuthorize(config, provider).url)
        } catch (e: Exception) {
            Result.failure(LocalizedException(S.CommonNetworkError))
        }

    suspend fun oidcCallback(config: ApiConfig, code: String, state: String): Result<String> =
        try {
            when (val outcome = MobileApi.oidcCallback(config, code, state)) {
                is OidcCallbackOutcome.Success -> {
                    AuthSession.storeTokens(outcome.value.accessToken, outcome.value.refreshToken)
                    AuthSession.storeProfile(
                        outcome.value.user.username,
                        outcome.value.user.email,
                        outcome.value.user.status,
                    )
                    Result.success(outcome.value.user.email)
                }
                is OidcCallbackOutcome.LinkRequired -> {
                    AuthSession.storePendingOidcLinkToken(outcome.linkToken)
                    Result.failure(LocalizedException(S.AuthLinkRequired))
                }
            }
        } catch (e: Exception) {
            Result.failure(LocalizedException(S.CommonNetworkError))
        }

    suspend fun linkOidc(config: ApiConfig, linkToken: String): Result<OidcLinkResponse> =
        try {
            Result.success(MobileApi.oidcLink(config, linkToken))
        } catch (e: Exception) {
            Result.failure(LocalizedException(S.AuthLinkFailed))
        }

    suspend fun oidcIdentities(config: ApiConfig): Result<List<OidcIdentity>> =
        try {
            Result.success(MobileApi.oidcIdentities(config).identities)
        } catch (e: Exception) {
            Result.failure(LocalizedException(S.CommonNetworkError))
        }

    suspend fun oidcUnlink(config: ApiConfig, provider: String): Result<Boolean> =
        try {
            Result.success(MobileApi.oidcUnlink(config, provider).success)
        } catch (e: Exception) {
            Result.failure(LocalizedException(S.AuthUnlinkFailed))
        }
}
