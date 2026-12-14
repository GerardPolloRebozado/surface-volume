package org.surfacevolume.surface.screens.dashboard

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.surfacevolume.surface.AuthSession
import org.surfacevolume.surface.LocalApiConfig
import org.surfacevolume.surface.LocalAppColors
import org.surfacevolume.surface.LocalServerAddressEditor
import org.surfacevolume.surface.components.AppIcon
import org.surfacevolume.surface.components.Avatar
import org.surfacevolume.surface.components.Button
import org.surfacevolume.surface.components.ButtonVariant
import org.surfacevolume.surface.components.Card
import org.surfacevolume.surface.components.Icon
import org.surfacevolume.surface.components.ListRow
import org.surfacevolume.surface.components.Page
import org.surfacevolume.surface.components.Pill
import org.surfacevolume.surface.components.PillTone
import org.surfacevolume.surface.components.SectionHeader
import org.surfacevolume.surface.components.Switch
import org.surfacevolume.surface.components.TopRule
import org.surfacevolume.surface.components.LanguagePicker
import org.surfacevolume.surface.i18n.Language
import org.surfacevolume.surface.i18n.S
import org.surfacevolume.surface.i18n.t
import org.surfacevolume.surface.screens.ServerAddressDialog

@Composable
internal fun SettingsPage(
    name: String,
    email: String,
    darkTheme: Boolean,
    onToggleTheme: () -> Unit,
    onSignOut: () -> Unit,
    onLanguageChange: (Language) -> Unit = {},
) {
    val colors = LocalAppColors.current
    val apiConfig = LocalApiConfig.current
    val serverAddressEditor = LocalServerAddressEditor.current
    var editingServerAddress by remember { mutableStateOf(false) }

    if (editingServerAddress && serverAddressEditor != null) {
        ServerAddressDialog(
            currentBaseUrl = apiConfig.baseUrl,
            editor = serverAddressEditor,
            signsOut = true,
            onDismiss = { editingServerAddress = false },
        )
    }

    Page(contentMaxWidth = 720.dp) {
        Card(contentPadding = 16.dp, contentSpacing = 14.dp) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Avatar(initials = name, size = 48.dp)
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(
                        text = name,
                        color = colors.ink,
                        fontSize = 18.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Text(text = email, color = colors.mute, fontSize = 12.5.sp)
                    AuthSession.status?.let { Pill(text = it, tone = PillTone.Accent, fontSize = 10.sp) }
                }
            }
            TopRule()
            ListRow(
                content = {
                    Text(
                        text = t(S.SettingsDarkMode),
                        color = colors.ink,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Medium,
                    )
                    Text(
                        text = t(S.SettingsDarkModeHint),
                        color = colors.mute,
                        fontSize = 11.5.sp,
                    )
                },
                trailing = {
                    Switch(
                        checked = darkTheme,
                        onCheckedChange = { onToggleTheme() },
                        label = t(S.SettingsDarkMode),
                    )
                },
            )
            if (serverAddressEditor != null) {
                ListRow(
                    content = {
                        Text(
                            text = t(S.ServerAddressTitle),
                            color = colors.ink,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Medium,
                        )
                        Text(
                            text = apiConfig.baseUrl,
                            color = colors.mute,
                            fontSize = 11.5.sp,
                        )
                    },
                    trailing = {
                        Button(
                            text = t(S.ServerAddressChange),
                            onClick = { editingServerAddress = true },
                            variant = ButtonVariant.Quiet,
                            small = true,
                        )
                    },
                )
            }
            ListRow(
                content = {
                    Text(
                        text = t(S.LanguageLabel),
                        color = colors.ink,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Medium,
                    )
                    Text(
                        text = t(S.LanguageHint),
                        color = colors.mute,
                        fontSize = 11.5.sp,
                    )
                },
                trailing = { LanguagePicker(onChange = onLanguageChange, showLabel = false) },
            )
            ListRow(
                content = {
                    Text(
                        text = t(S.SettingsSessions),
                        color = colors.ink,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Medium,
                    )
                    Text(
                        text = t(S.SettingsSessionsHint),
                        color = colors.mute,
                        fontSize = 11.5.sp,
                    )
                },
                trailing = { Icon(AppIcon.Shield, size = 16.dp, tint = colors.mute) },
            )
        }

        Card(contentPadding = 16.dp, contentSpacing = 10.dp) {
            SectionHeader(title = t(S.NavSignOut), caption = t(S.SettingsSignOutHint))
            Button(
                text = t(S.NavSignOut),
                onClick = onSignOut,
                variant = ButtonVariant.Danger,
                modifier = Modifier.widthIn(max = 180.dp),
            )
        }
    }
}
