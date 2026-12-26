package com.wrenchbrowse.app

import android.content.Context
import java.util.Locale

/**
 * Bundled ad/tracker host blocklist (StevenBlack/hosts, MIT). Loaded once from assets into memory;
 * no filter list is ever downloaded at runtime.
 */
object Blocklist {
    @Volatile
    private var hosts: Set<String> = emptySet()

    @Volatile
    var loaded: Boolean = false
        private set

    fun load(context: Context) {
        if (loaded) return
        synchronized(this) {
            if (loaded) return
            val set = HashSet<String>(120_000)
            try {
                context.assets.open("blocklist.txt").bufferedReader().use { reader ->
                    reader.forEachLine { raw ->
                        val line = raw.trim()
                        if (line.isNotEmpty() && !line.startsWith("#")) set.add(line.lowercase(Locale.ROOT))
                    }
                }
            } catch (_: Exception) {
                // Missing blocklist: keep blocking off rather than crashing the browser.
            }
            hosts = set
            loaded = true
        }
    }

    /** Blocks the exact host and any of its parent domains (ad.doubleclick.net -> doubleclick.net). */
    fun matches(host: String, blocked: Set<String>): Boolean {
        if (host.isEmpty() || blocked.isEmpty()) return false
        var h = host.lowercase(Locale.ROOT).trimEnd('.')
        while (h.contains('.')) {
            if (h in blocked) return true
            h = h.substring(h.indexOf('.') + 1)
        }
        return false
    }

    fun isBlockedHost(host: String): Boolean = matches(host, hosts)

    fun isBlockedUrl(url: String): Boolean = matches(BrowserUtils.hostFromUrl(url), hosts)
}
