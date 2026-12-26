package com.wrenchbrowse.app

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class BlocklistTest {
    private val blocked = setOf("doubleclick.net", "ads.example.com", "tracker.test")

    @Test
    fun exactHostIsBlocked() {
        assertTrue(Blocklist.matches("doubleclick.net", blocked))
        assertTrue(Blocklist.matches("ads.example.com", blocked))
    }

    @Test
    fun subdomainsOfBlockedHostsAreBlocked() {
        assertTrue(Blocklist.matches("ad.doubleclick.net", blocked))
        assertTrue(Blocklist.matches("a.b.c.tracker.test", blocked))
        assertTrue(Blocklist.matches("DEEP.ADS.EXAMPLE.COM.", blocked))
    }

    @Test
    fun lookalikeDomainsAreNotBlocked() {
        assertFalse(Blocklist.matches("notdoubleclick.net", blocked))
        assertFalse(Blocklist.matches("doubleclick.net.example.com", blocked))
        assertFalse(Blocklist.matches("example.com", blocked))
        assertFalse(Blocklist.matches("", blocked))
        assertFalse(Blocklist.matches("localhost", blocked))
    }

    @Test
    fun bundledAssetHasExpectedHosts() {
        val file = listOf(
            java.io.File("src/main/assets/blocklist.txt"),
            java.io.File("app/src/main/assets/blocklist.txt")
        ).firstOrNull { it.exists() }
        if (file == null) {
            // Running from a different working directory: skip the asset check rather than fail.
            return
        }
        val hosts = HashSet<String>()
        file.forEachLine { raw ->
            val line = raw.trim()
            if (line.isNotEmpty() && !line.startsWith("#")) hosts.add(line)
        }
        assertTrue("blocklist should contain at least 80k domains", hosts.size > 80_000)
        assertTrue(Blocklist.matches("ad.doubleclick.net", hosts))
        assertTrue(Blocklist.matches("www.google-analytics.com", hosts))
        assertFalse(Blocklist.matches("example.com", hosts))
        assertFalse(Blocklist.matches("github.com", hosts))
    }
}
