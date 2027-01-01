package com.wrenchbrowse.app

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.widget.ImageButton
import android.widget.TextView

/** About & help: version, credit, source links. No network requests are made by this screen. */
class AboutActivity : ThemedActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_about)
        findViewById<ImageButton>(R.id.backBtn).setOnClickListener { finish() }
        findViewById<TextView>(R.id.versionText).text = getString(R.string.about_version, BuildConfig.VERSION_NAME)
        findViewById<TextView>(R.id.whyBtn).setOnClickListener { startActivity(Intent(this, WhyActivity::class.java)) }
        findViewById<TextView>(R.id.sourceBtn).setOnClickListener { openUrl("https://github.com/WrenchBrowser/wrenchbrowse") }
        findViewById<TextView>(R.id.issuesBtn).setOnClickListener { openUrl("https://github.com/WrenchBrowser/wrenchbrowse/issues") }
    }

    private fun openUrl(url: String) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
        } catch (_: Exception) {
            // No browser installed; nothing to open with.
        }
    }
}
