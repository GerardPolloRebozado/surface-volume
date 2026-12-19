package org.surfacevolume.surface

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import org.surfacevolume.surface.i18n.Language
import org.surfacevolume.surface.i18n.LocalLanguage
import org.surfacevolume.surface.i18n.readStoredLanguage
import org.surfacevolume.surface.i18n.storeLanguage
import org.surfacevolume.surface.i18n.systemLanguageCode
import org.surfacevolume.surface.screens.LoginScreen
import org.surfacevolume.surface.screens.RegisterScreen
import org.surfacevolume.surface.screens.dashboard.DashboardScreen

@Composable
fun App(config: ApiConfig) {
    var signedInEmail by remember { mutableStateOf<String?>(null) }
    var showRegister by remember { mutableStateOf(false) }
    val systemDark = isSystemInDarkTheme()
    var darkTheme by remember { mutableStateOf(systemDark) }
    var language by remember { mutableStateOf(Language.resolve(readStoredLanguage(), systemLanguageCode())) }
    val changeLanguage: (Language) -> Unit = {
        language = it
        storeLanguage(it.code)
    }

    val serverAddressStore = remember(config.baseUrl) {
        ServerAddressStore(platformSettingsStorage(), config.baseUrl)
    }
    var activeConfig by remember(serverAddressStore) {
        mutableStateOf(ApiConfig(serverAddressStore.current()))
    }
    val serverAddressEditor = remember(serverAddressStore) {
        fun applyServerAddress() {
            val next = serverAddressStore.current()
            if (next == activeConfig.baseUrl) return
            AuthSession.clear()
            signedInEmail = null
            activeConfig = ApiConfig(next)
        }
        ServerAddressEditor(
            defaultBaseUrl = serverAddressStore.defaultBaseUrl,
            save = { input -> serverAddressStore.save(input).onSuccess { applyServerAddress() } },
            reset = {
                serverAddressStore.reset()
                applyServerAddress()
            },
        )
    }

    CompositionLocalProvider(
        LocalApiConfig provides activeConfig,
        LocalServerAddressEditor provides serverAddressEditor,
        LocalLanguage provides language,
    ) {
        AppTheme(darkTheme = darkTheme) {
            val email = signedInEmail
            if (email == null) {
                if (showRegister) {
                    RegisterScreen(
                        onBack = { showRegister = false },
                        onRegistered = { signedInEmail = it },
                        onLanguageChange = changeLanguage,
                    )
                } else {
                    LoginScreen(
                        onSignIn = { signedInEmail = it },
                        onCreateAccount = { showRegister = true },
                        onLanguageChange = changeLanguage,
                    )
                }
            } else {
                DashboardScreen(
                    email = email,
                    darkTheme = darkTheme,
                    onToggleTheme = { darkTheme = !darkTheme },
                    onLanguageChange = changeLanguage,
                    onSignOut = { signedInEmail = null },
                )
            }
        }
    }
}
