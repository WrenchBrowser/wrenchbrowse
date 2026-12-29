package com.wrenchbrowse.app

import android.app.Application
import android.webkit.WebView

class WrenchApp : Application() {
    override fun onCreate() {
        super.onCreate()
        val process = try {
            getProcessName()
        } catch (_: Exception) {
            ""
        }
        if (BrowserUtils.isPrivateProcessName(process, packageName)) {
            // The private process gets its own WebView profile directory. This must run before any
            // WebView is created in the process, and only once per process.
            WebView.setDataDirectorySuffix(BrowserUtils.PRIVATE_WEBVIEW_DIR_SUFFIX)
        } else {
            // Fresh app launch: remove any private profile left behind by a crash or task swipe.
            try {
                PrivateData.cleanupIfIdle(this)
            } catch (_: Exception) {
            }
        }
        // Load the local appearance palette before any activity or view is created.
        try {
            AppearanceManager.refresh(this)
        } catch (_: Exception) {
        }
        // Load the bundled blocklist on a background thread so the first page is not delayed.
        Thread { Blocklist.load(this) }.start()
    }
}
