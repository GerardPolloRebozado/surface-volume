package org.surfacevolume.surface

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.ui.tooling.preview.Preview

class MainActivity : ComponentActivity() {
    private val localNetworkPermission =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) {}

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        AndroidContextHolder.init(application)
        handleOidcIntent(intent)
        requestLocalNetworkAccess()

        setContent {
            App(ApiConfig(BuildConfig.API_BASE_URL))
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleOidcIntent(intent)
    }

    private fun requestLocalNetworkAccess() {
        if (Build.VERSION.SDK_INT < LOCAL_NETWORK_PERMISSION_SDK) return
        val permission = Manifest.permission.ACCESS_LOCAL_NETWORK
        if (checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED) return
        localNetworkPermission.launch(permission)
    }

    private fun handleOidcIntent(intent: Intent) {
        val data = intent.data ?: return
        val expected = Uri.parse(OIDC_REDIRECT_URI)
        if (data.scheme == expected.scheme && data.host == expected.host && data.path == expected.path) {
            val code = data.getQueryParameter("code") ?: return
            val state = data.getQueryParameter("state") ?: return
            AuthSession.receiveOidcCallback(code, state)
            return
        }
        if (data.scheme == "surfacevolume" && data.host == "connections" && data.path == "/callback") {
            val app = data.getQueryParameter("app") ?: return
            val status = data.getQueryParameter("status") ?: return
            AuthSession.receiveConnectionCallback(app, status, data.getQueryParameter("reason"))
        }
    }
}

private const val LOCAL_NETWORK_PERMISSION_SDK = 37

@Preview
@Composable
fun AppAndroidPreview() {
    App(ApiConfig("http://localhost:8080"))
}
