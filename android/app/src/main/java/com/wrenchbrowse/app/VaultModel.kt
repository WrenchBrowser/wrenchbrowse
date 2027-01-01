package com.wrenchbrowse.app

import java.util.Locale

data class PasswordChange(val password: String, val changedAt: Long)

data class VaultEntry(
    val id: String,
    val title: String,
    val url: String,
    val username: String,
    val password: String,
    val notes: String = "",
    val tags: List<String> = emptyList(),
    val favorite: Boolean = false,
    val created: Long = 0L,
    val updated: Long = 0L,
    val history: List<PasswordChange> = emptyList(),
)

data class CsvImportResult(val entries: List<VaultEntry>, val skipped: Int)

/**
 * Pure Kotlin rules for vault entries, tags, CSV import, duplicate detection and search.
 * Mirrors app/vault.js on desktop (same column names, limits and validation) without Android APIs.
 */
object VaultModel {
    const val MAX_ENTRIES = 5000
    const val MAX_TITLE = 200
    const val MAX_URL = 2048
    const val MAX_USERNAME = 256
    const val MAX_PASSWORD = 1024
    const val MAX_NOTES = 4000
    const val MAX_TAGS = 12
    const val MAX_TAG_LEN = 32
    const val MAX_HISTORY = 10

    private val CONTROL = Regex("[\\u0000-\\u001F\\u007F]")
    private val TABS = setOf("url", "login_uri", "origin")
    private val USERS = setOf("username", "login_username", "user")
    private val PASSES = setOf("password", "login_password")
    private val NAMES = setOf("name", "title")
    private val NOTES = setOf("note", "notes")

    fun isHttpUrl(url: String): Boolean {
        val s = url.trim()
        return BrowserUtils.isWebUrl(s) && BrowserUtils.hostFromUrl(s).isNotEmpty() && s.none { it.isWhitespace() }
    }

    fun normalizeTags(raw: List<String>): List<String> {
        val out = ArrayList<String>()
        val seen = HashSet<String>()
        for (item in raw) {
            val tag = CONTROL.replace(item, "").trim().removePrefix("#").take(MAX_TAG_LEN)
            if (tag.isEmpty()) continue
            val key = tag.lowercase(Locale.ROOT)
            if (!seen.add(key)) continue
            out.add(tag)
            if (out.size >= MAX_TAGS) break
        }
        return out
    }

    fun tagsFromText(text: String?): List<String> = normalizeTags((text ?: "").split(','))

    fun normalizeHistory(raw: List<PasswordChange>): List<PasswordChange> =
        raw.filter { it.password.isNotEmpty() && it.password.length <= MAX_PASSWORD }.takeLast(MAX_HISTORY)

    /** Validates raw fields and returns a clean entry, throwing [VaultException] with a readable message. */
    fun entryFromInput(
        id: String = "",
        title: String = "",
        url: String = "",
        username: String = "",
        password: String = "",
        notes: String = "",
        tags: List<String> = emptyList(),
        favorite: Boolean = false,
        created: Long = 0L,
        updated: Long = 0L,
        history: List<PasswordChange> = emptyList(),
        now: Long = System.currentTimeMillis(),
    ): VaultEntry {
        val cleanUrl = url.trim()
        if (!isHttpUrl(cleanUrl)) throw VaultException("Website must be a full http:// or https:// address.")
        if (cleanUrl.length > MAX_URL) throw VaultException("Website is too long.")
        if (username.length > MAX_USERNAME) throw VaultException("Username is too long.")
        if (password.isEmpty()) throw VaultException("Password is empty.")
        if (password.length > MAX_PASSWORD) throw VaultException("Password is too long.")
        if (notes.length > MAX_NOTES) throw VaultException("Notes are too long.")
        if (title.length > MAX_TITLE) throw VaultException("Title is too long.")
        val host = BrowserUtils.hostFromUrl(cleanUrl)
        val cleanTitle = title.trim().ifEmpty { host }
        return VaultEntry(
            id = id,
            title = cleanTitle.take(MAX_TITLE),
            url = cleanUrl,
            username = username,
            password = password,
            notes = notes,
            tags = normalizeTags(tags),
            favorite = favorite,
            created = if (created > 0L) created else now,
            updated = if (updated > 0L) updated else now,
            history = normalizeHistory(history),
        )
    }

    /** Applies an edit, keeping the old password in history when the password changes. */
    fun applyEdit(
        existing: VaultEntry,
        title: String,
        url: String,
        username: String,
        password: String,
        notes: String,
        tags: List<String>,
        favorite: Boolean,
        now: Long = System.currentTimeMillis(),
    ): VaultEntry {
        val history = if (password != existing.password && existing.password.isNotEmpty()) {
            normalizeHistory(existing.history + PasswordChange(existing.password, now))
        } else {
            existing.history
        }
        return entryFromInput(
            id = existing.id,
            title = title,
            url = url,
            username = username,
            password = password,
            notes = notes,
            tags = tags,
            favorite = favorite,
            created = existing.created,
            updated = now,
            history = history,
            now = now,
        )
    }

