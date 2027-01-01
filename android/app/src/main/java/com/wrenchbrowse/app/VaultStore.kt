package com.wrenchbrowse.app

import java.io.File
import java.nio.file.AtomicMoveNotSupportedException
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.security.SecureRandom
import java.util.Base64
import java.util.UUID

/**
 * Local encrypted vault persistence in `filesDir/vault.json`.
 *
 * The file stores one random data key wrapped separately by the master password and the
 * recovery key (envelope encryption). The logins themselves are encrypted once with AES-256-GCM
 * under the data key. Only [File] and JDK APIs are used, so the whole store runs in plain JVM
 * unit tests with a temporary directory.
 */
class VaultStore(directory: File) {
    companion object {
        const val VAULT_FILE = "vault.json"
        const val SLOT_MASTER = "master"
        const val SLOT_RECOVERY = "recovery"
        const val FILE_VERSION = 1
        const val MIN_MASTER = VaultCrypto.MIN_MASTER
    }

    private val dir = directory
    private val file = File(directory, VAULT_FILE)
    private val tmp = File(directory, "$VAULT_FILE.tmp")

    data class VaultFile(
        val id: String,
        val wraps: Map<String, WrappedKey>,
        val iv: ByteArray,
        val data: ByteArray,
        val tag: ByteArray,
    )

    fun exists(): Boolean = file.isFile

    /** Reads and parses the vault file. Returns null when no vault has been created yet. */
    fun read(): VaultFile? {
        if (!file.isFile) return null
        val text = try {
            file.readText(Charsets.UTF_8)
        } catch (_: Exception) {
            throw VaultException("Could not read the vault file.")
        }
        val root = try {
            MiniJson.parse(text) as? Map<*, *>
        } catch (_: Exception) {
            null
        } ?: throw VaultException("Vault file is damaged.")
        if ((root["v"] as? Number)?.toInt() != FILE_VERSION) throw VaultException("Unsupported vault format.")
        val wrapsRaw = root["wraps"] as? Map<*, *> ?: throw VaultException("Vault file is damaged.")
        val wraps = LinkedHashMap<String, WrappedKey>()
        for ((k, v) in wrapsRaw) {
            if (k !is String) continue
            val m = v as? Map<*, *> ?: throw VaultException("Vault file is damaged.")
            wraps[k] = parseWrap(m)
        }
        if (!wraps.containsKey(SLOT_MASTER)) throw VaultException("Vault file is damaged.")
        return VaultFile(
            id = root["id"] as? String ?: "",
            wraps = wraps,
            iv = b64(root["iv"] as? String),
            data = b64(root["data"] as? String),
            tag = b64(root["tag"] as? String),
        )
    }

    fun save(vault: VaultFile) {
        if (!dir.isDirectory && !dir.mkdirs()) throw VaultException("Could not save the vault.")
        val wraps = LinkedHashMap<String, Any?>()
        for ((k, w) in vault.wraps) {
            wraps[k] = linkedMapOf<String, Any?>(
                "iterations" to w.iterations,
                "salt" to b64e(w.salt),
                "iv" to b64e(w.iv),
                "tag" to b64e(w.tag),
                "data" to b64e(w.data),
            )
        }
        val text = MiniJson.stringify(
            linkedMapOf<String, Any?>(
                "v" to FILE_VERSION,
                "id" to vault.id,
                "wraps" to wraps,
                "iv" to b64e(vault.iv),
                "tag" to b64e(vault.tag),
                "data" to b64e(vault.data),
            )
        )
        try {
            tmp.writeText(text, Charsets.UTF_8)
            try {
                Files.move(tmp.toPath(), file.toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE)
            } catch (_: AtomicMoveNotSupportedException) {
                Files.move(tmp.toPath(), file.toPath(), StandardCopyOption.REPLACE_EXISTING)
            } catch (_: Exception) {
                Files.move(tmp.toPath(), file.toPath(), StandardCopyOption.REPLACE_EXISTING)
            }
        } catch (_: Exception) {
            tmp.delete()
            throw VaultException("Could not save the vault.")
        }
    }

    /** Deletes only the vault file. Bookmarks, history and settings are never touched. */
    fun delete() {
        try {
            file.delete()
            tmp.delete()
        } catch (_: Exception) {
        }
    }

    fun hasRecovery(vault: VaultFile): Boolean = vault.wraps.containsKey(SLOT_RECOVERY)

