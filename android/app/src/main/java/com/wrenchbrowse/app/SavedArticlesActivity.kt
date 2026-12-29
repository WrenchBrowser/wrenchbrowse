package com.wrenchbrowse.app

import android.app.Activity
import android.app.AlertDialog
import android.content.ClipData
import android.content.ClipboardManager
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
import android.widget.Toast
import java.text.DateFormat
import java.util.Date

/** Offline saved articles. Stored in the app's private database; never uploaded or shown in private tabs. */
class SavedArticlesActivity : ThemedActivity() {
    private lateinit var store: SiteStore
    private lateinit var listView: ListView
    private lateinit var emptyView: TextView
    private lateinit var searchInput: EditText
    private lateinit var adapter: SavedAdapter
    private val items = ArrayList<SavedArticle>()
    private var query = ""
    private val dateFormat: DateFormat = DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        store = SiteStore(this)
        setContentView(R.layout.activity_list)
        findViewById<TextView>(R.id.titleView).text = getString(R.string.saved_articles)
        findViewById<ImageButton>(R.id.backBtn).setOnClickListener { finish() }
        findViewById<TextView>(R.id.actionBtn).visibility = View.GONE
        searchInput = findViewById(R.id.searchInput)
        searchInput.hint = getString(R.string.search_saved)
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
        adapter = SavedAdapter()
        listView.adapter = adapter
        listView.setOnItemClickListener { _, _, position, _ ->
            items.getOrNull(position)?.let { openSaved(it) }
        }
        listView.setOnItemLongClickListener { _, _, position, _ ->
            val a = items.getOrNull(position) ?: return@setOnItemLongClickListener false
            AlertDialog.Builder(this)
                .setTitle(a.title.ifBlank { BrowserUtils.displayUrl(a.url) })
                .setItems(arrayOf(getString(R.string.open), getString(R.string.copy_link), getString(R.string.remove))) { _, which ->
                    when (which) {
                        0 -> openSaved(a)
                        1 -> {
                            try {
                                val cm = getSystemService(CLIPBOARD_SERVICE) as ClipboardManager
                                cm.setPrimaryClip(ClipData.newPlainText("link", a.url))
                            } catch (_: Exception) {
                            }
                            Toast.makeText(this, R.string.support_copied_toast, Toast.LENGTH_SHORT).show()
                        }
                        else -> confirmRemove(a)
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
        items.addAll(store.savedArticles(query))
        adapter.notifyDataSetChanged()
        emptyView.text = getString(if (query.isEmpty()) R.string.empty_saved else R.string.empty_saved_search)
        val empty = items.isEmpty()
        emptyView.visibility = if (empty) View.VISIBLE else View.GONE
        listView.visibility = if (empty) View.GONE else View.VISIBLE
    }

    private fun confirmRemove(a: SavedArticle) {
        AlertDialog.Builder(this)
            .setTitle(R.string.remove_saved_title)
            .setMessage(a.title.ifBlank { BrowserUtils.displayUrl(a.url) })
            .setPositiveButton(R.string.remove) { _, _ ->
                store.deleteSavedArticle(a.id)
                reload()
            }
            .setNegativeButton(android.R.string.cancel, null)
            .show()
    }

    private fun openSaved(a: SavedArticle) {
        startActivity(
            Intent(this, MainActivity::class.java)
                .putExtra(BrowserActivity.EXTRA_OPEN_SAVED, a.id)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        )
        finish()
    }

    private fun whenLabel(savedAt: Long): String = try {
        dateFormat.format(Date(savedAt))
    } catch (_: Exception) {
        ""
    }

    private inner class SavedAdapter : BaseAdapter() {
        override fun getCount(): Int = items.size
        override fun getItem(position: Int): Any = items[position]
        override fun getItemId(position: Int): Long = items[position].id
        override fun getView(position: Int, convertView: View?, parent: ViewGroup?): View {
            val a = items[position]
            val root = LinearLayout(this@SavedArticlesActivity).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(18), dp(11), dp(18), dp(11))
                layoutParams = AbsListView.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
            }
            root.addView(label("📖 " + a.title.ifBlank { BrowserUtils.displayUrl(a.url) }, 15f, appColor(R.color.text)).apply {
                maxLines = 2
                ellipsize = TextUtils.TruncateAt.END
            })
            val where = a.site.ifBlank { BrowserUtils.displayUrl(a.url) }
            val whenText = whenLabel(a.savedAt)
            val sub = if (whenText.isEmpty()) where else "$where  ·  $whenText"
            root.addView(label(sub, 12f, appColor(R.color.muted)).apply {
                maxLines = 1
                ellipsize = TextUtils.TruncateAt.END
                setPadding(0, dp(2), 0, 0)
            })
            return root
        }
    }
}
