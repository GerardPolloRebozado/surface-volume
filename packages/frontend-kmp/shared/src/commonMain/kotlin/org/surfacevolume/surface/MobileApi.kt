package org.surfacevolume.surface

import org.surfacevolume.surface.i18n.LocalizedException
import org.surfacevolume.surface.i18n.S
import io.ktor.client.HttpClient
import io.ktor.client.call.body
import io.ktor.client.plugins.contentnegotiation.ContentNegotiation
import io.ktor.serialization.kotlinx.json.json
import io.ktor.client.request.header
import io.ktor.client.request.request
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.http.ContentType
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType
import io.ktor.http.encodeURLParameter
import io.ktor.http.isSuccess
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import org.surfacevolume.core.AppCatalogueEntry
import org.surfacevolume.core.ConnectionResource
import org.surfacevolume.core.WorkflowListItem
import org.surfacevolume.core.WorkflowRun

@Serializable
data class OAuthAuthorizeResponse(val url: String)

@Serializable
data class ApiWorkflowInfo(
    val id: String,
    val name: String,
    val description: String? = null,
    val status: String,
    val statusReason: String? = null,
    val version: Int,
    val trigger: JsonElement? = null,
    val nodes: List<JsonElement> = emptyList(),
    val lastRunAt: String? = null,
    val createdAt: String,
    val updatedAt: String,
)

@Serializable
data class ApiWorkflowListItem(
    val workflow: ApiWorkflowInfo,
    val services: List<String> = emptyList(),
    val lastRun: WorkflowRun? = null,
    val runsLast7Days: List<Int> = emptyList(),
)

@Serializable
data class ApiWorkflowDetail(
    val id: String,
    val name: String,
    val description: String? = null,
    val status: String,
    val version: Int,
    val trigger: JsonElement,
    val nodes: List<JsonElement> = emptyList(),
    val links: List<JsonElement> = emptyList(),
)

@Serializable
data class ApiRunNow(val runId: String)

@Serializable
data class ApiConnectionTest(val ok: Boolean, val message: String? = null)

@Serializable
data class ApiRunStep(
    val nodeId: String,
    val status: String,
)

@Serializable
data class ApiRunDetail(
    val id: String,
    val status: String,
    val steps: List<ApiRunStep> = emptyList(),
)

@Serializable
data class ApiTemplate(
    val id: String,
    val slug: String,
    val title: String,
    val description: String,
    val requiredApps: List<String> = emptyList(),
    val visibility: String = "private",
    val useCount: Int = 0,
    val authorName: String? = null,
    val shareToken: String? = null,
)

@Serializable
data class PreviewActionPayload(val inputs: Map<String, String>)

@Serializable
data class ApiActionPreview(val request: JsonElement)

@Serializable
data class CreateWorkflowPayload(val name: String)

@Serializable
data class CreateConnectionPayload(val appId: String, val credentials: Map<String, String>)

@Serializable
data class SaveWorkflowPayload(val name: String, val definition: JsonObject)

const val OIDC_REDIRECT_URI = "surfacevolume://auth/callback"

@Serializable
data class OidcProvider(val id: String, val name: String)

@Serializable
data class DeadLetterEntry(
    val id: String,
    val runId: String,
    val workflowId: String,
    val workflowName: String,
    val nodeId: String,
    val generation: Int = 1,
    val attempts: Int,
    val errorKind: String? = null,
    val errorMessage: String? = null,
    val status: String,
    val deadLetteredAt: String,
    val replayedAt: String? = null,
    val replayRunId: String? = null,
)

@Serializable
data class ApiReviewTask(
    val id: String,
    val status: String,
    val proposedOutput: JsonElement,
    val finalOutput: JsonElement? = null,
    val expiresAt: String,
    val runId: String,
    val workflowId: String,
    val nodeId: String,
)

@Serializable
data class ReplayDeadLetterResult(
    val runId: String,
    val stepId: String,
    val deadLetterId: String,
)

@Serializable
data class OidcProvidersResponse(val providers: List<OidcProvider>)

@Serializable
data class OidcAuthorizeResponse(val url: String, val state: String)

@Serializable
data class OidcCallbackRequest(val code: String, val state: String, val redirectUri: String)

@Serializable
data class OidcCallbackUser(val id: String, val email: String, val username: String, val status: String)