    /** Creates a new empty vault and returns it plus the one-time recovery key (8 groups of 4). */
    fun create(master: String, rng: SecureRandom = SecureRandom()): Pair<VaultFile, String> {
        if (master.length < MIN_MASTER) {
            throw VaultException("Master password must be at least $MIN_MASTER characters.")
        }
        val dataKey = VaultCrypto.randomBytes(VaultCrypto.KEY_BYTES, rng)
        try {
            val recovery = VaultCrypto.makeRecoveryKey(rng)
            val masterWrap = VaultCrypto.wrapDataKey(dataKey, master, SLOT_MASTER, rng)
            val recoveryWrap = VaultCrypto.wrapDataKey(dataKey, VaultCrypto.recoverySecret(recovery), SLOT_RECOVERY, rng)
            val empty = MiniJson.stringify(linkedMapOf<String, Any?>("entries" to emptyList<Any>())).toByteArray(Charsets.UTF_8)
            val (iv, data, tag) = VaultCrypto.encryptData(dataKey, empty, rng)
            val vault = VaultFile(
                id = UUID.randomUUID().toString(),
                wraps = linkedMapOf(SLOT_MASTER to masterWrap, SLOT_RECOVERY to recoveryWrap),
                iv = iv,
                data = data,
                tag = tag,
            )
            save(vault)
            return vault to recovery
        } finally {
            dataKey.fill(0)
        }
    }

    /** Unwraps the vault data key. [secret] is the master password for \"master\" or the stripped recovery secret for \"recovery\". */
    fun unlock(vault: VaultFile, secret: String, slot: String = SLOT_MASTER): ByteArray {
        val wrap = vault.wraps[slot] ?: throw VaultException(
            if (slot == SLOT_RECOVERY) "This vault has no recovery key." else "Vault file is damaged."
        )
        return VaultCrypto.unwrapDataKey(wrap, secret, slot)
    }

    fun unlockWithRecovery(vault: VaultFile, recoveryInput: String): ByteArray {
        val norm = VaultCrypto.normalizeRecoveryKey(recoveryInput)
        if (norm.isEmpty()) throw VaultException("That recovery key doesn't look right.")
        if (!vault.wraps.containsKey(SLOT_RECOVERY)) throw VaultException("This vault has no recovery key.")
        val key = try {
            unlock(vault, VaultCrypto.recoverySecret(norm), SLOT_RECOVERY)
        } catch (_: VaultException) {
            throw VaultException("That recovery key doesn't match this vault.")
        }
        return key
    }

    fun entries(vault: VaultFile, dataKey: ByteArray): List<VaultEntry> {
        val plain = VaultCrypto.decryptData(dataKey, vault.iv, vault.data, vault.tag)
        val root = try {
            MiniJson.parse(String(plain, Charsets.UTF_8)) as? Map<*, *>
        } catch (_: Exception) {
            null
        } ?: throw VaultException("Vault file is damaged.")
        val arr = root["entries"] as? List<*> ?: throw VaultException("Vault file is damaged.")
        val out = ArrayList<VaultEntry>()
        for (item in arr) {
            if (out.size >= VaultModel.MAX_ENTRIES) break
            val m = item as? Map<*, *> ?: continue
            try {
                val tags = (m["tags"] as? List<*>)?.mapNotNull { it as? String } ?: emptyList()
                val history = ArrayList<PasswordChange>()
                (m["history"] as? List<*>)?.forEach { h ->
                    val hm = h as? Map<*, *> ?: return@forEach
                    val pw = hm["password"] as? String ?: return@forEach
                    val at = (hm["changedAt"] as? Number)?.toLong() ?: 0L
                    history.add(PasswordChange(pw, at))
                }
                val created = (m["created"] as? Number)?.toLong() ?: 0L
                val updated = (m["updated"] as? Number)?.toLong() ?: created
                val entry = VaultModel.entryFromInput(
                    id = (m["id"] as? String).orEmpty(),
                    title = (m["title"] as? String).orEmpty(),
                    url = (m["url"] as? String).orEmpty(),
                    username = (m["username"] as? String).orEmpty(),
                    password = (m["password"] as? String).orEmpty(),
                    notes = (m["notes"] as? String).orEmpty(),
                    tags = tags,
                    favorite = m["favorite"] as? Boolean ?: false,
                    created = created,
                    updated = updated,
                    history = history,
                    now = updated,
                )
                out.add(if (entry.id.isBlank()) entry.copy(id = UUID.randomUUID().toString()) else entry)
            } catch (_: VaultException) {
                // Skip a damaged entry rather than losing the rest of the vault.
            }
        }
        return out
    }

