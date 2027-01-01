package com.wrenchbrowse.app

import java.io.File
import java.nio.file.Files
import java.security.SecureRandom
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

class VaultTest {
    private fun tempDir(): File = Files.createTempDirectory("wb-vault-test").toFile()

    private fun assertVaultError(messagePart: String, block: () -> Unit) {
        try {
            block()
            fail("Expected VaultException containing '$messagePart'")
        } catch (e: VaultException) {
            val msg = e.message ?: ""
            assertTrue("Expected '$messagePart' in '$msg'", msg.contains(messagePart, ignoreCase = true))
        }
    }

    @Test
    fun recoveryKeyFormatAndNormalization() {
        val key = VaultCrypto.makeRecoveryKey(SecureRandom())
        assertEquals(39, key.length)
        assertEquals(8, key.split("-").size)
        assertTrue(key.split("-").all { it.length == 4 })
        assertTrue(key.replace("-", "").all { VaultCrypto.RECOVERY_ALPHABET.contains(it) })
        assertEquals(key, VaultCrypto.normalizeRecoveryKey(key))
        assertEquals(key, VaultCrypto.normalizeRecoveryKey(key.lowercase().replace("-", " ")))
        assertEquals("", VaultCrypto.normalizeRecoveryKey("too-short"))
        assertEquals("", VaultCrypto.normalizeRecoveryKey("IIII-IIII-IIII-IIII-IIII-IIII-IIII-IIII"))
        // Two generated keys should not be identical.
        assertFalse(key == VaultCrypto.makeRecoveryKey(SecureRandom()))
        // 32 chars -> 39 with dashes 7; secret is 32 chars.
        assertEquals(32, VaultCrypto.recoverySecret(key).length)
    }

    @Test
    fun pbkdf2MatchesKnownVectorAndRejectsBadInput() {
        // RFC-style sanity: HMAC-SHA256 based PBKDF2 with 1 iteration equals HMAC(secret, salt || 0x00000001).
        val key = VaultCrypto.deriveKey("password", "salt".toByteArray(), 1)
        assertEquals(32, key.size)
        val mac = javax.crypto.Mac.getInstance("HmacSHA256")
        mac.init(javax.crypto.spec.SecretKeySpec("password".toByteArray(), "HmacSHA256"))
        val expected = mac.doFinal("salt".toByteArray() + byteArrayOf(0, 0, 0, 1))
        assertTrue(VaultCrypto.constantTimeEquals(expected, key))
        // Deterministic, different salts differ.
        val a = VaultCrypto.deriveKey("pw", byteArrayOf(1, 2, 3), 5)
        val b = VaultCrypto.deriveKey("pw", byteArrayOf(1, 2, 3), 5)
        val c = VaultCrypto.deriveKey("pw", byteArrayOf(1, 2, 4), 5)
        assertTrue(VaultCrypto.constantTimeEquals(a, b))
        assertFalse(VaultCrypto.constantTimeEquals(a, c))
        assertVaultError("format") { VaultCrypto.deriveKey("pw", byteArrayOf(1), 0) }
    }

    @Test
    fun encryptDecryptRoundTripAndTamperDetection() {
        val rng = SecureRandom()
        val key = VaultCrypto.randomBytes(32, rng)
        val plain = "secret payload".toByteArray()
        val (iv, data, tag) = VaultCrypto.encryptData(key, plain, rng)
        assertTrue(VaultCrypto.constantTimeEquals(plain, VaultCrypto.decryptData(key, iv, data, tag)))
        // Tampered tag or ciphertext fails.
        val badTag = tag.copyOf().also { it[0] = (it[0].toInt() xor 1).toByte() }
        assertVaultError("decrypt") { VaultCrypto.decryptData(key, iv, data, badTag) }
        val badData = data.copyOf().also { it[0] = (it[0].toInt() xor 1).toByte() }
        assertVaultError("decrypt") { VaultCrypto.decryptData(key, iv, badData, tag) }
        // A different slot's AAD cannot unwrap the key.
        val wrapped = VaultCrypto.wrapDataKey(key, "masterpw", "master", rng, iterations = 50)
        assertTrue(VaultCrypto.constantTimeEquals(key, VaultCrypto.unwrapDataKey(wrapped, "masterpw", "master")))
        assertVaultError("decrypt") { VaultCrypto.unwrapDataKey(wrapped, "masterpw", "recovery") }
        assertVaultError("decrypt") { VaultCrypto.unwrapDataKey(wrapped, "wrongpass", "master") }
    }

