package org.surfacevolume.surface.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentType
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import org.surfacevolume.surface.AuthApi
import org.surfacevolume.surface.AuthSession
import org.surfacevolume.surface.LocalApiConfig
import org.surfacevolume.surface.LocalAppColors
import org.surfacevolume.surface.OidcProvider
import org.surfacevolume.surface.openExternalUrl
import org.surfacevolume.surface.components.Brand
import org.surfacevolume.surface.components.Button
import org.surfacevolume.surface.components.ButtonVariant
import org.surfacevolume.surface.components.Card
import org.surfacevolume.surface.components.Eyebrow
import org.surfacevolume.surface.components.FieldLabel
import org.surfacevolume.surface.components.HintText
import org.surfacevolume.surface.components.LabeledDivider
import org.surfacevolume.surface.components.TextField
import org.surfacevolume.surface.components.TextLink
import org.surfacevolume.surface.components.TopRule
import org.surfacevolume.surface.components.LanguagePicker
import org.surfacevolume.surface.i18n.Language
import org.surfacevolume.surface.i18n.LocalLanguage
import org.surfacevolume.surface.i18n.S
import org.surfacevolume.surface.i18n.messageIn
import org.surfacevolume.surface.i18n.t
import org.surfacevolume.surface.i18n.translate

@Composable
fun LoginScreen(
    modifier: Modifier = Modifier,
    onSignIn: (email: String) -> Unit = {},
    onCreateAccount: () -> Unit = {},
    onForgotPassword: () -> Unit = {},
    onSso: () -> Unit = {},
    onLanguageChange: (Language) -> Unit = {},
) {
    val colors = LocalAppColors.current
    val language = LocalLanguage.current
    val config = LocalApiConfig.current
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var showingPassword by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var ssoBusy by remember { mutableStateOf(false) }
    var callbackBusy by remember { mutableStateOf(false) }
    var providers by remember { mutableStateOf<List<OidcProvider>>(emptyList()) }
    var linkPending by remember { mutableStateOf(AuthSession.pendingOidcLinkToken != null) }

    val scope = rememberCoroutineScope()
    val focusManager = LocalFocusManager.current
    val passwordFocus = remember { FocusRequester() }

    suspend fun exchangeOidcCode(code: String, state: String) {
        if (callbackBusy) return
        callbackBusy = true
        val result = AuthApi.oidcCallback(config, code, state)
        callbackBusy = false
        result.fold(
            onSuccess = { onSignIn(it) },
            onFailure = {
                linkPending = AuthSession.pendingOidcLinkToken != null
                error = it.messageIn(language, S.LoginFailed)
            },
        )
    }

    DisposableEffect(config, scope, onSignIn, language) {
        AuthSession.oidcCallbackListener = { code, state ->
            scope.launch { exchangeOidcCode(code, state) }
        }
        AuthSession.consumeOidcCallback()?.let { callback ->
            scope.launch { exchangeOidcCode(callback.code, callback.state) }
        }
        scope.launch {
            AuthApi.oidcProviders(config).onSuccess { providers = it }
        }
        onDispose {
            AuthSession.oidcCallbackListener = null
        }
    }

    fun submit() {
        if (busy) return
        error = null
        if (email.isBlank() || password.isEmpty()) {
            error = translate(language, S.LoginRequired)
            return
        }
        focusManager.clearFocus()
        busy = true
        scope.launch {
            val result = AuthApi.signIn(config, email, password)
            busy = false
            result.fold(
                onSuccess = { onSignIn(it) },
                onFailure = { error = it.messageIn(language, S.LoginFailed) },
            )
        }
    }

    fun startSso() {
        onSso()
        if (ssoBusy || callbackBusy) return
        error = null
        ssoBusy = true
        scope.launch {
            val available = AuthApi.oidcProviders(config).getOrNull()
            if (available != null) providers = available
            if (available.isNullOrEmpty()) {
                ssoBusy = false
                error = translate(language, S.LoginSsoUnavailable)
                return@launch
            }
            val result = AuthApi.oidcAuthorize(config, available.singleOrNull()?.id)
            ssoBusy = false
            result.fold(
                onSuccess = { openExternalUrl(it) },
                onFailure = { error = it.messageIn(language, S.LoginSsoUnavailable) },
            )
        }
    }

    BoxWithConstraints(
        modifier = modifier
            .fillMaxSize()
            .background(colors.win)
            .windowInsetsPadding(WindowInsets.safeDrawing)
            .imePadding(),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .heightIn(min = maxHeight)
                .padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            Column(
                modifier = Modifier
                    .widthIn(max = 400.dp)
                    .fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(24.dp),
            ) {
                SignInHeader()

                Card(
                    modifier = Modifier.fillMaxWidth(),
                    contentPadding = 20.dp,
                    contentSpacing = 16.dp,
                ) {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        FieldLabel(t(S.AuthEmailAddress))
                        TextField(
                            value = email,
                            onValueChange = {
                                email = it
                                error = null
                            },
                            placeholder = t(S.AuthEmailPlaceholder),
                            keyboardOptions = KeyboardOptions(
                                keyboardType = KeyboardType.Email,
                                imeAction = ImeAction.Next,
                            ),
                            keyboardActions = KeyboardActions(
                                onNext = { passwordFocus.requestFocus() },
                            ),
                            modifier = Modifier.fillMaxWidth(),
                            label = t(S.AuthEmailAddress),
                            contentType = ContentType.EmailAddress,
                        )
                    }

                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            FieldLabel(t(S.AuthPassword))
                            TextLink(
                                text = if (showingPassword) t(S.AuthHidePassword) else t(S.AuthShowPassword),
                                onClick = { showingPassword = !showingPassword },
                                color = colors.mute,
                                hoverColor = colors.ink,
                                fontSize = 10.sp,
                                modifier = Modifier.semantics {
                                    stateDescription = if (showingPassword) {
                                        translate(language, S.AuthPasswordShown)
                                    } else {
                                        translate(language, S.AuthPasswordHidden)
                                    }
                                },
                            )
                        }
                        TextField(
                            value = password,
                            onValueChange = {
                                password = it
                                error = null
                            },
                            placeholder = t(S.AuthPasswordPlaceholder),
                            visualTransformation = if (showingPassword) {
                                VisualTransformation.None
                            } else {
                                PasswordVisualTransformation()
                            },
                            keyboardOptions = KeyboardOptions(
                                keyboardType = KeyboardType.Password,
                                imeAction = ImeAction.Done,
                            ),
                            keyboardActions = KeyboardActions(onDone = { submit() }),
                            modifier = Modifier
                                .fillMaxWidth()
                                .focusRequester(passwordFocus),
                            label = t(S.AuthPassword),
                            contentType = ContentType.Password,
                        )
                    }

                    error?.let { message ->
                        Text(
                            text = message,
                            color = colors.bad,
                            fontSize = 11.sp,
                            lineHeight = 18.sp,
                            fontWeight = FontWeight.Medium,
                            modifier = Modifier.semantics {
                                liveRegion = LiveRegionMode.Assertive
                            },
                        )
                    }

                    Box(modifier = Modifier.fillMaxWidth()) {
                        TextLink(
                            text = t(S.LoginForgot),
                            onClick = onForgotPassword,
                            fontSize = 11.sp,
                            hoverColor = colors.accent,
                            underlineOnHover = true,
                        )
                    }

                    Button(
                        text = if (busy) t(S.LoginSubmitting) else t(S.LoginSubmit),
                        onClick = { submit() },
                        variant = ButtonVariant.Accent,
                        enabled = !busy,
                        modifier = Modifier.fillMaxWidth(),
                    )

                    LabeledDivider(label = t(S.CommonOr))

                    if (linkPending) {
                        Text(
                            text = t(S.AuthLinkRequired),
                            color = colors.accent,
                            fontSize = 11.sp,
                            lineHeight = 18.sp,
                            modifier = Modifier
                                .fillMaxWidth()
                                .semantics { liveRegion = LiveRegionMode.Assertive },
                        )
                    }

                    Button(
                        text = providers.singleOrNull()?.name
                            ?.let { translate(language, S.LoginContinueWith, it) }
                            ?: t(S.LoginSso),
                        onClick = { startSso() },
                        variant = ButtonVariant.Quiet,
                        enabled = !ssoBusy && !callbackBusy,
                        modifier = Modifier.fillMaxWidth(),
                    )

                    HintText(t(S.LoginSsoHint))

                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        TopRule()
                        Spacer(modifier = Modifier.height(16.dp))
                        Eyebrow(t(S.LoginNewHere))
                        Spacer(modifier = Modifier.height(4.dp))
                        Button(
                            text = "${t(S.LoginNoAccount)} ${t(S.LoginCreateOne)}",
                            onClick = onCreateAccount,
                            small = true,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Medium,
                        )
                    }
                }

                Column(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    LanguagePicker(onChange = onLanguageChange)
                    Spacer(modifier = Modifier.height(12.dp))
                    HintText(
                        text = t(S.LoginSecure),
                        fontSize = 10.5.sp,
                        lineHeight = 17.sp,
                    )
                    HintText(
                        text = t(S.LoginConnectedTo, config.url("")),
                        fontSize = 10.5.sp,
                        lineHeight = 17.sp,
                    )
                }
            }
        }
    }
}

@Composable
private fun SignInHeader() {
    val colors = LocalAppColors.current
    Column(
        modifier = Modifier.fillMaxWidth(),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Brand()
        Spacer(modifier = Modifier.height(12.dp))
        Text(
            text = t(S.LoginTitle),
            fontSize = 16.sp,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.semantics { heading() },
        )
        Spacer(modifier = Modifier.height(4.dp))
        Text(
            text = t(S.LoginLead),
            color = colors.mute,
            fontSize = 12.sp,
            lineHeight = 19.sp,
            textAlign = TextAlign.Center,
        )
    }
}
