package com.wrenchbrowse.app

import java.security.GeneralSecurityException
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Locale
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/** A user-facing vault error whose message is safe to show in a dialog or toast. */
class VaultException(message: String) : Exception(message)

/**
 * One wrapped copy of the vault's random data key. The data key itself never changes when the
 * master password or recovery key changes; only this small wrapper is rewritten.
 */
data class WrappedKey(
    val iterations: Int,
    val salt: ByteArray,
    val iv: ByteArray,
    val tag: ByteArray,
    val data: ByteArray,
)

/**
 * Pure Kotlin crypto for the local Android password vault. It uses the same envelope design as
 * the desktop vault (a random 256-bit data key encrypts the logins and is wrapped separately by
 * the master password and by a one-time recovery key) with AES-256-GCM and a PBKDF2-HMAC-SHA256
 * key derivation that works on every Android 10+ device without native libraries.
 *
 * No Android or org.json classes are referenced here, so everything runs in plain JVM unit tests.
 */
object VaultCrypto {
    const val MIN_MASTER = 8
    const val DEFAULT_ITERATIONS = 210_000
    const val RECOVERY_CHARS = 32
    const val RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    const val KEY_BYTES = 32
    const val SALT_BYTES = 16
    const val IV_BYTES = 12
    const val TAG_BYTES = 16
    private const val TAG_BITS = 128
    private const val HMAC_BLOCK = 64

    private const val AAD_PREFIX = "wrenchbrowse-android-vault-v1"
    val AAD_DATA: ByteArray = "$AAD_PREFIX:data".toByteArray(Charsets.UTF_8)
    fun wrapAad(slot: String): ByteArray = "$AAD_PREFIX:wrap:$slot".toByteArray(Charsets.UTF_8)

    /** 160 bits of randomness from an unambiguous 32-character alphabet, shown as 8 groups of 4. */
    fun makeRecoveryKey(rng: SecureRandom = SecureRandom()): String {
        val sb = StringBuilder(RECOVERY_CHARS + 7)
        for (i in 0 until RECOVERY_CHARS) {
            if (i > 0 && i % 4 == 0) sb.append('-')
            sb.append(RECOVERY_ALPHABET[rng.nextInt(RECOVERY_ALPHABET.length)])
        }
        return sb.toString()
    }

    /** Accepts the key with any spacing, dashes or lowercase, and returns the canonical form or "". */
    fun normalizeRecoveryKey(input: String?): String {
        val s = (input ?: "").uppercase(Locale.ROOT).filter { it in 'A'..'Z' || it in '0'..'9' }
        if (s.length != RECOVERY_CHARS) return ""
        for (c in s) if (!RECOVERY_ALPHABET.contains(c)) return ""
        return s.chunked(4).joinToString("-")
    }

    fun recoverySecret(normalized: String): String = normalized.replace("-", "")

    fun randomBytes(n: Int, rng: SecureRandom = SecureRandom()): ByteArray {
        val b = ByteArray(n)
        rng.nextBytes(b)
        return b
    }

