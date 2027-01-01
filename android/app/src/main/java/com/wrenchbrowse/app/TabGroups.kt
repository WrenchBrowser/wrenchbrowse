package com.wrenchbrowse.app

import java.util.Locale

data class TabGroup(val id: Long, val name: String, val color: String)

/**
 * Local tab-group model: named, colored groups stored in SharedPreferences as JSON. Only group
 * definitions persist; which open tab belongs to a group lives in memory for the session.
 */
object TabGroups {
    const val MAX_GROUPS = 12
    const val MAX_NAME = 40
    val COLORS = listOf("#8b5cf6", "#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#ec4899", "#14b8a6", "#f97316")
    val COLOR_NAMES = listOf("Purple", "Blue", "Green", "Amber", "Red", "Pink", "Teal", "Orange")
    private val HEX = Regex("^#[0-9a-fA-F]{6}$")

    fun normalizeName(raw: String?): String {
        val s = (raw ?: "").replace(Regex("[\\u0000-\\u001F\\u007F]"), "").trim()
        return if (s.length > MAX_NAME) s.substring(0, MAX_NAME).trimEnd() else s
    }

    fun validColor(color: String?): Boolean = color != null && HEX.matches(color)

    fun normalizeColor(color: String?): String =
        if (validColor(color)) color!!.lowercase(Locale.ROOT) else COLORS[0]

    fun add(groups: List<TabGroup>, id: Long, name: String, color: String): List<TabGroup>? {
        val clean = normalizeName(name)
        if (clean.isEmpty() || groups.size >= MAX_GROUPS || id <= 0L) return null
        return groups + TabGroup(id, clean, normalizeColor(color))
    }

    fun rename(groups: List<TabGroup>, id: Long, name: String): List<TabGroup> {
        val clean = normalizeName(name)
        if (clean.isEmpty()) return groups
        return groups.map { if (it.id == id) it.copy(name = clean) else it }
    }

    fun remove(groups: List<TabGroup>, id: Long): List<TabGroup> = groups.filter { it.id != id }

    fun find(groups: List<TabGroup>, id: Long?): TabGroup? = if (id == null) null else groups.firstOrNull { it.id == id }

    fun parse(json: String?): List<TabGroup> {
        if (json.isNullOrBlank()) return emptyList()
        val root = try {
            MiniJson.parse(json)
        } catch (_: Exception) {
            return emptyList()
        }
        val arr = root as? List<*> ?: return emptyList()
        val out = ArrayList<TabGroup>()
        val seen = HashSet<Long>()
        for (item in arr) {
            if (out.size >= MAX_GROUPS) break
            val m = item as? Map<*, *> ?: continue
            val id = (m["id"] as? Number)?.toLong() ?: continue
            val name = normalizeName(m["name"] as? String)
            if (id <= 0L || name.isEmpty() || !seen.add(id)) continue
            out.add(TabGroup(id, name, normalizeColor(m["color"] as? String)))
        }
        return out
    }

    fun serialize(groups: List<TabGroup>): String =
        MiniJson.stringify(groups.take(MAX_GROUPS).map { linkedMapOf<String, Any?>("id" to it.id, "name" to it.name, "color" to it.color) })
}
