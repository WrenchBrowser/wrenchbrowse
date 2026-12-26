package com.wrenchbrowse.app

import android.app.ActivityManager
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.webkit.CookieManager
import android.webkit.WebStorage
import android.webkit.WebViewDatabase
import java.io.File

/**
 * Private browsing storage helpers.
 *
 * Private tabs run in the dedicated `:private` process with their own WebView data directory
 * (`app_webview_private`), completely separate from the regular tabs' profile. Cookies,
 * localStorage, IndexedDB, cache and HTTP auth for private tabs therefore never touch the regular
 * profile. When the private session ends everything is cleared and the private process shuts down;
 * each new private session starts with a fresh profile directory.
 */
object PrivateData {
    private val main = Handler(Looper.getMainLooper())
    private var exitToken = 0

    fun profileDir(context: Context): File =
        File(context.applicationContext.dataDir, BrowserUtils.webViewDataDirName(true))

    /** Best-effort recursive delete of the private WebView profile. */
    fun deleteProfileDir(context: Context): Boolean {
        val dir = profileDir(context)
        if (!dir.exists()) return true
        return try {
            dir.deleteRecursively()
        } catch (_: Exception) {
            false
        }
    }

    fun isPrivateProcessRunning(context: Context): Boolean {
        return try {
            val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager ?: return false
            val target = context.packageName + BrowserUtils.PRIVATE_PROCESS_SUFFIX
            am.runningAppProcesses?.any { it.processName == target } == true
        } catch (_: Exception) {
            false
        }
    }

    /** Remove a stale private profile left by a crash or task swipe, when no private process is alive. */
    fun cleanupIfIdle(context: Context) {
        if (!isPrivateProcessRunning(context)) deleteProfileDir(context)
    }

    /** Cancel a pending end-of-session cleanup because a new private session just started. */
    fun cancelPendingExit() {
        exitToken++
        main.removeCallbacksAndMessages(null)
    }

    /** Clear WebView storage for the private profile; safe to call before any WebView is created. */
    fun wipeSession(context: Context) {
        try {
            CookieManager.getInstance().removeAllCookies(null)
        } catch (_: Exception) {
        }
        try {
            WebStorage.getInstance().deleteAllData()
        } catch (_: Exception) {
        }
        try {
            val db = WebViewDatabase.getInstance(context.applicationContext)
            db.clearHttpAuthUsernamePassword()
            db.clearFormData()
            @Suppress("DEPRECATION")
            db.clearUsernamePassword()
        } catch (_: Exception) {
        }
    }

    /**
     * End-of-session wipe. Waits for cookie removal to finish, clears WebView storage and the profile
     * directory, then (when [exitProcess] is true) shuts down the private process so nothing lingers.
     */
    fun wipeAndShutdown(context: Context, exitProcess: Boolean) {
        val app = context.applicationContext
        cancelPendingExit()
        val token = exitToken
        val finish = Runnable {
            if (token != exitToken) return@Runnable
            try {
                WebStorage.getInstance().deleteAllData()
            } catch (_: Exception) {
            }
            try {
                val db = WebViewDatabase.getInstance(app)
                db.clearHttpAuthUsernamePassword()
                db.clearFormData()
                @Suppress("DEPRECATION")
                db.clearUsernamePassword()
            } catch (_: Exception) {
            }
            deleteProfileDir(app)
            if (exitProcess) {
                main.postDelayed({
                    if (token == exitToken) {
                        try {
                            android.os.Process.killProcess(android.os.Process.myPid())
                        } catch (_: Exception) {
                        }
                    }
                }, 250)
            }
        }
        try {
            val cookies = CookieManager.getInstance()
            cookies.removeAllCookies {
                if (token == exitToken) {
                    try {
                        cookies.flush()
                    } catch (_: Exception) {
                    }
                    finish.run()
                }
            }
        } catch (_: Exception) {
            finish.run()
        }
    }
}
