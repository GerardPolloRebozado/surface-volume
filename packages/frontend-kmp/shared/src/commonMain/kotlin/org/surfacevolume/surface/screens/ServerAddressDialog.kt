package org.surfacevolume.surface.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import kotlinx.coroutines.launch
import org.surfacevolume.surface.ApiConfig
import org.surfacevolume.surface.LocalApiConfig
import org.surfacevolume.surface.LocalAppColors
import org.surfacevolume.surface.LocalServerAddressEditor
import org.surfacevolume.surface.MobileApi
import org.surfacevolume.surface.ServerAddressEditor
import org.surfacevolume.surface.components.Banner
import org.surfacevolume.surface.components.BannerTone
import org.surfacevolume.surface.components.Button
import org.surfacevolume.surface.components.ButtonVariant
import org.surfacevolume.surface.components.Card
import org.surfacevolume.surface.components.FieldLabel
import org.surfacevolume.surface.components.TextField
import org.surfacevolume.surface.components.TextLink
import org.surfacevolume.surface.i18n.LocalLanguage
import org.surfacevolume.surface.i18n.S
import org.surfacevolume.surface.i18n.messageIn
import org.surfacevolume.surface.i18n.t
import org.surfacevolume.surface.normalizeServerAddress

private sealed interface ConnectionCheck {
    data object Running : ConnectionCheck
    data class Reachable(val url: String) : ConnectionCheck
    data class Failed(val message: String) : ConnectionCheck
}

@Composable
fun ServerAddressDialog(
    currentBaseUrl: String,
    editor: ServerAddressEditor,
    signsOut: Boolean,
    onDismiss: () -> Unit,
) {
    val colors = LocalAppColors.current
    val language = LocalLanguage.current
    val scope = rememberCoroutineScope()
    var input by remember { mutableStateOf(currentBaseUrl) }
    var error by remember { mutableStateOf<String?>(null) }
    var check by remember { mutableStateOf<ConnectionCheck?>(null) }

    fun save() {
        editor.save(input).fold(
            onSuccess = { onDismiss() },
            onFailure = { error = it.messageIn(language, S.ServerAddressInvalid) },
        )
    }

    fun testConnection() {
        val url = normalizeServerAddress(input).getOrElse {
            error = it.messageIn(language, S.ServerAddressInvalid)
            return
        }
        error = null
        check = ConnectionCheck.Running
        scope.launch {
            check = MobileApi.health(ApiConfig(url)).fold(
                onSuccess = { ConnectionCheck.Reachable(url) },
                onFailure = { ConnectionCheck.Failed(it.messageIn(language, S.CommonNetworkError)) },
            )
        }
    }

    Dialog(onDismissRequest = onDismiss) {
        Card(
            modifier = Modifier.widthIn(max = 440.dp).fillMaxWidth(),
            contentPadding = 18.dp,
            contentSpacing = 12.dp,
        ) {
            Text(
                text = t(S.ServerAddressTitle),
                color = colors.ink,
                fontSize = 16.sp,
                modifier = Modifier.semantics { heading() },
            )
            Text(
                text = t(S.ServerAddressCaption),
                color = colors.mute,
                fontSize = 12.sp,
            )
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                FieldLabel(t(S.ServerAddressField))
                TextField(
                    value = input,
                    onValueChange = {
                        input = it
                        error = null
                        check = null
                    },
                    modifier = Modifier.fillMaxWidth(),
                    placeholder = "http://192.168.1.10:8080",
                    label = t(S.ServerAddressTitle),
                    keyboardOptions = KeyboardOptions(
                        keyboardType = KeyboardType.Uri,
                        imeAction = ImeAction.Done,
                    ),
                    keyboardActions = KeyboardActions(onDone = { save() }),
                )
                error?.let {
                    Text(
                        text = it,
                        color = colors.bad,
                        fontSize = 12.sp,
                        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Assertive },
                    )
                }
            }
            Text(
                text = t(S.ServerAddressHelp, editor.defaultBaseUrl),
                color = colors.mute,
                fontSize = 11.5.sp,
                lineHeight = 17.sp,
            )
            when (val state = check) {
                ConnectionCheck.Running -> Text(
                    text = t(S.ServerAddressChecking),
                    color = colors.mute,
                    fontSize = 12.sp,
                    modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                )
                is ConnectionCheck.Reachable -> Banner(
                    tone = BannerTone.Ok,
                    title = t(S.ServerAddressReachable),
                    body = state.url,
                    modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                )
                is ConnectionCheck.Failed -> Banner(
                    tone = BannerTone.Bad,
                    title = t(S.ServerAddressUnreachable),
                    body = state.message,
                    modifier = Modifier.semantics { liveRegion = LiveRegionMode.Assertive },
                )
                null -> Unit
            }
            if (signsOut) {
                Text(
                    text = t(S.ServerAddressSignsOut),
                    color = colors.warn,
                    fontSize = 11.5.sp,
                )
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (currentBaseUrl != editor.defaultBaseUrl) {
                    Button(
                        text = t(S.ServerAddressUseDefault),
                        onClick = {
                            editor.reset()
                            onDismiss()
                        },
                        variant = ButtonVariant.Ghost,
                        small = true,
                    )
                }
                Button(
                    text = t(S.ServerAddressTest),
                    onClick = ::testConnection,
                    variant = ButtonVariant.Quiet,
                    small = true,
                    enabled = check != ConnectionCheck.Running,
                )
                Button(
                    text = t(S.ServerAddressSave),
                    onClick = ::save,
                    variant = ButtonVariant.Accent,
                    small = true,
                )
            }
        }
    }
}

@Composable
fun ServerAddressLink(modifier: Modifier = Modifier) {
    val colors = LocalAppColors.current
    val config = LocalApiConfig.current
    val editor = LocalServerAddressEditor.current
    var open by remember { mutableStateOf(false) }

    Row(
        modifier = modifier,
        horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = t(S.ServerAddressCurrent, config.baseUrl),
            color = colors.mute,
            fontSize = 10.5.sp,
        )
        if (editor != null) {
            TextLink(text = t(S.ServerAddressChange), onClick = { open = true }, fontSize = 10.5.sp)
        }
    }

    if (open && editor != null) {
        ServerAddressDialog(
            currentBaseUrl = config.baseUrl,
            editor = editor,
            signsOut = false,
            onDismiss = { open = false },
        )
    }
}
