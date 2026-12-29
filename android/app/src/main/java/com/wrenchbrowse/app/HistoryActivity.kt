package com.wrenchbrowse.app

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.os.Bundle
import android.text.format.DateUtils
import android.view.View
import android.view.ViewGroup
import android.widget.BaseAdapter
import android.widget.EditText
import android.widget.ImageButton
import android.widget.ListView
import android.widget.TextView

/** Local browsing history. Stored in the app's private database; never uploaded. */
class HistoryActivity : ThemedActivity() {
    private data class Row(val entry: HistoryEntry, val section: String)

    private lateinit var store: SiteStore
    private lateinit var listView: ListView
    private lateinit var emptyView: TextView
    private lateinit var searchInput: EditText
    private lateinit var adapter: RowAdapter
    private val rows = ArrayList<Row>()
    private var all: List<HistoryEntry> = emptyList()
    private var query = ""

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        store = SiteStore(this)
        setContentView(R.layout.activity_list)
        findViewById<TextView>(R.id.titleView).text = getString(R.string.history)
        findViewById<ImageButton>(R.id.backBtn).setOnClickListener { finish() }
        val clearBtn = findViewById<TextView>(R.id.actionBtn)
        clearBtn.text = getString(R.string.clear)
        clearBtn.setOnClickListener { confirmClear() }
        searchInput = findViewById(R.id.searchInput)
        searchInput.hint = getString(R.string.search_history)
        searchInput.addTextChangedListener(object : android.text.TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
            override fun afterTextChanged(s: android.text.Editable?) {
                query = s?.toString()?.trim().orEmpty()
                reload()
            }
        })
        listView = findViewById(R.id.listView)
        emptyView = findViewById(R.id.emptyView)
        adapter = RowAdapter()
        listView.adapter = adapter
        listView.setOnItemClickListener { _, _, position, _ ->
            val r = rows.getOrNull(position) ?: return@setOnItemClickListener
            openEntry(r.entry)
        }
        listView.setOnItemLongClickListener { _, _, position, _ ->
            val r = rows.getOrNull(position) ?: return@setOnItemLongClickListener false
            AlertDialog.Builder(this)
                .setTitle(r.entry.title.ifBlank { BrowserUtils.displayUrl(r.entry.url) })
                .setItems(arrayOf(getString(R.string.remove), "Copy link")) { _, which ->
                    if (which == 0) {
                        store.removeHistory(r.entry.url)
                        reload()
                    } else {
                        val cm = getSystemService(CLIPBOARD_SERVICE) as android.content.ClipboardManager
                        cm.setPrimaryClip(android.content.ClipData.newPlainText("link", r.entry.url))
                    }
                }
                .setNegativeButton(android.R.string.cancel, null)
                .show()
            true
        }
    }

    override fun onResume() {
        super.onResume()
        reload()
    }

    override fun onDestroy() {
        try { store.close() } catch (_: Exception) {}
        super.onDestroy()
    }

    private fun reload() {
        all = if (query.isEmpty()) store.history() else store.history(query)
        rows.clear()
        var lastSection = ""
        for (e in all) {
            val section = sectionFor(e.visitedAt)
            if (section != lastSection) {
                rows.add(Row(e, section))
                lastSection = section
            } else {
                rows.add(Row(e, ""))
            }
        }
        adapter.notifyDataSetChanged()
        emptyView.text = getString(if (query.isEmpty()) R.string.empty_history else R.string.empty_history_search)
        val empty = rows.isEmpty()
        emptyView.visibility = if (empty) View.VISIBLE else View.GONE
        listView.visibility = if (empty) View.GONE else View.VISIBLE
    }

    private fun sectionFor(time: Long): String = when {
        DateUtils.isToday(time) -> "Today"
        DateUtils.isToday(time + DateUtils.DAY_IN_MILLIS) -> "Yesterday"
        else -> android.text.format.DateFormat.getMediumDateFormat(this).format(java.util.Date(time))
    }

    private fun confirmClear() {
        if (all.isEmpty()) return
        AlertDialog.Builder(this)
            .setTitle(R.string.history)
            .setMessage("Clear all browsing history? This can't be undone.")
            .setPositiveButton(R.string.clear) { _, _ ->
                store.clearHistory()
                reload()
            }
            .setNegativeButton(android.R.string.cancel, null)
            .show()
    }

    private fun openEntry(e: HistoryEntry) {
        startActivity(
            Intent(this, MainActivity::class.java)
                .putExtra(BrowserActivity.EXTRA_OPEN_URL, e.url)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        )
        finish()
    }

    private inner class RowAdapter : BaseAdapter() {
        override fun getCount(): Int = rows.size
        override fun getItem(position: Int): Any = rows[position]
        override fun getItemId(position: Int): Long = position.toLong()
        override fun getView(position: Int, convertView: View?, parent: ViewGroup?): View {
            val r = rows[position]
            val root = android.widget.LinearLayout(this@HistoryActivity).apply {
                orientation = android.widget.LinearLayout.VERTICAL
                setPadding(dp(18), dp(10), dp(18), dp(10))
                layoutParams = android.widget.AbsListView.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT
                )
            }
            if (r.section.isNotEmpty()) {
                root.addView(label(r.section, 12f, appColor(R.color.accent_soft), bold = true).apply {
                    setPadding(0, dp(6), 0, dp(2))
                })
            }
            val e = r.entry
            root.addView(label(e.title.ifBlank { BrowserUtils.displayUrl(e.url) }, 15f, appColor(R.color.text)).apply {
                maxLines = 2
                ellipsize = android.text.TextUtils.TruncateAt.END
            })
            val meta = buildString {
                append(BrowserUtils.displayUrl(e.url))
                val rel = DateUtils.getRelativeTimeSpanString(e.visitedAt, System.currentTimeMillis(), DateUtils.MINUTE_IN_MILLIS, 0)
                append(" · ").append(rel)
                if (e.visits > 1) append(" · ").append(e.visits).append(" visits")
            }
            root.addView(label(meta, 12f, appColor(R.color.muted)).apply {
                maxLines = 1
                ellipsize = android.text.TextUtils.TruncateAt.END
                setPadding(0, dp(2), 0, 0)
            })
            return root
        }
    }
}
