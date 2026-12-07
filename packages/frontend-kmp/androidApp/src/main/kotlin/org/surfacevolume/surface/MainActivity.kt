package org.surfacevolume.surface

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.Composable
import androidx.compose.ui.tooling.preview.Preview

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        AndroidContextHolder.init(application)
        handleOidcIntent(intent)

        setContent {
            App(ApiConfig(BuildConfig.API_BASE_URL))
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleOidcIntent(intent)
    }

    private fun handleOidcIntent(intent: Intent) {
        val data = intent.data ?: return
        val expected = Uri.parse(OIDC_REDIRECT_URI)
        if (data.scheme != expected.scheme || data.host != expected.host || data.path != expected.path) return
        val code = data.getQueryParameter("code") ?: return
        val state = data.getQueryParameter("state") ?: return
        AuthSession.receiveOidcCallback(code, state)
    }
}

@Preview
@Composable
fun AppAndroidPreview() {
    App(ApiConfig("http://localhost:8080"))
}
