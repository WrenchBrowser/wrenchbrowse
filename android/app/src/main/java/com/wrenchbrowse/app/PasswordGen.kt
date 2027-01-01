package com.wrenchbrowse.app

import java.security.SecureRandom
import java.util.Locale
import java.util.Random
import kotlin.math.log2
import kotlin.math.roundToInt

data class GenOptions(
    val mode: String = "random",
    val length: Int = 20,
    val lowercase: Boolean = true,
    val uppercase: Boolean = true,
    val numbers: Boolean = true,
    val symbols: Boolean = true,
    val excludeAmbiguous: Boolean = true,
    val words: Int = 6,
    val separator: String = "-",
    val capitalize: Boolean = false,
)

data class PasswordStrength(val score: Int, val label: String, val bits: Int)

data class GenResult(val password: String, val strength: PasswordStrength, val options: GenOptions)

/**
 * Offline Generator 2.0: random passwords and diceware-style passphrases with a live strength
 * estimate. Everything runs locally with SecureRandom; nothing is sent anywhere.
 * Mirrors the desktop generator in app/vault.js.
 */
object PasswordGen {
    val GEN_SETS = linkedMapOf(
        "lowercase" to "abcdefghijklmnopqrstuvwxyz",
        "uppercase" to "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
        "numbers" to "0123456789",
        "symbols" to "!@#$%^&*()-_=+[]{};:,.?",
    )
    const val AMBIGUOUS_CHARS = "il1LI0O"
    val SEPARATORS = listOf("-", " ", ".", "_", "")
    const val MIN_LENGTH = 8
    const val MAX_LENGTH = 128
    const val MIN_WORDS = 3
    const val MAX_WORDS = 12

    /** Same 257-word list as the desktop generator. */
    val WORDS: List<String> = (
        "acorn amber apple arrow atlas attic badge baker basil beach beacon berry birch blade bloom board " +
            "boat bold bolt bonus book booth box brave bread brick bridge bright broom brush bubble bucket " +
            "bugle cabin cable cactus camel candle candy canoe canyon carbon carpet carrot castle cedar chain chalk " +
            "charm cheese cherry chess chief city clamp clay cliff clock cloud clover coast cobalt cocoa coffee " +
            "comet compass copper coral cosmos cotton cougar crane crater crayon creek crest cricket crown crystal cube " +
            "daisy dance dawn deer delta denim desert diamond dinner dock dolphin domain donut dragon drawer drift " +
            "drum dune eagle earth echo eclipse ember engine falcon feather fence fern ferry fiddle field fig " +
            "finch flame flint flower flute fog forest fossil fox frame frost galaxy garden garlic gecko gem " +
            "giant ginger glacier glade glass globe glove gold goose granite grape grass gravel green grove guitar " +
            "hammer harbor harp harvest hawk hazel helmet herb hill honey horizon horse hotel house husky ice " +
            "igloo indigo ink iris island ivory jade jaguar jar jasmine jasper jelly jewel jigsaw jungle juniper " +
            "kayak kelp kernel kettle key kite kitten kiwi knight koala ladder lagoon lake lantern leaf lemon " +
            "leopard lever lilac lily lime linen lion lizard lobster lotus lumber lunar lynx magnet mango maple " +
            "marble meadow melon metal meteor mint mirror mist moose mosaic moss movie mural mushroom music narwhal " +
            "nebula nectar needle nickel night noble north nova nutmeg oak oasis ocean olive onyx opal orange orbit " +
            "orchid otter owl oyster panda paper parcel peach pearl pebble pelican pepper piano picnic pilot pine"
        ).split(' ')

    fun normalize(o: GenOptions): GenOptions {
        val mode = if (o.mode == "passphrase") "passphrase" else "random"
        val separator = if (o.separator in SEPARATORS) o.separator else "-"
        return GenOptions(
            mode = mode,
            length = o.length.coerceIn(MIN_LENGTH, MAX_LENGTH),
            lowercase = o.lowercase,
            uppercase = o.uppercase,
            numbers = o.numbers,
            symbols = o.symbols,
            excludeAmbiguous = o.excludeAmbiguous,
            words = o.words.coerceIn(MIN_WORDS, MAX_WORDS),
            separator = separator,
            capitalize = o.capitalize,
        )
    }