@Serializable
data class OidcCallbackResponse(
    val accessToken: String,
    val refreshToken: String,
    val user: OidcCallbackUser,
)

@Serializable
data class OidcLinkRequiredResponse(val code: String, val linkToken: String, val email: String)

@Serializable
data class OidcLinkRequest(val linkToken: String)

@Serializable
data class OidcLinkResponse(val provider: String, val linked: Boolean)

@Serializable
data class OidcIdentity(
    val provider: String,
    val subject: String,
    val emailAtLink: String? = null,
    val linkedAt: String,
)

@Serializable
data class OidcIdentitiesResponse(val identities: List<OidcIdentity>)

@Serializable
data class OidcUnlinkResponse(val success: Boolean)

sealed interface OidcCallbackOutcome {
    data class Success(val value: OidcCallbackResponse) : OidcCallbackOutcome
    data class LinkRequired(val linkToken: String, val email: String) : OidcCallbackOutcome
}

object MobileApi {
    private val serializerJson = Json { ignoreUnknownKeys = true; isLenient = true }

    private fun client(): HttpClient = HttpClient {
        install(ContentNegotiation) { json(serializerJson) }
    }

    private fun url(config: ApiConfig, path: String): String =
        "${config.baseUrl.trimEnd('/')}$path"

    private suspend fun request(
        config: ApiConfig,
        path: String,
        method: HttpMethod,
        body: String?,
        client: HttpClient,
    ): HttpResponse {
        val token = AuthSession.accessToken
        return client.request(url(config, path)) {
            this.method = method
            if (token != null) header("Authorization", "Bearer $token")
            if (body != null) {
                contentType(ContentType.Application.Json)
                setBody(body)
            }
        }
    }

    private suspend inline fun <reified T> call(
        config: ApiConfig,
        path: String,
        method: HttpMethod = HttpMethod.Get,
        body: String? = null,
    ): T {
        val client = client()
        try {
            val response = request(config, path, method, body, client)
            if (!response.status.isSuccess()) {
                throw LocalizedException(S.CommonRequestFailed, response.status.value)
            }
            return response.body<T>()
        } finally {
            client.close()
        }
    }

    suspend fun health(config: ApiConfig): Result<Unit> {
        val client = client()
        return try {
            val response = client.request(url(config, "/health")) { method = HttpMethod.Get }
            if (response.status.isSuccess()) {
                Result.success(Unit)
            } else {
                Result.failure(LocalizedException(S.ServerAddressAnswered, response.status.value))
            }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Exception) {
            Result.failure(error)
        } finally {
            client.close()
        }
    }

    suspend fun apps(config: ApiConfig): List<AppCatalogueEntry> =
        call(config, "/apps")

    suspend fun connections(config: ApiConfig): List<ConnectionResource> =
        call(config, "/connections")

    suspend fun workflows(config: ApiConfig): List<ApiWorkflowListItem> =
        call(config, "/workflows")

    suspend fun runs(config: ApiConfig): List<WorkflowRun> =
        call(config, "/runs")

    suspend fun templates(config: ApiConfig): List<ApiTemplate> =
        call(config, "/templates")

    suspend fun useTemplate(config: ApiConfig, id: String): ApiWorkflowInfo =
        call(config, "/templates/$id/use", HttpMethod.Post, "{}")

    suspend fun deadLetters(config: ApiConfig): List<DeadLetterEntry> =
        call(config, "/dead-letters")

    suspend fun reviews(config: ApiConfig): List<ApiReviewTask> =
        call(config, "/reviews?status=pending")

    suspend fun replayDeadLetter(config: ApiConfig, id: String): ReplayDeadLetterResult =
        call(config, "/dead-letters/$id/replay", HttpMethod.Post, "{}")

    suspend fun connect(config: ApiConfig, appId: String, credentials: Map<String, String>): ConnectionResource =
        call(config, "/connections", HttpMethod.Post, serializerJson.encodeToString(CreateConnectionPayload(appId, credentials)))

    suspend fun testConnection(config: ApiConfig, id: String): ApiConnectionTest =
        call(config, "/connections/$id/test", HttpMethod.Post)

    suspend fun disconnect(config: ApiConfig, id: String) {
        call<Unit>(config, "/connections/$id", HttpMethod.Delete)
    }

