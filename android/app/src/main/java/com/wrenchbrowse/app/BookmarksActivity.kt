package com.wrenchbrowse.app

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.os.Bundle
import android.text.Editable
import android.text.TextUtils
import android.text.TextWatcher
import android.view.View
import android.view.ViewGroup
import android.widget.AbsListView
import android.widget.BaseAdapter
import android.widget.EditText
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.ListView
import android.widget.TextView

/** Local bookmarks. Stored in the app's private database; never uploaded. */
class BookmarksActivity : ThemedActivity() {
    private lateinit var store: SiteStore
    private lateinit var listView: ListView
    private lateinit var emptyView: TextView
    private lateinit var searchInput: EditText
    private lateinit var adapter: BookmarkAdapter
    private val items = ArrayList<Bookmark>()
    private var query = ""

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        store = SiteStore(this)
        setContentView(R.layout.activity_list)
        findViewById<TextView>(R.id.titleView).text = getString(R.string.bookmarks)
        findViewById<ImageButton>(R.id.backBtn).setOnClickListener { finish() }
        findViewById<TextView>(R.id.actionBtn).visibility = View.GONE
        searchInput = findViewById(R.id.searchInput)
        searchInput.hint = getString(R.string.search_bookmarks)
        searchInput.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
            override fun afterTextChanged(s: Editable?) {
                query = s?.toString()?.trim().orEmpty()
                reload()
            }
        })
        listView = findViewById(R.id.listView)
        emptyView = findViewById(R.id.emptyView)
        adapter = BookmarkAdapter()
        listView.adapter = adapter
        listView.setOnItemClickListener { _, _, position, _ ->
            val b = items.getOrNull(position) ?: return@setOnItemClickListener
            openBookmark(b)
        }
        listView.setOnItemLongClickListener { _, _, position, _ ->
            val b = items.getOrNull(position) ?: return@setOnItemLongClickListener false
            AlertDialog.Builder(this)
                .setTitle(b.title.ifBlank { BrowserUtils.displayUrl(b.url) })
                .setItems(arrayOf("Open in new tab", "Copy link", getString(R.string.remove))) { _, which ->
                    when (which) {
                        0 -> {
                            startActivity(Intent(this, MainActivity::class.java)
                                .putExtra(BrowserActivity.EXTRA_OPEN_URL, b.url)
                                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP))
                            finish()
                        }
                        1 -> {
                            val cm = getSystemService(CLIPBOARD_SERVICE) as android.content.ClipboardManager
                            cm.setPrimaryClip(android.content.ClipData.newPlainText("link", b.url))
                        }
                        else -> {
                            store.removeBookmark(b.url)
                            reload()
                        }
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
        items.clear()
        items.addAll(store.searchBookmarks(query))
        adapter.notifyDataSetChanged()
        emptyView.text = getString(if (query.isEmpty()) R.string.empty_bookmarks else R.string.empty_bookmarks_search)
        val empty = items.isEmpty()
        emptyView.visibility = if (empty) View.VISIBLE else View.GONE
        listView.visibility = if (empty) View.GONE else View.VISIBLE
    }

    private fun openBookmark(b: Bookmark) {
        startActivity(
            Intent(this, MainActivity::class.java)
                .putExtra(BrowserActivity.EXTRA_OPEN_URL, b.url)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        )
        finish()
    }

    private inner class BookmarkAdapter : BaseAdapter() {
        override fun getCount(): Int = items.size
        override fun getItem(position: Int): Any = items[position]
        override fun getItemId(position: Int): Long = position.toLong()
        override fun getView(position: Int, convertView: View?, parent: ViewGroup?): View {
            val b = items[position]
            val root = LinearLayout(this@BookmarksActivity).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(18), dp(11), dp(18), dp(11))
                layoutParams = AbsListView.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
            }
            root.addView(label("★ " + b.title.ifBlank { BrowserUtils.displayUrl(b.url) }, 15f, appColor(R.color.text)).apply {
                maxLines = 2
                ellipsize = TextUtils.TruncateAt.END
            })
            root.addView(label(BrowserUtils.displayUrl(b.url), 12f, appColor(R.color.muted)).apply {
                maxLines = 1
                ellipsize = TextUtils.TruncateAt.END
                setPadding(0, dp(2), 0, 0)
            })
            return root
        }
    }
}
