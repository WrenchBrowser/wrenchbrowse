package com.wrenchbrowse.app

import android.content.ContentValues
import android.content.Context
import android.database.DatabaseUtils
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale

data class HistoryEntry(val url: String, val title: String, val visitedAt: Long, val visits: Int)
data class Bookmark(val url: String, val title: String, val createdAt: Long)
data class Suggestion(val title: String, val subtitle: String, val url: String)
data class SavedArticle(val id: Long, val url: String, val title: String, val site: String, val savedAt: Long, val chars: Int)

/** Local history, bookmarks and saved articles in the app's private SQLite database. Never uploaded. */
class SiteStore(context: Context) : SQLiteOpenHelper(context.applicationContext, "sites.db", null, 2) {

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL("CREATE TABLE history (url TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, visited_at INTEGER NOT NULL, visits INTEGER NOT NULL DEFAULT 1)")
        db.execSQL("CREATE INDEX idx_history_visited ON history(visited_at DESC)")
        db.execSQL("CREATE TABLE bookmarks (url TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, created_at INTEGER NOT NULL)")
        db.execSQL("CREATE INDEX idx_bookmarks_created ON bookmarks(created_at DESC)")
        createSavedTable(db)
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        // v2 adds offline saved articles without touching existing history or bookmarks.
        if (oldVersion < 2) createSavedTable(db)
    }

    private fun createSavedTable(db: SQLiteDatabase) {
        db.execSQL("CREATE TABLE IF NOT EXISTS saved_articles (id INTEGER PRIMARY KEY AUTOINCREMENT, url TEXT UNIQUE NOT NULL, title TEXT NOT NULL, byline TEXT NOT NULL DEFAULT '', site TEXT NOT NULL DEFAULT '', excerpt TEXT NOT NULL DEFAULT '', blocks TEXT NOT NULL, saved_at INTEGER NOT NULL, chars INTEGER NOT NULL DEFAULT 0)")
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_saved_at ON saved_articles(saved_at DESC)")
    }

    // ---- history ----

    fun recordVisit(url: String, title: String) {
        if (!BrowserUtils.isWebUrl(url)) return
        val t = title.trim().ifBlank { BrowserUtils.displayUrl(url).ifBlank { url } }.take(300)
        val now = System.currentTimeMillis()
        val db = writableDatabase
        val cv = ContentValues().apply {
            put("title", t)
            put("visited_at", now)
        }
        db.beginTransaction()
        try {
            val rows = db.update("history", cv, "url=?", arrayOf(url))
            if (rows == 0) {
                val ins = ContentValues(cv).apply {
                    put("url", url)
                    put("visits", 1)
                }
                db.insertWithOnConflict("history", null, ins, SQLiteDatabase.CONFLICT_REPLACE)
            } else {
                db.execSQL("UPDATE history SET visits = visits + 1 WHERE url = ?", arrayOf(url))
            }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    fun history(query: String = "", limit: Int = 1000): List<HistoryEntry> {
        val out = ArrayList<HistoryEntry>()
        val q = query.trim()
        val sql: String
        val args: Array<String>?
        if (q.isEmpty()) {
            sql = "SELECT url, title, visited_at, visits FROM history ORDER BY visited_at DESC LIMIT $limit"
            args = null
        } else {
            sql = "SELECT url, title, visited_at, visits FROM history WHERE url LIKE ? OR title LIKE ? ORDER BY visited_at DESC LIMIT $limit"
            args = arrayOf("%$q%", "%$q%")
        }
        readableDatabase.rawQuery(sql, args).use { c ->
            while (c.moveToNext()) out.add(HistoryEntry(c.getString(0), c.getString(1), c.getLong(2), c.getInt(3)))
        }
        return out
    }

    fun removeHistory(url: String) {
        writableDatabase.delete("history", "url=?", arrayOf(url))
    }

    fun clearHistory() {
        writableDatabase.delete("history", null, null)
    }

    // ---- bookmarks ----

    fun bookmarks(): List<Bookmark> {
        val out = ArrayList<Bookmark>()
        readableDatabase.rawQuery("SELECT url, title, created_at FROM bookmarks ORDER BY created_at DESC", null).use { c ->
            while (c.moveToNext()) out.add(Bookmark(c.getString(0), c.getString(1), c.getLong(2)))
        }
        return out
    }

    fun searchBookmarks(query: String): List<Bookmark> {
        val q = query.trim()
        if (q.isEmpty()) return bookmarks()
        val out = ArrayList<Bookmark>()
        val p = "%$q%"
        readableDatabase.rawQuery(
            "SELECT url, title, created_at FROM bookmarks WHERE url LIKE ? OR title LIKE ? ORDER BY created_at DESC",
            arrayOf(p, p)
        ).use { c ->
            while (c.moveToNext()) out.add(Bookmark(c.getString(0), c.getString(1), c.getLong(2)))
        }
        return out
    }

    fun isBookmarked(url: String): Boolean {
        readableDatabase.rawQuery("SELECT 1 FROM bookmarks WHERE url = ? LIMIT 1", arrayOf(url)).use { c ->
            return c.moveToFirst()
        }
    }

    fun addBookmark(url: String, title: String) {
        if (!BrowserUtils.isWebUrl(url)) return
        val t = title.trim().ifBlank { BrowserUtils.displayUrl(url).ifBlank { url } }.take(300)
        val cv = ContentValues().apply {
            put("url", url)
            put("title", t)
            put("created_at", System.currentTimeMillis())
        }
        writableDatabase.insertWithOnConflict("bookmarks", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
    }

    fun removeBookmark(url: String) {
        writableDatabase.delete("bookmarks", "url=?", arrayOf(url))
    }

    // ---- saved articles (Offline Reader: plain text blocks as JSON, never HTML) ----

    /** Inserts or refreshes the snapshot for this URL. Keeps only the newest [Reader.MAX_SAVED]. */
    fun saveArticle(article: ReaderArticle): Boolean {
        if (!BrowserUtils.isWebUrl(article.url) || article.blocks.isEmpty()) return false
        return try {
            val arr = JSONArray()
            var chars = 0
            for (b in article.blocks) {
                arr.put(JSONObject().apply {
                    put("t", b.type)
                    put("text", b.text)
                })
                chars += b.text.length
            }
            val cv = ContentValues().apply {
                put("url", article.url)
                put("title", article.title)
                put("byline", article.byline)
                put("site", article.site)
                put("excerpt", article.excerpt)
                put("blocks", arr.toString())
                put("saved_at", System.currentTimeMillis())
                put("chars", chars)
            }
            val db = writableDatabase
            db.beginTransaction()
            try {
                val existing = db.rawQuery("SELECT id FROM saved_articles WHERE url = ? LIMIT 1", arrayOf(article.url)).use { c ->
                    if (c.moveToFirst()) c.getLong(0) else null
                }
                if (existing != null) {
                    db.update("saved_articles", cv, "id = ?", arrayOf(existing.toString()))
                } else {
                    db.insertOrThrow("saved_articles", null, cv)
                }
                db.execSQL("DELETE FROM saved_articles WHERE id NOT IN (SELECT id FROM saved_articles ORDER BY saved_at DESC, id DESC LIMIT ${Reader.MAX_SAVED})")
                // Keep the offline library bounded: drop the oldest snapshots while the total text
                // payload exceeds the cap (mirrors the desktop saved-articles.json limit).
                while (true) {
                    val count = DatabaseUtils.longForQuery(db, "SELECT COUNT(*) FROM saved_articles", null)
                    if (count <= 1) break
                    val total = DatabaseUtils.longForQuery(db, "SELECT COALESCE(SUM(chars), 0) FROM saved_articles", null)
                    if (total <= Reader.MAX_SAVED_CHARS.toLong()) break
                    db.execSQL("DELETE FROM saved_articles WHERE id = (SELECT id FROM saved_articles ORDER BY saved_at DESC, id DESC LIMIT 1 OFFSET 1)")
                }
                db.setTransactionSuccessful()
            } finally {
                db.endTransaction()
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    fun savedArticles(query: String = ""): List<SavedArticle> {
        val out = ArrayList<SavedArticle>()
        val q = query.trim()
        val sql: String
        val args: Array<String>?
        if (q.isEmpty()) {
            sql = "SELECT id, url, title, site, saved_at, chars FROM saved_articles ORDER BY saved_at DESC, id DESC LIMIT 500"
            args = null
        } else {
            val p = "%$q%"
            sql = "SELECT id, url, title, site, saved_at, chars FROM saved_articles WHERE title LIKE ? OR url LIKE ? OR site LIKE ? ORDER BY saved_at DESC, id DESC LIMIT 500"
            args = arrayOf(p, p, p)
        }
        readableDatabase.rawQuery(sql, args).use { c ->
            while (c.moveToNext()) out.add(SavedArticle(c.getLong(0), c.getString(1), c.getString(2), c.getString(3), c.getLong(4), c.getInt(5)))
        }
        return out
    }

    fun savedArticle(id: Long): ReaderArticle? {
        if (id <= 0) return null
        var url = ""
        var title = ""
        var byline = ""
        var site = ""
        var excerpt = ""
        var blocksJson = ""
        var found = false
        readableDatabase.rawQuery(
            "SELECT url, title, byline, site, excerpt, blocks FROM saved_articles WHERE id = ? LIMIT 1",
            arrayOf(id.toString())
        ).use { c ->
            if (c.moveToFirst()) {
                found = true
                url = c.getString(0)
                title = c.getString(1)
                byline = c.getString(2)
                site = c.getString(3)
                excerpt = c.getString(4)
                blocksJson = c.getString(5)
            }
        }
        if (!found) return null
        val blocks = ArrayList<ReaderBlock>()
        try {
            val arr = JSONArray(blocksJson)
            for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                blocks.add(ReaderBlock(o.optString("t"), o.optString("text")))
            }
        } catch (_: Exception) {
            return null
        }
        return Reader.normalizeArticle(url, title, byline, site, excerpt, blocks)
    }

    fun isArticleSaved(url: String): Boolean {
        if (!BrowserUtils.isWebUrl(url)) return false
        readableDatabase.rawQuery("SELECT 1 FROM saved_articles WHERE url = ? LIMIT 1", arrayOf(url)).use { c ->
            return c.moveToFirst()
        }
    }

    fun deleteSavedArticle(id: Long) {
        writableDatabase.delete("saved_articles", "id = ?", arrayOf(id.toString()))
    }

    // ---- address-bar suggestions (local history + bookmarks, plus one search/open action) ----

    fun suggestions(query: String, engine: SearchEngine, limit: Int = 8): List<Suggestion> {
        val out = ArrayList<Suggestion>()
        val q = query.trim()
        if (q.isNotEmpty()) {
            val url = BrowserUtils.normalizeInput(q, engine.url) ?: return out
            val looksUrl = BrowserUtils.isWebUrl(q) || BrowserUtils.isLikelyUrl(q)
            out.add(Suggestion(q, if (looksUrl) "Open address" else "Search with ${engine.name}", url))
        }

        class Cand(val url: String, var title: String, var visits: Int, var bookmarked: Boolean, var time: Long)
        val map = LinkedHashMap<String, Cand>()
        val pattern = "%$q%"

        val bSql: String
        val bArgs: Array<String>?
        if (q.isEmpty()) {
            bSql = "SELECT url, title, created_at FROM bookmarks ORDER BY created_at DESC LIMIT 8"
            bArgs = null
        } else {
            bSql = "SELECT url, title, created_at FROM bookmarks WHERE url LIKE ? OR title LIKE ? ORDER BY created_at DESC LIMIT 20"
            bArgs = arrayOf(pattern, pattern)
        }
        readableDatabase.rawQuery(bSql, bArgs).use { c ->
            while (c.moveToNext()) {
                val u = c.getString(0)
                map[u] = Cand(u, c.getString(1), 0, true, c.getLong(2))
            }
        }

        val hSql: String
        val hArgs: Array<String>?
        if (q.isEmpty()) {
            hSql = "SELECT url, title, visited_at, visits FROM history ORDER BY visited_at DESC LIMIT 8"
            hArgs = null
        } else {
            hSql = "SELECT url, title, visited_at, visits FROM history WHERE url LIKE ? OR title LIKE ? ORDER BY visited_at DESC LIMIT 30"
            hArgs = arrayOf(pattern, pattern)
        }
        readableDatabase.rawQuery(hSql, hArgs).use { c ->
            while (c.moveToNext()) {
                val u = c.getString(0)
                val existing = map[u]
                if (existing != null) {
                    existing.visits = c.getInt(3)
                    existing.time = maxOf(existing.time, c.getLong(2))
                } else {
                    map[u] = Cand(u, c.getString(1), c.getInt(3), false, c.getLong(2))
                }
            }
        }

        if (q.isEmpty()) {
            for (c in map.values) {
                if (out.size >= limit) break
                if (BrowserUtils.isWebUrl(c.url)) out.add(Suggestion(c.title, BrowserUtils.displayUrl(c.url), c.url))
            }
            return out
        }

        val qLower = q.lowercase(Locale.ROOT)
        val ranked = map.values.sortedByDescending { c ->
            var score = c.visits * 5.0
            if (c.bookmarked) score += 200
            val t = c.title.lowercase(Locale.ROOT)
            val h = BrowserUtils.hostFromUrl(c.url)
            if (t.startsWith(qLower)) score += 300 else if (t.contains(qLower)) score += 100
            if (h.startsWith(qLower)) score += 250
            score + c.time / 1e13
        }
        for (c in ranked) {
            if (out.size >= limit) break
            if (BrowserUtils.isWebUrl(c.url)) out.add(Suggestion(c.title, BrowserUtils.displayUrl(c.url), c.url))
        }
        return out
    }
}