    suspend fun startOAuth(config: ApiConfig, appId: String): String {
        val response = call<OAuthAuthorizeResponse>(
            config,
            "/connections/oauth/authorize?appId=${appId.encodeURLParameter()}&client=mobile",
        )
        return response.url
    }

    suspend fun createWorkflow(config: ApiConfig, name: String): ApiWorkflowInfo =
        call(config, "/workflows", HttpMethod.Post, serializerJson.encodeToString(CreateWorkflowPayload(name)))

    suspend fun workflow(config: ApiConfig, id: String): ApiWorkflowDetail =
        call(config, "/workflows/$id")

    suspend fun saveWorkflow(config: ApiConfig, id: String, name: String, definition: JsonObject): ApiWorkflowInfo =
        call(config, "/workflows/$id", HttpMethod.Put, serializerJson.encodeToString(SaveWorkflowPayload(name, definition)))

    suspend fun enableWorkflow(config: ApiConfig, id: String): ApiWorkflowInfo =
        call(config, "/workflows/$id/enable", HttpMethod.Post)

    suspend fun disableWorkflow(config: ApiConfig, id: String): ApiWorkflowInfo =
        call(config, "/workflows/$id/disable", HttpMethod.Post)

    suspend fun runWorkflow(config: ApiConfig, id: String): ApiRunNow =
        call(config, "/workflows/$id/run", HttpMethod.Post)

    suspend fun runDetail(config: ApiConfig, id: String): ApiRunDetail =
        call(config, "/runs/${id.encodeURLParameter()}")

    suspend fun previewAction(config: ApiConfig, appId: String, actionKey: String, inputs: Map<String, String>): ApiActionPreview =
        call(
            config,
            "/apps/${appId.encodeURLParameter()}/actions/${actionKey.encodeURLParameter()}/preview",
            HttpMethod.Post,
            serializerJson.encodeToString(PreviewActionPayload(inputs)),
        )

    suspend fun deleteWorkflow(config: ApiConfig, id: String) {
        call<Unit>(config, "/workflows/$id", HttpMethod.Delete)
    }

    suspend fun oidcProviders(config: ApiConfig): OidcProvidersResponse =
        call(config, "/auth/oidc/providers")

    suspend fun oidcAuthorize(config: ApiConfig, provider: String?): OidcAuthorizeResponse {
        val query = buildList {
            if (provider != null) add("provider=${provider.encodeURLParameter()}")
            add("redirectUri=${"${config.baseUrl.trimEnd('/')}/auth/oidc/callback".encodeURLParameter()}")
            add("mobile=1")
        }.joinToString("&")
        return call(config, "/auth/oidc/authorize?$query")
    }

    suspend fun oidcCallback(config: ApiConfig, code: String, state: String): OidcCallbackOutcome {
        val client = client()
        try {
            val redirectUri = "${config.baseUrl.trimEnd('/')}/auth/oidc/callback"
            val body = serializerJson.encodeToString(OidcCallbackRequest(code, state, redirectUri))
            val response = request(config, "/auth/oidc/callback", HttpMethod.Post, body, client)
            if (response.status == HttpStatusCode.Conflict) {
                val linkRequired = try {
                    response.body<OidcLinkRequiredResponse>()
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (_: Exception) {
                    null
                }
                if (linkRequired?.code == "LINK_REQUIRED") {
                    return OidcCallbackOutcome.LinkRequired(linkRequired.linkToken, linkRequired.email)
                }
            }
            if (!response.status.isSuccess()) {
                throw LocalizedException(S.CommonRequestFailed, response.status.value)
            }
            return OidcCallbackOutcome.Success(response.body<OidcCallbackResponse>())
        } finally {
            client.close()
        }
    }

    suspend fun oidcLink(config: ApiConfig, linkToken: String): OidcLinkResponse =
        call(config, "/auth/oidc/link", HttpMethod.Post, serializerJson.encodeToString(OidcLinkRequest(linkToken)))

    suspend fun oidcIdentities(config: ApiConfig): OidcIdentitiesResponse =
        call(config, "/auth/oidc/identities")

    suspend fun oidcUnlink(config: ApiConfig, provider: String): OidcUnlinkResponse =
        call(config, "/auth/oidc/identities/${provider.encodeURLParameter()}", HttpMethod.Delete)
}