    fun strengthFromBits(bits: Double): PasswordStrength {
        val b = if (bits.isNaN() || bits < 0.0) 0.0 else bits
        var score = 0
        if (b >= 28) score = 1
        if (b >= 40) score = 2
        if (b >= 60) score = 3
        if (b >= 80) score = 4
        val labels = listOf("Very weak", "Weak", "Fair", "Strong", "Very strong")
        return PasswordStrength(score, labels[score], b.roundToInt())
    }

    private val STARTS_WITH_COMMON = Regex("^(password|qwerty|letmein|welcome|admin|iloveyou|monkey|dragon)", RegexOption.IGNORE_CASE)
    private val SAME_CHAR = Regex("^(.)\\1+$")

    /** Rough offline estimate for any password (no network, no breach lookup). */
    fun passwordStrength(password: String?): PasswordStrength {
        val s = password ?: ""
        if (s.isEmpty()) return strengthFromBits(0.0)
        var pool = 0
        if (s.any { it in 'a'..'z' }) pool += 26
        if (s.any { it in 'A'..'Z' }) pool += 26
        if (s.any { it in '0'..'9' }) pool += 10
        if (s.any { it !in 'a'..'z' && it !in 'A'..'Z' && it !in '0'..'9' }) pool += 33
        var bits = s.length * log2(maxOf(2, pool).toDouble())
        val unique = s.toSet().size
        if (unique <= 3) bits *= 0.55
        else if (unique < s.length / 3) bits *= 0.78
        if (SAME_CHAR.matches(s)) bits = minOf(bits, 8.0)
        if (STARTS_WITH_COMMON.containsMatchIn(s)) bits = minOf(bits, 12.0)
        return strengthFromBits(bits)
    }

    fun generate(options: GenOptions = GenOptions(), rng: Random = SecureRandom()): GenResult {
        val o = normalize(options)
        if (o.mode == "passphrase") {
            val parts = ArrayList<String>(o.words)
            for (i in 0 until o.words) {
                var w = WORDS[rng.nextInt(WORDS.size)]
                if (o.capitalize) w = w.substring(0, 1).uppercase(Locale.ROOT) + w.substring(1)
                parts.add(w)
            }
            val password = parts.joinToString(o.separator)
            val bits = o.words * 8.0
            return GenResult(password, strengthFromBits(bits), o)
        }
        val sets = ArrayList<String>()
        if (o.lowercase) sets.add(GEN_SETS.getValue("lowercase"))
        if (o.uppercase) sets.add(GEN_SETS.getValue("uppercase"))
        if (o.numbers) sets.add(GEN_SETS.getValue("numbers"))
        if (o.symbols) sets.add(GEN_SETS.getValue("symbols"))
        val chosen = sets.map { set ->
            if (o.excludeAmbiguous) set.filter { !AMBIGUOUS_CHARS.contains(it) } else set
        }.filter { it.isNotEmpty() }
        val active = if (chosen.isEmpty()) listOf(GEN_SETS.getValue("lowercase")) else chosen
        val all = active.joinToString("")
        val chars = ArrayList<Char>(o.length)
        for (set in active) {
            if (chars.size >= o.length) break
            chars.add(set[rng.nextInt(set.length)])
        }
        while (chars.size < o.length) chars.add(all[rng.nextInt(all.length)])
        for (i in chars.size - 1 downTo 1) {
            val j = rng.nextInt(i + 1)
            val tmp = chars[i]
            chars[i] = chars[j]
            chars[j] = tmp
        }
        val bits = o.length * log2(all.length.toDouble())
        return GenResult(String(chars.toCharArray()), strengthFromBits(bits), o)
    }
}
