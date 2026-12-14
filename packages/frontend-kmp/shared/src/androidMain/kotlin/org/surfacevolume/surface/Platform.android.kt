package org.surfacevolume.surface

import android.app.Application
import android.content.Intent
import android.net.Uri
import android.os.Build

object AndroidContextHolder {
    var application: Application? = null
        private set

    fun init(application: Application) {
        this.application = application
    }
}

class AndroidPlatform : Platform {
    override val name: String = "Android ${Build.VERSION.SDK_INT}"
}

actual fun getPlatform(): Platform = AndroidPlatform()

actual fun openExternalUrl(url: String) {
    val context = AndroidContextHolder.application ?: return
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    context.startActivity(intent)
}
