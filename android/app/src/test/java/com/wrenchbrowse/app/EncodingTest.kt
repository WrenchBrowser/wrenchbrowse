package com.wrenchbrowse.app

import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * Guards against double-encoded UTF-8 ("mojibake") slipping into Kotlin sources or resources.
 * This caught the v1.8.1 Support screen showing garbled symbols instead of the coin glyphs after
 * an editor round-trip.
 */
class EncodingTest {
    // Written as escapes so this test file never contains the bad sequences it looks for.
    private val badSequences = listOf(
        "\uFFFD",
        "\u00E2\u20AC",
        "\u00E2\u201A",
        "\u00E2\u02DC",
        "\u00C3",
        "\u00C2\u00B7",
        "\u00C5",
        "\u00CE\u017E",
        "\u00F0\u0178"
    )

    private fun mainSourceDir(): File {
        val roots = listOf(File("src/main"), File("app/src/main"), File("android/app/src/main"))
        val dir = roots.firstOrNull { it.isDirectory }
        assertTrue("could not locate Android sources from ${File(".").absolutePath}", dir != null)
        return dir!!
    }

    @Test
    fun sourcesAndResourcesContainNoMojibake() {
        val files = mainSourceDir().walkTopDown()
            .filter { it.isFile && (it.extension == "kt" || it.extension == "xml") }
            .toList()
        assertTrue("expected to scan Android sources, found ${files.size}", files.size > 10)
        for (file in files) {
            val text = file.readText(Charsets.UTF_8)
            for (bad in badSequences) {
                assertTrue("Suspicious mojibake in ${file.path}", !text.contains(bad))
            }
        }
    }

    @Test
    fun supportCoinSymbolsAreRealCurrencyGlyphs() {
        val support = File(mainSourceDir(), "java/com/wrenchbrowse/app/SupportActivity.kt")
        assertTrue("SupportActivity.kt not found at ${support.path}", support.isFile)
        val text = support.readText(Charsets.UTF_8)
        assertTrue("Bitcoin glyph missing from SupportActivity.kt", text.contains("\"btc\" -> \"\u20BF\""))
        assertTrue("Litecoin glyph missing from SupportActivity.kt", text.contains("\"ltc\" -> \"\u0141\""))
        assertTrue("Ethereum glyph missing from SupportActivity.kt", text.contains("\"eth\" -> \"\u039E\""))
    }
}
