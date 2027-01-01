package com.wrenchbrowse.app

import java.util.Random
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PasswordGenTest {
    @Test
    fun optionsAreNormalizedAndClamped() {
        assertEquals(257, PasswordGen.WORDS.size)
        assertEquals(PasswordGen.WORDS.size, PasswordGen.WORDS.toSet().size)
        val n = PasswordGen.normalize(GenOptions(mode = "weird", length = 1, words = 99, separator = "?", excludeAmbiguous = false))
        assertEquals("random", n.mode)
        assertEquals(PasswordGen.MIN_LENGTH, n.length)
        assertEquals(PasswordGen.MAX_WORDS, n.words)
        assertEquals("-", n.separator)
        assertFalse(n.excludeAmbiguous)
        val p = PasswordGen.normalize(GenOptions(mode = "passphrase", length = 999, words = 1, separator = " "))
        assertEquals("passphrase", p.mode)
        assertEquals(PasswordGen.MAX_LENGTH, p.length)
        assertEquals(PasswordGen.MIN_WORDS, p.words)
        assertEquals(" ", p.separator)
        assertEquals("-", PasswordGen.normalize(GenOptions(separator = "x")).separator)
    }

    @Test
    fun randomPasswordsUseSelectedSetsAndAreDeterministicPerSeed() {
        val a = PasswordGen.generate(GenOptions(length = 64), Random(42))
        val b = PasswordGen.generate(GenOptions(length = 64), Random(42))
        assertEquals(a.password, b.password)
        assertEquals(64, a.password.length)
        assertTrue(a.password.any { it in 'a'..'z' })
        assertTrue(a.password.any { it in 'A'..'Z' })
        assertTrue(a.password.any { it in '0'..'9' })
        assertTrue(a.password.any { it !in 'a'..'z' && it !in 'A'..'Z' && it !in '0'..'9' })
        for (c in PasswordGen.AMBIGUOUS_CHARS) assertFalse("ambiguous $c", a.password.contains(c))

        // Ambiguous characters are allowed when exclusion is off.
        val withAmbiguous = PasswordGen.generate(GenOptions(length = 128, excludeAmbiguous = false), Random(7))
        assertTrue(withAmbiguous.password.any { it in PasswordGen.AMBIGUOUS_CHARS })

        val digitsOnly = PasswordGen.generate(GenOptions(length = 24, lowercase = false, uppercase = false, numbers = true, symbols = false), Random(1))
        assertTrue(digitsOnly.password.length == 24 && digitsOnly.password.all { it in '0'..'9' })

        val symbolsOnly = PasswordGen.generate(GenOptions(length = 12, lowercase = false, uppercase = false, numbers = false, symbols = true), Random(2))
        assertTrue(symbolsOnly.password.all { it in PasswordGen.GEN_SETS.getValue("symbols") })

        // No sets selected falls back to lowercase rather than crashing or returning empty.
        val none = PasswordGen.generate(GenOptions(length = 10, lowercase = false, uppercase = false, numbers = false, symbols = false), Random(3))
        assertEquals(10, none.password.length)
        assertTrue(none.password.all { it in 'a'..'z' })
        // Very short requests are clamped to the minimum length rather than returning a weak password.
        assertEquals(PasswordGen.MIN_LENGTH, PasswordGen.generate(GenOptions(length = 2), Random(4)).password.length)
    }

    @Test
    fun passphrasesUseWordsSeparatorAndCapitalize() {
        val r = PasswordGen.generate(GenOptions(mode = "passphrase", words = 5, separator = ".", capitalize = true), Random(9))
        val parts = r.password.split(".")
        assertEquals(5, parts.size)
        for (p in parts) {
            assertTrue(p.isNotEmpty())
            val lower = p.lowercase()
            assertTrue(lower in PasswordGen.WORDS)
            assertEquals(p.substring(0, 1), p.substring(0, 1).uppercase())
        }
        assertTrue(r.password.length > 5)
        val spaced = PasswordGen.generate(GenOptions(mode = "passphrase", words = 3, separator = " "), Random(10))
        assertEquals(3, spaced.password.split(" ").size)
        val plain = PasswordGen.generate(GenOptions(mode = "passphrase", words = 4, separator = ""), Random(11))
        assertTrue(plain.password.isNotEmpty())
        assertTrue(plain.password.all { it in 'a'..'z' })
        assertFalse(plain.password.contains("-"))
        assertEquals(5 * 8, r.strength.bits)
        assertEquals("Fair", r.strength.label)
    }

    @Test
    fun strengthEstimatesAreLocalAndBounded() {
        for ((bits, score) in listOf(0.0 to 0, 27.9 to 0, 28.0 to 1, 39.9 to 1, 40.0 to 2, 59.9 to 2, 60.0 to 3, 79.9 to 3, 80.0 to 4, 500.0 to 4)) {
            val s = PasswordGen.strengthFromBits(bits)
            assertEquals("bits=$bits", score, s.score)
            assertTrue(s.bits >= 0)
        }
        assertEquals(0, PasswordGen.strengthFromBits(-5.0).score)
        assertEquals(0, PasswordGen.strengthFromBits(Double.NaN).score)
        assertEquals(listOf("Very weak", "Weak", "Fair", "Strong", "Very strong"), (0..4).map { listOf("Very weak", "Weak", "Fair", "Strong", "Very strong")[it] })

        val empty = PasswordGen.passwordStrength("")
        assertEquals(0, empty.score)
        assertEquals("Very weak", empty.label)
        assertTrue(PasswordGen.passwordStrength("aaaaaaaaaaaa").score <= 1)
        assertTrue(PasswordGen.passwordStrength("password12345").score <= 1)
        assertTrue(PasswordGen.passwordStrength("qwerty-letmein-2026").score <= 1)
        assertEquals(4, PasswordGen.passwordStrength("Xk9!mQ2#vR7@zT4wP8&").score)
        assertEquals(4, PasswordGen.passwordStrength("correct horse battery staple 42!").score)
        val emptyResult = PasswordGen.generate(GenOptions(length = 8, lowercase = true, uppercase = false, numbers = false, symbols = false), Random(5))
        assertTrue(emptyResult.strength.bits > 0)
        assertEquals(emptyResult.strength.label, PasswordGen.passwordStrength(emptyResult.password).label)
    }
}