    /** RFC 4180-style CSV parser: quoted fields, doubled quotes, CRLF or LF line endings and a BOM. */
    fun parseCsv(text: String): List<List<String>> {
        val s = text.removePrefix("\uFEFF")
        val rows = ArrayList<List<String>>()
        var row = ArrayList<String>()
        val field = StringBuilder()
        var quoted = false
        var i = 0
        while (i < s.length) {
            val c = s[i]
            if (quoted) {
                if (c == '"') {
                    if (i + 1 < s.length && s[i + 1] == '"') {
                        field.append('"')
                        i++
                    } else {
                        quoted = false
                    }
                } else {
                    field.append(c)
                }
            } else if (c == '"') {
                quoted = true
            } else if (c == ',') {
                row.add(field.toString())
                field.setLength(0)
            } else if (c == '\n' || c == '\r') {
                if (c == '\r' && i + 1 < s.length && s[i + 1] == '\n') i++
                row.add(field.toString())
                field.setLength(0)
                rows.add(row)
                row = ArrayList()
            } else {
                field.append(c)
            }
            i++
        }
        if (field.isNotEmpty() || row.isNotEmpty()) {
            row.add(field.toString())
            rows.add(row)
        }
        return rows.filter { !(it.size == 1 && it[0].isEmpty()) }
    }

    private fun column(head: List<String>, names: Set<String>): Int = head.indexOfFirst { it in names }

    /**
     * Reads Chrome/Edge/Brave/Firefox-style password CSV exports: a header row with url, username
     * and password (plus optional name and note). Rows without an http(s) URL or a password are
     * skipped and counted; a CSV without url and password columns is rejected.
     */
    fun importCsvEntries(text: String, now: Long = System.currentTimeMillis()): CsvImportResult {
        val rows = parseCsv(text)
        if (rows.isEmpty()) return CsvImportResult(emptyList(), 0)
        val head = rows[0].map { it.trim().lowercase(Locale.ROOT) }
        val iUrl = column(head, TABS)
        val iUser = column(head, USERS)
        val iPass = column(head, PASSES)
        val iName = column(head, NAMES)
        val iNote = column(head, NOTES)
        if (iUrl < 0 || iPass < 0) throw VaultException("This CSV has no url and password columns.")
        val entries = ArrayList<VaultEntry>()
        var skipped = 0
        for (r in rows.drop(1)) {
            try {
                val entry = entryFromInput(
                    title = if (iName in r.indices) r[iName] else "",
                    url = if (iUrl in r.indices) r[iUrl] else "",
                    username = if (iUser >= 0 && iUser in r.indices) r[iUser] else "",
                    password = if (iPass in r.indices) r[iPass] else "",
                    notes = if (iNote >= 0 && iNote in r.indices) r[iNote] else "",
                    now = now,
                )
                entries.add(entry)
            } catch (_: VaultException) {
                skipped++
            }
        }
        return CsvImportResult(entries, skipped)
    }

    fun hostKey(url: String): String = BrowserUtils.hostFromUrl(url).removePrefix("www.").lowercase(Locale.ROOT)

    /** Same rule as desktop: same site, same username and same password means duplicate. */
    fun isDuplicate(existing: List<VaultEntry>, candidate: VaultEntry): Boolean {
        val host = hostKey(candidate.url)
        if (host.isEmpty()) return false
        return existing.any { hostKey(it.url) == host && it.username == candidate.username && it.password == candidate.password }
    }

    fun search(entries: List<VaultEntry>, query: String): List<VaultEntry> {
        val q = query.trim().lowercase(Locale.ROOT)
        val filtered = if (q.isEmpty()) entries else entries.filter { e ->
            e.title.lowercase(Locale.ROOT).contains(q) ||
                e.url.lowercase(Locale.ROOT).contains(q) ||
                e.username.lowercase(Locale.ROOT).contains(q) ||
                e.notes.lowercase(Locale.ROOT).contains(q) ||
                e.tags.any { it.lowercase(Locale.ROOT).contains(q) }
        }
        return filtered.sortedWith(
            compareByDescending<VaultEntry> { it.favorite }.thenBy { it.title.lowercase(Locale.ROOT) }
        )
    }

    fun displayHost(url: String): String {
        val host = BrowserUtils.hostFromUrl(url)
        return host.ifEmpty { url }
    }
}