    fun saveEntries(
        vault: VaultFile,
        dataKey: ByteArray,
        entries: List<VaultEntry>,
        rng: SecureRandom = SecureRandom(),
    ): VaultFile {
        val list = entries.take(VaultModel.MAX_ENTRIES).map { e ->
            linkedMapOf<String, Any?>(
                "id" to e.id,
                "title" to e.title,
                "url" to e.url,
                "username" to e.username,
                "password" to e.password,
                "notes" to e.notes,
                "tags" to e.tags,
                "favorite" to e.favorite,
                "created" to e.created,
                "updated" to e.updated,
                "history" to e.history.map { linkedMapOf<String, Any?>("password" to it.password, "changedAt" to it.changedAt) },
            )
        }
        val json = MiniJson.stringify(linkedMapOf<String, Any?>("entries" to list))
        val (iv, data, tag) = VaultCrypto.encryptData(dataKey, json.toByteArray(Charsets.UTF_8), rng)
        val updated = vault.copy(iv = iv, data = data, tag = tag)
        save(updated)
        return updated
    }

    /** Rewraps the data key with a new master password; the existing recovery key stays valid. */
    fun changeMaster(
        vault: VaultFile,
        currentMaster: String,
        newMaster: String,
        rng: SecureRandom = SecureRandom(),
    ): VaultFile {
        if (newMaster.length < MIN_MASTER) {
            throw VaultException("New master password must be at least $MIN_MASTER characters.")
        }
        val dataKey = unlock(vault, currentMaster, SLOT_MASTER)
        try {
            val wrap = VaultCrypto.wrapDataKey(dataKey, newMaster, SLOT_MASTER, rng)
            val wraps = LinkedHashMap(vault.wraps)
            wraps[SLOT_MASTER] = wrap
            val updated = vault.copy(wraps = wraps)
            save(updated)
            return updated
        } finally {
            dataKey.fill(0)
        }
    }

    /** Recovers with a recovery key, sets a new master password and issues a fresh recovery key. */
    fun recover(
        vault: VaultFile,
        recoveryInput: String,
        newMaster: String,
        rng: SecureRandom = SecureRandom(),
    ): Pair<VaultFile, String> {
        if (newMaster.length < MIN_MASTER) {
            throw VaultException("New master password must be at least $MIN_MASTER characters.")
        }
        val dataKey = unlockWithRecovery(vault, recoveryInput)
        try {
            val fresh = VaultCrypto.makeRecoveryKey(rng)
            val wraps = LinkedHashMap(vault.wraps)
            wraps[SLOT_MASTER] = VaultCrypto.wrapDataKey(dataKey, newMaster, SLOT_MASTER, rng)
            wraps[SLOT_RECOVERY] = VaultCrypto.wrapDataKey(dataKey, VaultCrypto.recoverySecret(fresh), SLOT_RECOVERY, rng)
            val updated = vault.copy(wraps = wraps)
            save(updated)
            return updated to fresh
        } finally {
            dataKey.fill(0)
        }
    }

    /** Replaces the recovery key (the old one stops working) after confirming the master password. */
    fun regenerateRecovery(
        vault: VaultFile,
        master: String,
        rng: SecureRandom = SecureRandom(),
    ): Pair<VaultFile, String> {
        val dataKey = unlock(vault, master, SLOT_MASTER)
        try {
            return regenerateRecoveryWithKey(vault, dataKey, rng)
        } finally {
            dataKey.fill(0)
        }
    }

    /** Replaces the recovery key using an already-unlocked data key (the vault must be unlocked). */
    fun regenerateRecoveryWithKey(
        vault: VaultFile,
        dataKey: ByteArray,
        rng: SecureRandom = SecureRandom(),
    ): Pair<VaultFile, String> {
        if (dataKey.size != VaultCrypto.KEY_BYTES) throw VaultException("Vault is locked.")
        val fresh = VaultCrypto.makeRecoveryKey(rng)
        val wraps = LinkedHashMap(vault.wraps)
        wraps[SLOT_RECOVERY] = VaultCrypto.wrapDataKey(dataKey, VaultCrypto.recoverySecret(fresh), SLOT_RECOVERY, rng)
        val updated = vault.copy(wraps = wraps)
        save(updated)
        return updated to fresh
    }

    private fun parseWrap(m: Map<*, *>): WrappedKey {
        val iterations = (m["iterations"] as? Number)?.toInt() ?: throw VaultException("Vault file is damaged.")
        val salt = b64(m["salt"] as? String)
        val iv = b64(m["iv"] as? String)
        val tag = b64(m["tag"] as? String)
        val data = b64(m["data"] as? String)
        return WrappedKey(iterations, salt, iv, tag, data)
    }

    private fun b64(s: String?): ByteArray {
        if (s == null) throw VaultException("Vault file is damaged.")
        return try {
            Base64.getDecoder().decode(s)
        } catch (_: Exception) {
            throw VaultException("Vault file is damaged.")
        }
    }

    private fun b64e(b: ByteArray): String = Base64.getEncoder().encodeToString(b)
}