    @Test
    fun vaultLifecycleUnlockEditRecoverAndReset() {
        val dir = tempDir()
        try {
            val store = VaultStore(dir)
            assertFalse(store.exists())
            assertNull(store.read())
            assertVaultError("at least 8") { store.create("short") }

            val (created, recovery) = store.create("master-one")
            assertTrue(store.exists())
            val loaded = store.read()!!
            assertEquals(created.id, loaded.id)
            assertTrue(store.hasRecovery(loaded))

            // Wrong master password fails; empty vault loads as an empty list.
            assertVaultError("decrypt") { store.unlock(loaded, "wrong-password") }
            val key = store.unlock(loaded, "master-one")
            assertEquals(0, store.entries(loaded, key).size)

            // Save entries with tags, favorite state and history.
            val now = 1_700_000_000_000L
            val first = VaultModel.entryFromInput(
                id = "id-1",
                title = "Example",
                url = "https://example.com/login",
                username = "ada",
                password = "first-password",
                notes = "note",
                tags = listOf("Work", "#work", "bank"),
                favorite = true,
                now = now,
            )
            val second = VaultModel.entryFromInput(
                id = "id-2",
                title = "Other",
                url = "http://other.test/",
                username = "",
                password = "pw2",
                now = now + 1,
            )
            var vault = store.saveEntries(loaded, key, listOf(first, second))
            val reloaded = store.read()!!
            val entries = store.entries(reloaded, store.unlock(reloaded, "master-one"))
            assertEquals(listOf("id-1", "id-2"), entries.map { it.id })
            assertEquals(listOf("Work", "bank"), entries[0].tags)
            assertTrue(entries[0].favorite)
            assertEquals("http://other.test/", entries[1].url)

            // Editing a password keeps the old one in history.
            val edited = VaultModel.applyEdit(
                entries[0],
                title = "Example Updated",
                url = "https://example.com/login",
                username = "ada",
                password = "second-password",
                notes = "note2",
                tags = listOf("work"),
                favorite = false,
                now = now + 100,
            )
            assertEquals(listOf("first-password"), edited.history.map { it.password })
            vault = store.saveEntries(reloaded, key, listOf(edited, entries[1]))
            val afterEdit = store.entries(vault, store.unlock(vault, "master-one"))
            assertEquals("second-password", afterEdit[0].password)
            assertEquals(1, afterEdit[0].history.size)

            // Changing master preserves the recovery key and entries.
            assertVaultError("at least 8") { store.changeMaster(vault, "master-one", "short") }
            val changed = store.changeMaster(vault, "master-one", "master-two")
            assertVaultError("decrypt") { store.unlock(changed, "master-one") }
            val key2 = store.unlock(changed, "master-two")
            assertEquals("second-password", store.entries(changed, key2)[0].password)
            val recoveryKey = store.unlockWithRecovery(changed, recovery)
            assertTrue(VaultCrypto.constantTimeEquals(key2, recoveryKey))

            // Regenerating recovery invalidates the old one but keeps the master password.
            val (regenerated, recovery2) = store.regenerateRecovery(changed, "master-two")
            assertFalse(recovery == recovery2)
            assertVaultError("doesn't match") { store.unlockWithRecovery(regenerated, recovery) }
            assertNotNull(store.unlockWithRecovery(regenerated, recovery2.lowercase()))

            // Recovering with the recovery key sets a new master and a fresh recovery key.
            assertVaultError("doesn't match") { store.recover(regenerated, recovery, "master-three") }
            val (recovered, recovery3) = store.recover(regenerated, recovery2, "master-three")
            assertVaultError("decrypt") { store.unlock(recovered, "master-two") }
            val key3 = store.unlock(recovered, "master-three")
            assertEquals("second-password", store.entries(recovered, key3)[0].password)
            assertVaultError("doesn't match") { store.unlockWithRecovery(recovered, recovery2) }
            val key3b = store.unlockWithRecovery(recovered, recovery3)
            assertTrue(VaultCrypto.constantTimeEquals(key3, key3b))

            // Persistence across fresh VaultStore instances.
            val secondStore = VaultStore(dir)
            val reopened = secondStore.read()!!
            assertEquals(2, secondStore.entries(reopened, secondStore.unlock(reopened, "master-three")).size)

            // Reset deletes only the vault file.
            store.delete()
            assertFalse(store.exists())
            assertNull(store.read())
        } finally {
            dir.deleteRecursively()
        }
    }

