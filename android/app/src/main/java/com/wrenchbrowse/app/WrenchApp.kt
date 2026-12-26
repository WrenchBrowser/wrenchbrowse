package com.wrenchbrowse.app

import android.app.Application

class WrenchApp : Application() {
    override fun onCreate() {
        super.onCreate()
        // Load the bundled blocklist on a background thread so the first page is not delayed.
        Thread { Blocklist.load(this) }.start()
    }
}