    /**
     * PBKDF2-HMAC-SHA256 (RFC 2898). Implemented directly so it behaves identically on Android
     * and in desktop JVM unit tests; HMAC keys longer than the 64-byte block size are hashed first.
     */
    fun deriveKey(secret: String, salt: ByteArray, iterations: Int): ByteArray {
        if (iterations < 1) throw VaultException("Unsupported vault format.")
        val rawKey = secret.toByteArray(Charsets.UTF_8)
        val hmacKey = if (rawKey.size > HMAC_BLOCK) MessageDigest.getInstance("SHA-256").digest(rawKey) else rawKey
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(hmacKey, "HmacSHA256"))
        val hLen = mac.macLength
        val blocks = (KEY_BYTES + hLen - 1) / hLen
        val out = ByteArray(KEY_BYTES)
        var offset = 0
        for (block in 1..blocks) {
            mac.reset()
            mac.update(salt)
            mac.update(byteArrayOf((block ushr 24).toByte(), (block ushr 16).toByte(), (block ushr 8).toByte(), block.toByte()))
            var u = mac.doFinal()
            val t = u.copyOf()
            for (i in 1 until iterations) {
                mac.reset()
                u = mac.doFinal(u)
                for (j in t.indices) t[j] = (t[j].toInt() xor u[j].toInt()).toByte()
            }
            val take = minOf(hLen, KEY_BYTES - offset)
            System.arraycopy(t, 0, out, offset, take)
            offset += take
        }
        if (hmacKey !== rawKey) hmacKey.fill(0)
        return out
    }

    private fun encryptRaw(key: ByteArray, iv: ByteArray, plaintext: ByteArray, aad: ByteArray): Pair<ByteArray, ByteArray> {
        return try {
            val c = Cipher.getInstance("AES/GCM/NoPadding")
            c.init(Cipher.ENCRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(TAG_BITS, iv))
            c.updateAAD(aad)
            val combined = c.doFinal(plaintext)
            val split = combined.size - TAG_BYTES
            combined.copyOfRange(0, split) to combined.copyOfRange(split, combined.size)
        } catch (e: GeneralSecurityException) {
            throw VaultException("Could not encrypt the vault.")
        }
    }

    private fun decryptRaw(key: ByteArray, iv: ByteArray, data: ByteArray, tag: ByteArray, aad: ByteArray): ByteArray {
        return try {
            val c = Cipher.getInstance("AES/GCM/NoPadding")
            c.init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(TAG_BITS, iv))
            c.updateAAD(aad)
            val combined = ByteArray(data.size + tag.size)
            System.arraycopy(data, 0, combined, 0, data.size)
            System.arraycopy(tag, 0, combined, data.size, tag.size)
            c.doFinal(combined)
        } catch (e: GeneralSecurityException) {
            throw VaultException("Could not decrypt the vault. Check the password or key and try again.")
        }
    }

    fun encryptData(dataKey: ByteArray, plaintext: ByteArray, rng: SecureRandom = SecureRandom()): Triple<ByteArray, ByteArray, ByteArray> {
        val iv = randomBytes(IV_BYTES, rng)
        val (data, tag) = encryptRaw(dataKey, iv, plaintext, AAD_DATA)
        return Triple(iv, data, tag)
    }

    fun decryptData(dataKey: ByteArray, iv: ByteArray, data: ByteArray, tag: ByteArray): ByteArray =
        decryptRaw(dataKey, iv, data, tag, AAD_DATA)

    /** Wraps [dataKey] with a fresh salt derived from [secret] for the given slot ("master" or "recovery"). */
    fun wrapDataKey(
        dataKey: ByteArray,
        secret: String,
        slot: String,
        rng: SecureRandom = SecureRandom(),
        iterations: Int = DEFAULT_ITERATIONS,
    ): WrappedKey {
        val salt = randomBytes(SALT_BYTES, rng)
        val wrapKey = deriveKey(secret, salt, iterations)
        try {
            val iv = randomBytes(IV_BYTES, rng)
            val (data, tag) = encryptRaw(wrapKey, iv, dataKey, wrapAad(slot))
            return WrappedKey(iterations, salt, iv, tag, data)
        } finally {
            wrapKey.fill(0)
        }
    }

    fun unwrapDataKey(wrap: WrappedKey, secret: String, slot: String): ByteArray {
        if (wrap.iterations < 1 || wrap.salt.isEmpty() || wrap.iv.size != IV_BYTES || wrap.tag.size != TAG_BYTES) {
            throw VaultException("Unsupported vault format.")
        }
        val wrapKey = deriveKey(secret, wrap.salt, wrap.iterations)
        try {
            val raw = decryptRaw(wrapKey, wrap.iv, wrap.data, wrap.tag, wrapAad(slot))
            if (raw.size != KEY_BYTES) throw VaultException("Unsupported vault format.")
            return raw
        } finally {
            wrapKey.fill(0)
        }
    }

    fun constantTimeEquals(a: ByteArray, b: ByteArray): Boolean = MessageDigest.isEqual(a, b)
}