    @Test
    fun damagedVaultFileAndDamagedEntriesAreHandled() {
        val dir = tempDir()
        try {
            val store = VaultStore(dir)
            val (vault, recovery) = store.create("master-pw")
            File(dir, VaultStore.VAULT_FILE).writeText("{not json")
            assertVaultError("damaged") { store.read() }
            File(dir, VaultStore.VAULT_FILE).writeText("""{"v":1}""")
            assertVaultError("damaged") { store.read() }
            File(dir, VaultStore.VAULT_FILE).writeText("""{"v":99}""")
            assertVaultError("Unsupported") { store.read() }

            // Craft encrypted JSON containing one broken entry plus one good entry.
            val key = store.unlock(vault, "master-pw")
            val json = """{"entries":[{"id":"bad","url":"javascript:alert(1)","password":""},{"id":"","title":"Good","url":"https://good.test/","username":"u","password":"p","tags":["x"],"history":[{"password":"old","changedAt":5}]}]}"""
            val rng = SecureRandom()
            val (iv, data, tag) = VaultCrypto.encryptData(key, json.toByteArray(Charsets.UTF_8), rng)
            store.save(vault.copy(iv = iv, data = data, tag = tag))
            val entries = store.entries(store.read()!!, key)
            assertEquals(1, entries.size)
            assertEquals("Good", entries[0].title)
            assertTrue(entries[0].id.isNotBlank())
            assertEquals("old", entries[0].history[0].password)

            // No recovery key slot -> clear error.
            val noRecovery = vault.copy(wraps = mapOf(VaultStore.SLOT_MASTER to vault.wraps.getValue(VaultStore.SLOT_MASTER)))
            assertVaultError("no recovery") { store.unlockWithRecovery(noRecovery, recovery) }
            assertVaultError("doesn't look right") { store.unlockWithRecovery(vault, "nope") }
        } finally {
            dir.deleteRecursively()
        }
    }

