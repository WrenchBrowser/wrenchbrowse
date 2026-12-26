package com.wrenchbrowse.app

import android.os.Bundle

/**
 * Private browsing window. Runs in its own `:private` process (see AndroidManifest.xml) whose
 * WebView data directory is set by [WrenchApp]. Multiple private tabs live here, completely
 * isolated from regular tabs: no history, no suggestions, no saved zoom, no remembered closed
 * tabs. Closing the last private tab, "Close all private tabs", or backing out ends the session:
 * cookies, site data, cache and HTTP auth are cleared and the process exits.
 */
class PrivateActivity : BrowserActivity() {
    override val privateMode: Boolean get() = true

    override fun onCreate(savedInstanceState: Bundle?) {
        // A new private session always starts clean, even if it reuses a process that is still
        // finishing the previous session's exit.
        PrivateData.cancelPendingExit()
        PrivateData.wipeSession(this)
        super.onCreate(savedInstanceState)
    }

    override fun onDestroy() {
        val exiting = isFinishing
        super.onDestroy()
        PrivateData.wipeAndShutdown(applicationContext, exitProcess = exiting)
    }
}