    @Test
    fun csvParsingAndEntryRules() {
        val rows = VaultModel.parseCsv("\uFEFFname,url,username,password,note\r\n\"Example, Inc\",https://example.com,ada,\"pa\"\"ss\",\"line1\nline2\"\r\n")
        assertEquals(2, rows.size)
        assertEquals(listOf("name", "url", "username", "password", "note"), rows[0])
        assertEquals(listOf("Example, Inc", "https://example.com", "ada", "pa\"ss", "line1\nline2"), rows[1])

        val csv = "url,username,password,name,note\n" +
            "https://example.com,ada,secret,Example,hello\n" +
            "javascript:alert(1),evil,pw,Bad,\n" +
            "https://nopass.test,user,,Missing,\n" +
            "not a url,user,pw,Bad2,\n" +
            "http://second.test/,bob,pw2,,\n"
        val res = VaultModel.importCsvEntries(csv, now = 123L)
        assertEquals(2, res.entries.size)
        assertEquals(3, res.skipped)
        assertEquals("Example", res.entries[0].title)
        assertEquals("https://example.com", res.entries[0].url)
        assertEquals("ada", res.entries[0].username)
        assertEquals("secret", res.entries[0].password)
        assertEquals("hello", res.entries[0].notes)
        assertEquals("second.test", res.entries[1].title)
        assertVaultError("no url") { VaultModel.importCsvEntries("username,password\nada,secret\n") }
        assertEquals(0, VaultModel.importCsvEntries("").entries.size)

        // Firefox-style column names are also accepted.
        val firefox = "\"url\",\"username\",\"password\",\"httpRealm\",\"formActionOrigin\"\n\"https://ff.test/\",\"u\",\"p\",\"\",\"\"\n"
        assertEquals(1, VaultModel.importCsvEntries(firefox).entries.size)

        // Entry validation and tag sanitising.
        assertVaultError("Website") { VaultModel.entryFromInput(url = "ftp://x", password = "p") }
        assertVaultError("Password is empty") { VaultModel.entryFromInput(url = "https://ok.test", password = "") }
        assertVaultError("too long") { VaultModel.entryFromInput(url = "https://ok.test", password = "p", title = "t".repeat(VaultModel.MAX_TITLE + 1)) }
        val e = VaultModel.entryFromInput(
            id = "1",
            title = "  ",
            url = "https://www.example.com/a",
            password = "p",
            tags = VaultModel.tagsFromText("#Work, work,  bank , #finance, ,x"),
            now = 10,
        )
        assertEquals("www.example.com", e.title)
        assertEquals(listOf("Work", "bank", "finance", "x"), e.tags)
        assertEquals(e.created, 10L)
        assertEquals(e.updated, 10L)
        assertEquals("example.com", VaultModel.hostKey("https://www.example.com/other"))

        // Duplicate rule: same host (www ignored), username and password.
        val same = VaultModel.entryFromInput(url = "https://example.com/other", username = "", password = "p", now = 1)
        assertTrue(VaultModel.isDuplicate(listOf(e), same))
        assertFalse(VaultModel.isDuplicate(listOf(e), same.copy(password = "different")))
        assertFalse(VaultModel.isDuplicate(listOf(e), same.copy(username = "other")))

        // Search matches title, url, username, notes and tags; favorites sort first.
        val fav = VaultModel.entryFromInput(id = "2", title = "Zeta Bank", url = "https://z.test", username = "zoe", password = "p", tags = listOf("money"), favorite = true, now = 1)
        val list = listOf(e, fav)
        assertEquals(2, VaultModel.search(list, "").size)
        assertEquals("Zeta Bank", VaultModel.search(list, "money").first().title)
        assertEquals("Zeta Bank", VaultModel.search(list, "ZETA").first().title)
        assertEquals(e.id, VaultModel.search(list, "finance").first().id)
        // Favorites come first even when alphabetically later.
        assertEquals(listOf("Zeta Bank", "www.example.com"), VaultModel.search(list, "").map { it.title })

        // History is capped and empty entries are dropped.
        val many = (1..15).map { PasswordChange("pw$it", it.toLong()) } + PasswordChange("", 99)
        assertEquals(10, VaultModel.normalizeHistory(many).size)
        assertEquals("pw6", VaultModel.normalizeHistory(many).first().password)
    }

    @Test
    fun miniJsonRoundTripAndErrors() {
        val original = linkedMapOf<String, Any?>(
            "s" to "hello \"quoted\" \\ line\nbreak \t tab \u0001",
            "n" to -42L,
            "big" to 9_000_000_000L,
            "d" to 1.5,
            "t" to true,
            "f" to false,
            "z" to null,
            "arr" to listOf(1L, "two", false, null, listOf("nested")),
            "obj" to linkedMapOf("a" to 1L, "b" to listOf(2L, 3L)),
        )
        val text = MiniJson.stringify(original)
        val parsed = MiniJson.parse(text) as Map<*, *>
        assertEquals("hello \"quoted\" \\ line\nbreak \t tab \u0001", parsed["s"])
        assertEquals(-42L, parsed["n"])
        assertEquals(9_000_000_000L, parsed["big"])
        assertEquals(1.5, parsed["d"])
        assertEquals(true, parsed["t"])
        assertEquals(false, parsed["f"])
        assertNull(parsed["z"])
        assertEquals(listOf(1L, "two", false, null, listOf("nested")), parsed["arr"])
        assertEquals(linkedMapOf("a" to 1L, "b" to listOf(2L, 3L)), parsed["obj"])
        assertEquals("null", MiniJson.stringify(null))
        assertEquals("\"\\u0001\"", MiniJson.stringify("\u0001"))
        for (bad in listOf("", "{", "[1,]", "{\"a\":}", "nul", "1 2", "\"unterminated", "{\"a\" 1}", "[1 2]", "tru")) {
            try {
                MiniJson.parse(bad)
                fail("Expected JsonException for '$bad'")
            } catch (_: MiniJson.JsonException) {
            }
        }
        // Deep nesting is rejected rather than overflowing the stack.
        val deep = "[".repeat(400) + "]".repeat(400)
        try {
            MiniJson.parse(deep)
            fail("Expected depth limit")
        } catch (_: MiniJson.JsonException) {
        }
    }
}
