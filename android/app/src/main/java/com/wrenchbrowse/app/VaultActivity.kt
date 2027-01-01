package com.wrenchbrowse.app

import android.app.Activity
import android.app.AlertDialog
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.res.ColorStateList
import android.graphics.Typeface
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.text.Editable
import android.text.InputType
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.PopupMenu
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.SeekBar
import android.widget.Switch
import android.widget.TextView
import android.widget.Toast
import java.text.DateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID

/**
 * Local encrypted password vault. Everything here runs on the device: PBKDF2 + AES-256-GCM in
 * [VaultCrypto], storage in app-private `filesDir/vault.json`, no network code, no accounts and
 * no Android autofill/biometric integration. The vault is hidden from private browsing and locks
 * itself after five minutes in the background.
 */
class VaultActivity : ThemedActivity() {
    companion object {
        private const val REQ_IMPORT_CSV = 5101
        private const val AUTO_LOCK_MS = 5 * 60 * 1000L
        private const val CLIPBOARD_CLEAR_MS = 30 * 1000L
        private const val MAX_CSV_CHARS = 5 * 1024 * 1024
        private const val PASSWORD_TYPE = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
    }

    private enum class Screen { LOADING, SETUP, SHOW_RECOVERY, LOCKED, RECOVER, UNLOCKED, EDITOR, GENERATOR }

    private data class EditDraft(
        var title: String = "",
        var url: String = "",
        var username: String = "",
        var password: String = "",
        var notes: String = "",
        var tags: String = "",
        var favorite: Boolean = false,
    )

    private lateinit var store: VaultStore
    private lateinit var rootBox: FrameLayout
    private lateinit var mainHandler: Handler
    private var vault: VaultStore.VaultFile? = null
    private var dataKey: ByteArray? = null
    private var entries: ArrayList<VaultEntry> = ArrayList()
    private var screen = Screen.LOADING
    private var busy = false
    private var loadWarning = ""

    private var searchQuery = ""
    private var listContainer: LinearLayout? = null

    private var shownRecovery = ""
    private var recoveryReason = ""
    private var recoveryAck = false
    private var pendingMaster: String? = null

    private var editing: VaultEntry? = null
    private var draft = EditDraft()
    private var genOptions = GenOptions()
    private var genResult: GenResult? = null
    private var genForEditor = false

    private var leftAt = 0L

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        store = VaultStore(filesDir)
        mainHandler = Handler(Looper.getMainLooper())
        rootBox = FrameLayout(this).apply { setBackgroundColor(palette.bgInt) }
        setContentView(rootBox)
        try {
            val v = store.read()
            vault = v
            screen = if (v == null) Screen.SETUP else Screen.LOCKED
        } catch (e: VaultException) {
            vault = null
            loadWarning = e.message ?: "Could not open the vault file."
            screen = Screen.SETUP
        }
        render()
    }

    // ---------------- lifecycle ----------------

    override fun onStop() {
        if (dataKey != null && (screen == Screen.UNLOCKED || screen == Screen.EDITOR || screen == Screen.GENERATOR)) {
            leftAt = SystemClock.elapsedRealtime()
        }
        super.onStop()
    }

    override fun onStart() {
        super.onStart()
        if (leftAt > 0L && dataKey != null && screen != Screen.LOADING) {
            if (SystemClock.elapsedRealtime() - leftAt >= AUTO_LOCK_MS) {
                wipeKey()
                screen = Screen.LOCKED
                render()
                toast("Vault locked after 5 minutes in the background")
            }
            leftAt = 0L
        }
    }

    override fun onDestroy() {
        wipeKey()
        super.onDestroy()
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (busy) {
            toast("Please wait…")
            return
        }
        when (screen) {
            Screen.EDITOR -> {
                editing = null
                screen = Screen.UNLOCKED
                render()
            }
            Screen.GENERATOR -> {
                screen = if (genForEditor) Screen.EDITOR else Screen.UNLOCKED
                render()
            }
            Screen.RECOVER -> {
                screen = Screen.LOCKED
                render()
            }
            Screen.SHOW_RECOVERY -> handleRecoveryBack()
            Screen.UNLOCKED -> {
                wipeKey()
                finish()
            }
            else -> super.onBackPressed()
        }
    }

    private fun wipeKey() {
        dataKey?.fill(0)
        dataKey = null
        entries.clear()
        pendingMaster = null
        shownRecovery = ""
        recoveryAck = false
        editing = null
        listContainer = null
    }

    private fun lockAndFinish() {
        wipeKey()
        finish()
    }

    // ---------------- rendering ----------------

    private fun render() {
        rootBox.removeAllViews()
        listContainer = null
        val view: View = when (screen) {
            Screen.LOADING -> buildLoading()
            Screen.SETUP -> buildSetup()
            Screen.LOCKED -> buildLocked()
            Screen.RECOVER -> buildRecover()
            Screen.SHOW_RECOVERY -> buildShowRecovery()
            Screen.UNLOCKED -> buildUnlocked()
            Screen.EDITOR -> buildEditor()
            Screen.GENERATOR -> buildGenerator()
        }
        rootBox.addView(view, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
    }

    private fun baseScreen(title: String, showMenu: Boolean = false, onBack: () -> Unit): LinearLayout {
        val rootLayout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(palette.bgInt)
        }
        val bar = topBar(title, onBack)
        if (showMenu) {
            val more = iconButton(R.drawable.ic_more_vert, "Vault options", palette.textInt) {}.apply {
                layoutParams = LinearLayout.LayoutParams(dp(44), dp(44))
                setOnClickListener { showVaultMenu(this) }
            }
            bar.addView(more)
        }
        rootLayout.addView(bar)
        return rootLayout
    }

    private fun scrollBody(bottomDp: Int = 28): Pair<ScrollView, LinearLayout> {
        val scroll = ScrollView(this)
        val body = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(14), dp(18), dp(bottomDp))
        }
        scroll.addView(body)
        return scroll to body
    }

    private fun addScrolling(rootLayout: LinearLayout, scroll: ScrollView) {
        rootLayout.addView(scroll, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
    }

    private fun inputField(hint: String, inputType: Int, text: String = "", singleLine: Boolean = true): EditText =
        EditText(this).apply {
            this.hint = hint
            this.inputType = inputType
            setText(text)
            setTextColor(palette.textInt)
            setHintTextColor(palette.mutedInt)
            textSize = 15f
            background = roundedBg(palette.startBgInt, 10, palette.lineInt, 1)
            setPadding(dp(12), dp(10), dp(12), dp(10))
            importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO
            isSaveEnabled = false
            if (singleLine) {
                maxLines = 1
                setSingleLine(true)
            } else {
                minLines = 3
                gravity = Gravity.TOP or Gravity.START
            }
        }

    private fun actionButton(text: String, primary: Boolean = false, onClick: () -> Unit): TextView =
        label(text, 14f, if (primary) palette.accentInkInt else palette.textInt, bold = true).apply {
            gravity = Gravity.CENTER
            background = if (primary) primaryBg() else roundedBg(palette.surface2Int, 12, palette.lineStrongInt, 1)
            isClickable = true
            isFocusable = true
            setPadding(dp(12), dp(11), dp(12), dp(11))
            setOnClickListener { onClick() }
        }

    private fun linkButton(text: String, onClick: () -> Unit): TextView =
        label(text, 13.5f, palette.accentSoftInt, bold = true).apply {
            setPadding(dp(2), dp(10), dp(2), dp(10))
            isClickable = true
            isFocusable = true
            setOnClickListener { onClick() }
        }

    private fun sectionLabel(text: String): TextView =
        label(text, 12f, palette.accentSoftInt, bold = true).apply { setPadding(0, dp(16), 0, dp(6)) }

    private fun fieldLabel(text: String): TextView =
        label(text, 12.5f, palette.mutedInt).apply { setPadding(0, dp(10), 0, dp(4)) }

    private fun styleSwitch(sw: Switch) {
        val states = arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf())
        sw.thumbTintList = ColorStateList(states, intArrayOf(palette.accentInt, palette.mutedInt))
        sw.trackTintList = ColorStateList(
            states,
            intArrayOf(ColorMath.alpha(palette.accentInt, 0.55f), ColorMath.alpha(palette.lineInt, 0.7f)),
        )
    }

    private fun toast(text: String) {
        Toast.makeText(this, text, Toast.LENGTH_SHORT).show()
    }

    private fun friendlyMessage(err: Throwable?): String = when (err) {
        null -> "Something went wrong."
        is VaultException -> err.message ?: "Vault error."
        else -> "Something went wrong. Try again."
    }

    private fun showDialog(title: String, message: String) {
        if (isFinishing || isDestroyed) return
        AlertDialog.Builder(this)
            .setTitle(title)
            .setMessage(message)
            .setPositiveButton(android.R.string.ok, null)
            .show()
    }

    private fun confirm(title: String, message: String, positive: String = "OK", action: () -> Unit) {
        if (isFinishing || isDestroyed) return
        AlertDialog.Builder(this)
            .setTitle(title)
            .setMessage(message)
            .setPositiveButton(positive) { _, _ -> action() }
            .setNegativeButton(android.R.string.cancel, null)
            .show()
    }

    /** Runs work off the UI thread (PBKDF2 and file I/O) and delivers the result on the main thread. */
    private fun <T> runTask(work: () -> T, onDone: (T?, Throwable?) -> Unit) {
        if (busy) {
            toast("Please wait…")
            return
        }
        busy = true
        Thread {
            var result: T? = null
            var err: Throwable? = null
            try {
                result = work()
            } catch (t: Throwable) {
                err = t
            }
            mainHandler.post {
                busy = false
                if (isFinishing || isDestroyed) return@post
                onDone(result, err)
            }
        }.start()
    }

    // ---------------- clipboard ----------------

    private fun copySecret(label: String, text: String) {
        if (text.isEmpty()) return
        try {
            val cm = getSystemService(CLIPBOARD_SERVICE) as ClipboardManager
            cm.setPrimaryClip(ClipData.newPlainText(label, text))
            val appCtx: Context = applicationContext
            mainHandler.postDelayed({
                try {
                    val c = appCtx.getSystemService(CLIPBOARD_SERVICE) as ClipboardManager
                    val current = c.primaryClip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.text?.toString()
                    if (current == text) c.clearPrimaryClip()
                } catch (_: Exception) {
                }
            }, CLIPBOARD_CLEAR_MS)
            toast("Copied — clears in 30 seconds")
        } catch (_: Exception) {
            toast("Couldn't copy")
        }
    }

    // ---------------- loading / setup / locked / recover ----------------

    private fun buildLoading(): View =
        label("Loading…", 15f, palette.mutedInt).apply { gravity = Gravity.CENTER }

    private fun buildSetup(): View {
        val rootLayout = baseScreen("Create vault") { finish() }
        val (scroll, body) = scrollBody()
        body.addView(label("🔑 Passwords", 22f, palette.textInt, bold = true))
        body.addView(
            label(
                "Your logins are encrypted on this phone with a master password only you know. There is no account, no cloud and no password reset by us.",
                13.5f, palette.mutedInt
            ).apply { setPadding(0, dp(6), 0, dp(10)) }
        )
        if (loadWarning.isNotEmpty()) {
            body.addView(
                label("⚠ $loadWarning", 13f, palette.dangerInt).apply { setPadding(0, 0, 0, dp(8)) }
            )
        }
        body.addView(
            label(
                "If you forget your master password, the recovery key shown next is the only way back in. If you lose both, the vault cannot be decrypted.",
                13f, palette.accentSoftInt
            ).apply { setPadding(0, 0, 0, dp(6)) }
        )
        val master = inputField("Master password (at least ${VaultStore.MIN_MASTER} characters)", PASSWORD_TYPE)
        val confirmField = inputField("Confirm master password", PASSWORD_TYPE)
        val error = label("", 13f, palette.dangerInt).apply { setPadding(0, dp(8), 0, 0) }
        body.addView(fieldLabel("Master password"))
        body.addView(master)
        body.addView(fieldLabel("Confirm"))
        body.addView(confirmField)
        body.addView(error)
        val create = actionButton("Create vault", primary = true) {
            if (busy) return@actionButton
            val m = master.text?.toString().orEmpty()
            val c = confirmField.text?.toString().orEmpty()
            when {
                m.length < VaultStore.MIN_MASTER -> error.text = "Master password must be at least ${VaultStore.MIN_MASTER} characters."
                m != c -> error.text = "The passwords don't match."
                else -> {
                    error.text = ""
                    toast("Creating your vault…")
                    runTask({ store.create(m) }) { res, err ->
                        if (err != null || res == null) {
                            error.text = friendlyMessage(err)
                            return@runTask
                        }
                        vault = res.first
                        shownRecovery = res.second
                        pendingMaster = m
                        recoveryReason = "This recovery key was just created for your new vault. Save it somewhere safe and offline — it is shown only once."
                        recoveryAck = false
                        screen = Screen.SHOW_RECOVERY
                        render()
                    }
                }
            }
        }.apply {
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                topMargin = dp(16)
            }
        }
        body.addView(create)
        body.addView(linkButton("How to export a CSV from your old browser") { showCsvGuide() })
        body.addView(linkButton("Why WrenchBrowse?") { startActivity(Intent(this, WhyActivity::class.java)) })
        addScrolling(rootLayout, scroll)
        return rootLayout
    }

    private fun buildLocked(): View {
        val rootLayout = baseScreen("Passwords") { finish() }
        val (scroll, body) = scrollBody()
        body.addView(label("🔒 Vault is locked", 22f, palette.textInt, bold = true))
        body.addView(
            label(
                "Enter your master password to unlock your saved logins. Everything is checked on this device.",
                13.5f, palette.mutedInt
            ).apply { setPadding(0, dp(6), 0, dp(12)) }
        )
        if (loadWarning.isNotEmpty()) {
            body.addView(label("⚠ $loadWarning", 13f, palette.dangerInt).apply { setPadding(0, 0, 0, dp(8)) })
        }
        val pw = inputField("Master password", PASSWORD_TYPE)
        val error = label("", 13f, palette.dangerInt).apply { setPadding(0, dp(8), 0, 0) }
        body.addView(pw)
        body.addView(error)
        val unlock = actionButton("Unlock", primary = true) {
            if (busy) return@actionButton
            val secret = pw.text?.toString().orEmpty()
            if (secret.isEmpty()) {
                error.text = "Enter your master password."
                return@actionButton
            }
            val v = vault
            if (v == null) {
                error.text = "No vault exists yet."
                return@actionButton
            }
            error.text = ""
            unlockVault(v, secret) { msg -> error.text = msg }
        }.apply {
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                topMargin = dp(14)
            }
        }
        body.addView(unlock)
        body.addView(linkButton("Forgot master password? Use recovery key") {
            loadWarning = ""
            screen = Screen.RECOVER
            render()
        })
        body.addView(linkButton("Reset vault…") { confirmResetVault() })
        body.addView(sectionLabel("MORE"))
        body.addView(linkButton("How to export a CSV from your old browser") { showCsvGuide() })
        body.addView(linkButton("Why WrenchBrowse?") { startActivity(Intent(this, WhyActivity::class.java)) })
        addScrolling(rootLayout, scroll)
        return rootLayout
    }

    private fun buildRecover(): View {
        val rootLayout = baseScreen("Recover vault") {
            screen = Screen.LOCKED
            render()
        }
        val (scroll, body) = scrollBody()
        body.addView(label("Use your recovery key", 22f, palette.textInt, bold = true))
        body.addView(
            label(
                "Enter the 32-character recovery key you saved when the vault was created — dashes and capitals don't matter. Then choose a new master password. Your old recovery key stops working and a new one is shown once.",
                13.5f, palette.mutedInt
            ).apply { setPadding(0, dp(6), 0, dp(8)) }
        )
        val keyInput = inputField(
            "Recovery key (XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX)",
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS or InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS
        ).apply {
            typeface = Typeface.MONOSPACE
            textSize = 14f
        }
        val newPw = inputField("New master password (at least ${VaultStore.MIN_MASTER} characters)", PASSWORD_TYPE)
        val confirmField = inputField("Confirm new master password", PASSWORD_TYPE)
        val error = label("", 13f, palette.dangerInt).apply { setPadding(0, dp(8), 0, 0) }
        body.addView(fieldLabel("Recovery key"))
        body.addView(keyInput)
        body.addView(fieldLabel("New master password"))
        body.addView(newPw)
        body.addView(fieldLabel("Confirm"))
        body.addView(confirmField)
        body.addView(error)
        val btn = actionButton("Recover vault", primary = true) {
            if (busy) return@actionButton
            val k = keyInput.text?.toString().orEmpty().trim()
            val n = newPw.text?.toString().orEmpty()
            val c = confirmField.text?.toString().orEmpty()
            when {
                VaultCrypto.normalizeRecoveryKey(k).isEmpty() ->
                    error.text = "That recovery key doesn't look right. It has 32 letters and digits in 8 groups of 4."
                n.length < VaultStore.MIN_MASTER ->
                    error.text = "New master password must be at least ${VaultStore.MIN_MASTER} characters."
                n != c -> error.text = "The new passwords don't match."
                else -> {
                    val v = vault
                    if (v == null) {
                        error.text = "No vault exists yet."
                        return@actionButton
                    }
                    error.text = ""
                    toast("Recovering your vault…")
                    runTask({ store.recover(v, k, n) }) { res, err ->
                        if (err != null || res == null) {
                            error.text = friendlyMessage(err)
                            return@runTask
                        }
                        vault = res.first
                        shownRecovery = res.second
                        pendingMaster = n
                        recoveryReason = "Your vault was recovered. Your old recovery key no longer works; save this new one somewhere safe and offline."
                        recoveryAck = false
                        screen = Screen.SHOW_RECOVERY
                        render()
                    }
                }
            }
        }.apply {
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                topMargin = dp(16)
            }
        }
        body.addView(btn)
        addScrolling(rootLayout, scroll)
        return rootLayout
    }

    private fun unlockVault(v: VaultStore.VaultFile, secret: String, onError: (String) -> Unit) {
        toast("Unlocking…")
        runTask({
            val key = store.unlock(v, secret, VaultStore.SLOT_MASTER)
            try {
                key to store.entries(v, key)
            } catch (t: Throwable) {
                key.fill(0)
                throw t
            }
        }) { res, err ->
            if (err != null || res == null) {
                onError(friendlyMessage(err))
                return@runTask
            }
            wipeKey()
            dataKey = res.first
            entries = ArrayList(res.second)
            searchQuery = ""
            screen = Screen.UNLOCKED
            render()
        }
    }

    // ---------------- recovery key screen ----------------

    private fun buildShowRecovery(): View {
        val rootLayout = baseScreen("Save your recovery key") { handleRecoveryBack() }
        val (scroll, body) = scrollBody()
        body.addView(label("Your recovery key", 22f, palette.textInt, bold = true))
        body.addView(
            label(recoveryReason, 13.5f, palette.accentSoftInt).apply { setPadding(0, dp(6), 0, dp(12)) }
        )
        val keyView = label(shownRecovery, 18f, palette.textInt, bold = true).apply {
            typeface = Typeface.MONOSPACE
            gravity = Gravity.CENTER
            setTextIsSelectable(true)
            setLineSpacing(dp(4).toFloat(), 1f)
            letterSpacing = 0.03f
            background = roundedBg(palette.startBgInt, 12, palette.lineInt, 1)
            setPadding(dp(12), dp(16), dp(12), dp(16))
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        }
        body.addView(keyView)
        val copy = actionButton("Copy recovery key") { copySecret("recovery key", shownRecovery) }.apply {
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                topMargin = dp(12)
            }
        }
        body.addView(copy)
        body.addView(
            label(
                "Write it down or store it in an offline safe. Anyone with this key can unlock your vault, and WrenchBrowse cannot show it again.",
                13f, palette.mutedInt
            ).apply { setPadding(0, dp(12), 0, dp(6)) }
        )
        val ackSwitch = Switch(this).apply {
            isChecked = recoveryAck
            styleSwitch(this)
        }
        val ackRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, dp(8), 0, dp(4))
        }
        ackRow.addView(
            label("I have saved this recovery key", 14f, palette.textInt).apply {
                layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
            }
        )
        ackRow.addView(ackSwitch)
        body.addView(ackRow)
        val cont = actionButton("Continue", primary = true) {
            if (!recoveryAck || busy) return@actionButton
            onRecoveryAcknowledged()
        }.apply {
            isEnabled = recoveryAck
            alpha = if (recoveryAck) 1f else 0.45f
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                topMargin = dp(12)
            }
        }
        ackSwitch.setOnCheckedChangeListener { _, checked ->
            recoveryAck = checked
            cont.isEnabled = checked
            cont.alpha = if (checked) 1f else 0.45f
        }
        body.addView(cont)
        addScrolling(rootLayout, scroll)
        return rootLayout
    }

    private fun handleRecoveryBack() {
        if (dataKey != null) {
            shownRecovery = ""
            pendingMaster = null
            recoveryAck = false
            screen = Screen.UNLOCKED
            render()
            return
        }
        confirm(
            "Leave without saving?",
            "The recovery key is shown only once. You can still unlock with your master password, but if you lose that too the vault can't be recovered.",
            "Leave anyway"
        ) {
            shownRecovery = ""
            pendingMaster = null
            recoveryAck = false
            finish()
        }
    }

    private fun onRecoveryAcknowledged() {
        val v = vault
        val pm = pendingMaster
        if (dataKey == null && pm != null && v != null) {
            unlockVault(v, pm) { msg ->
                recoveryAck = false
                showDialog("Couldn't unlock", msg)
            }
        } else {
            shownRecovery = ""
            pendingMaster = null
            recoveryAck = false
            screen = Screen.UNLOCKED
            render()
        }
    }

    // ---------------- unlocked list ----------------

    private fun buildUnlocked(): View {
        val rootLayout = baseScreen("Passwords", showMenu = true) { lockAndFinish() }
        val body = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(14), dp(10), dp(14), 0)
        }
        val search = inputField("Search logins", InputType.TYPE_CLASS_TEXT)
        search.addTextChangedListener(object : android.text.TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
            override fun afterTextChanged(s: Editable?) {
                searchQuery = s?.toString().orEmpty()
                renderList()
            }
        })
        body.addView(search)
        val buttons = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, dp(10), 0, 0)
        }
        val add = actionButton("＋ Add") { openEditor(null) }
        val imp = actionButton("Import CSV") { pickCsv() }
        val gen = actionButton("Generator") {
            genForEditor = false
            genOptions = GenOptions()
            genResult = PasswordGen.generate(genOptions)
            screen = Screen.GENERATOR
            render()
        }
        for ((i, b) in listOf(add, imp, gen).withIndex()) {
            b.textSize = 13f
            b.layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
                if (i < 2) marginEnd = dp(6)
            }
            buttons.addView(b)
        }
        body.addView(buttons)
        val scroll = ScrollView(this)
        val list = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(0, dp(10), 0, dp(24))
        }
        scroll.addView(list)
        body.addView(scroll, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        listContainer = list
        renderList()
        rootLayout.addView(body, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        return rootLayout
    }

    private fun renderList() {
        val container = listContainer ?: return
        container.removeAllViews()
        if (entries.isEmpty()) {
            container.addView(
                label(
                    "No logins yet. Tap ＋ Add to create one, or Import CSV to bring in passwords from another browser.",
                    13.5f, palette.mutedInt
                ).apply { setPadding(dp(4), dp(18), dp(4), dp(8)) }
            )
            return
        }
        val q = searchQuery.trim()
        val shown = VaultModel.search(entries, q)
        if (shown.isEmpty()) {
            container.addView(
                label("No logins match \"$q\".", 13.5f, palette.mutedInt).apply {
                    setPadding(dp(4), dp(18), dp(4), dp(8))
                }
            )
            return
        }
        for (entry in shown) container.addView(buildEntryRow(entry))
    }

    private fun buildEntryRow(entry: VaultEntry): View {
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            background = roundedBg(palette.surfaceInt, 12, palette.lineInt, 1)
            setPadding(dp(12), dp(10), dp(4), dp(10))
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                bottomMargin = dp(8)
            }
            isClickable = true
            setOnClickListener { openEditor(entry) }
        }
        val texts = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        texts.addView(
            label((if (entry.favorite) "★ " else "") + entry.title, 15f, palette.textInt, bold = true).apply {
                maxLines = 1
                ellipsize = TextUtils.TruncateAt.END
            }
        )
        val sub = buildString {
            if (entry.username.isNotEmpty()) append(entry.username).append(" · ")
            append(VaultModel.displayHost(entry.url))
        }
        texts.addView(
            label(sub, 12f, palette.mutedInt).apply {
                maxLines = 1
                ellipsize = TextUtils.TruncateAt.END
            }
        )
        if (entry.tags.isNotEmpty()) {
            texts.addView(
                label(entry.tags.joinToString("  ") { "#$it" }, 11.5f, palette.accentSoftInt).apply {
                    maxLines = 1
                    ellipsize = TextUtils.TruncateAt.END
                }
            )
        }
        val star = label(if (entry.favorite) "★" else "☆", 20f, if (entry.favorite) palette.goldInt else palette.mutedInt).apply {
            gravity = Gravity.CENTER
            layoutParams = LinearLayout.LayoutParams(dp(38), dp(40))
            isClickable = true
            isFocusable = true
            contentDescription = if (entry.favorite) "Remove favorite" else "Mark favorite"
            setOnClickListener { toggleFavorite(entry) }
        }
        val copy = label("Copy", 12.5f, palette.accentSoftInt, bold = true).apply {
            gravity = Gravity.CENTER
            background = roundedBg(palette.surface2Int, 9, palette.lineInt, 1)
            setPadding(dp(10), dp(7), dp(10), dp(7))
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                marginStart = dp(2)
                marginEnd = dp(2)
            }
            isClickable = true
            isFocusable = true
            setOnClickListener { copySecret("password", entry.password) }
        }
        row.addView(texts)
        row.addView(star)
        row.addView(copy)
        return row
    }

    private fun toggleFavorite(entry: VaultEntry) {
        val candidate = ArrayList(entries)
        val idx = candidate.indexOfFirst { it.id == entry.id }
        if (idx < 0) return
        candidate[idx] = entry.copy(favorite = !entry.favorite)
        if (persistEntries(candidate)) renderList()
    }

    private fun persistEntries(candidate: List<VaultEntry> = entries): Boolean {
        val v = vault ?: return false
        val key = dataKey ?: return false
        return try {
            vault = store.saveEntries(v, key, candidate)
            entries = ArrayList(candidate)
            true
        } catch (e: VaultException) {
            toast(e.message ?: "Couldn't save the vault.")
            false
        }
    }

    // ---------------- vault options ----------------

    private fun showVaultMenu(anchor: View) {
        val popup = PopupMenu(dialogContext(), anchor)
        popup.menu.add(0, 1, 0, "Change master password")
        popup.menu.add(0, 2, 1, "Generate a new recovery key")
        popup.menu.add(0, 3, 2, "How to export a CSV from your old browser")
        popup.menu.add(0, 4, 3, "Why WrenchBrowse?")
        popup.menu.add(0, 5, 4, "Reset vault…")
        popup.setOnMenuItemClickListener { item ->
            when (item.itemId) {
                1 -> showChangeMasterDialog()
                2 -> confirmNewRecovery()
                3 -> showCsvGuide()
                4 -> startActivity(Intent(this, WhyActivity::class.java))
                5 -> confirmResetVault()
            }
            true
        }
        popup.show()
    }

    private fun showChangeMasterDialog() {
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(4), dp(20), 0)
        }
        val cur = inputField("Current master password", PASSWORD_TYPE)
        val n1 = inputField("New master password (at least ${VaultStore.MIN_MASTER} characters)", PASSWORD_TYPE)
        val n2 = inputField("Confirm new master password", PASSWORD_TYPE)
        val err = label("", 12.5f, palette.dangerInt).apply { setPadding(0, dp(8), 0, 0) }
        box.addView(cur)
        box.addView(n1)
        box.addView(n2)
        box.addView(err)
        val dlg = AlertDialog.Builder(this)
            .setTitle("Change master password")
            .setMessage("Only the key that protects your logins is rewrapped; your saved logins are not re-encrypted. Your existing recovery key still works.")
            .setView(box)
            .setPositiveButton("Change", null)
            .setNegativeButton(android.R.string.cancel, null)
            .create()
        dlg.setOnShowListener {
            dlg.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                if (busy) return@setOnClickListener
                val c = cur.text?.toString().orEmpty()
                val a = n1.text?.toString().orEmpty()
                val b = n2.text?.toString().orEmpty()
                when {
                    c.isEmpty() -> err.text = "Enter your current master password."
                    a.length < VaultStore.MIN_MASTER -> err.text = "New master password must be at least ${VaultStore.MIN_MASTER} characters."
                    a != b -> err.text = "The new passwords don't match."
                    else -> {
                        val v = vault
                        if (v == null) {
                            err.text = "No vault exists."
                            return@setOnClickListener
                        }
                        err.text = ""
                        dlg.getButton(AlertDialog.BUTTON_POSITIVE).isEnabled = false
                        runTask({ store.changeMaster(v, c, a) }) { res, e ->
                            try {
                                dlg.getButton(AlertDialog.BUTTON_POSITIVE).isEnabled = true
                            } catch (_: Exception) {
                            }
                            if (e != null || res == null) {
                                err.text = friendlyMessage(e)
                                return@runTask
                            }
                            vault = res
                            try {
                                dlg.dismiss()
                            } catch (_: Exception) {
                            }
                            toast("Master password changed. Your existing recovery key still works.")
                        }
                    }
                }
            }
        }
        dlg.show()
    }

    private fun confirmNewRecovery() {
        confirm(
            "Replace recovery key?",
            "Your old recovery key will stop working immediately. The new key is shown once, so make sure you can save it now.",
            "Replace"
        ) {
            val v = vault ?: return@confirm
            val key = dataKey ?: return@confirm
            if (busy) return@confirm
            toast("Creating new recovery key…")
            runTask({ store.regenerateRecoveryWithKey(v, key) }) { res, e ->
                if (e != null || res == null) {
                    showDialog("Couldn't create recovery key", friendlyMessage(e))
                    return@runTask
                }
                vault = res.first
                shownRecovery = res.second
                pendingMaster = null
                recoveryReason = "This replaces your previous recovery key, which no longer works. Save it somewhere safe and offline — it is shown only once."
                recoveryAck = false
                screen = Screen.SHOW_RECOVERY
                render()
            }
        }
    }

    private fun confirmResetVault() {
        val input = inputField("Type RESET", InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS).apply {
            typeface = Typeface.MONOSPACE
        }
        val dlg = AlertDialog.Builder(this)
            .setTitle("Reset vault")
            .setMessage("This permanently deletes your saved logins and recovery key on this device. Bookmarks, history and settings stay. Type RESET to continue.")
            .setView(input)
            .setPositiveButton("Reset vault", null)
            .setNegativeButton(android.R.string.cancel, null)
            .create()
        dlg.setOnShowListener {
            dlg.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                if (input.text?.toString()?.trim() != "RESET") {
                    input.error = "Type RESET exactly"
                    return@setOnClickListener
                }
                dlg.dismiss()
                store.delete()
                wipeKey()
                vault = null
                loadWarning = ""
                editing = null
                screen = Screen.SETUP
                render()
                toast("Vault reset")
            }
        }
        dlg.show()
    }

    private fun showCsvGuide() {
        val text = TextView(this).apply {
            this.text = CsvGuide.plainText()
            textSize = 13f
            setTextColor(palette.textInt)
            setLineSpacing(dp(3).toFloat(), 1f)
            setPadding(dp(20), dp(8), dp(20), dp(8))
            setTextIsSelectable(true)
        }
        val scroll = ScrollView(this).apply { addView(text) }
        AlertDialog.Builder(this)
            .setTitle("Export passwords as CSV")
            .setView(scroll)
            .setPositiveButton("Got it", null)
            .show()
    }

    // ---------------- editor ----------------

    private fun openEditor(entry: VaultEntry?) {
        editing = entry
        draft = if (entry == null) EditDraft() else EditDraft(
            title = entry.title,
            url = entry.url,
            username = entry.username,
            password = entry.password,
            notes = entry.notes,
            tags = entry.tags.joinToString(", "),
            favorite = entry.favorite,
        )
        screen = Screen.EDITOR
        render()
    }

    private fun buildEditor(): View {
        val existing = editing
        val isNew = existing == null
        val rootLayout = baseScreen(if (isNew) "Add login" else "Edit login") {
            editing = null
            screen = Screen.UNLOCKED
            render()
        }
        val (scroll, body) = scrollBody()
        val error = label("", 13f, palette.dangerInt).apply {
            visibility = View.GONE
            setPadding(0, 0, 0, dp(6))
        }
        body.addView(error)
        val titleF = inputField("Title (optional)", InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES, draft.title)
        val urlF = inputField("https://example.com", InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI, draft.url)
        val userF = inputField("Username or email", InputType.TYPE_CLASS_TEXT, draft.username)
        val passF = inputField("Password", PASSWORD_TYPE, draft.password)
        val notesF = inputField(
            "Notes (optional)",
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES,
            draft.notes, singleLine = false
        )
        val tagsF = inputField("Tags, separated by commas", InputType.TYPE_CLASS_TEXT, draft.tags)
        val favSwitch = Switch(this).apply {
            isChecked = draft.favorite
            styleSwitch(this)
        }
        fun captureDraft() {
            draft.title = titleF.text?.toString().orEmpty()
            draft.url = urlF.text?.toString().orEmpty()
            draft.username = userF.text?.toString().orEmpty()
            draft.password = passF.text?.toString().orEmpty()
            draft.notes = notesF.text?.toString().orEmpty()
            draft.tags = tagsF.text?.toString().orEmpty()
            draft.favorite = favSwitch.isChecked
        }
        fun showError(msg: String) {
            error.text = msg
            error.visibility = View.VISIBLE
        }

        body.addView(fieldLabel("Website address"))
        body.addView(urlF)
        body.addView(fieldLabel("Title"))
        body.addView(titleF)
        body.addView(fieldLabel("Username"))
        body.addView(userF)
        body.addView(fieldLabel("Password"))
        val passRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        passF.layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        val genBtn = actionButton("Generate") {
            captureDraft()
            genForEditor = true
            genOptions = GenOptions()
            genResult = PasswordGen.generate(genOptions)
            screen = Screen.GENERATOR
            render()
        }.apply {
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                marginStart = dp(8)
            }
        }
        passRow.addView(passF)
        passRow.addView(genBtn)
        body.addView(passRow)
        body.addView(fieldLabel("Notes"))
        body.addView(notesF)
        body.addView(fieldLabel("Tags"))
        body.addView(tagsF)
        val favRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, dp(10), 0, 0)
        }
        favRow.addView(
            label("Favorite", 14f, palette.textInt).apply {
                layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
            }
        )
        favRow.addView(favSwitch)
        body.addView(favRow)

        if (existing != null && existing.history.isNotEmpty()) {
            body.addView(linkButton("Password history (${existing.history.size})") { showHistoryDialog(existing.history) })
        }

        val save = actionButton("Save login", primary = true) {
            if (busy) return@actionButton
            val candidate = ArrayList(entries)
            val now = System.currentTimeMillis()
            try {
                val saved = if (existing == null) {
                    VaultModel.entryFromInput(
                        id = UUID.randomUUID().toString(),
                        title = titleF.text?.toString().orEmpty(),
                        url = urlF.text?.toString().orEmpty(),
                        username = userF.text?.toString().orEmpty(),
                        password = passF.text?.toString().orEmpty(),
                        notes = notesF.text?.toString().orEmpty(),
                        tags = VaultModel.tagsFromText(tagsF.text?.toString()),
                        favorite = favSwitch.isChecked,
                        now = now,
                    )
                } else {
                    VaultModel.applyEdit(
                        existing,
                        title = titleF.text?.toString().orEmpty(),
                        url = urlF.text?.toString().orEmpty(),
                        username = userF.text?.toString().orEmpty(),
                        password = passF.text?.toString().orEmpty(),
                        notes = notesF.text?.toString().orEmpty(),
                        tags = VaultModel.tagsFromText(tagsF.text?.toString()),
                        favorite = favSwitch.isChecked,
                        now = now,
                    )
                }
                if (existing == null) {
                    candidate.add(saved)
                } else {
                    val idx = candidate.indexOfFirst { it.id == existing.id }
                    if (idx >= 0) candidate[idx] = saved else candidate.add(saved)
                }
            } catch (e: VaultException) {
                showError(e.message ?: "Check the form.")
                return@actionButton
            }
            if (!persistEntries(candidate)) {
                showError("Couldn't save the vault.")
                return@actionButton
            }
            editing = null
            screen = Screen.UNLOCKED
            render()
        }.apply {
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                topMargin = dp(18)
            }
        }
        body.addView(save)

        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, dp(8), 0, 0)
        }
        val copy = actionButton("Copy password") {
            val p = passF.text?.toString().orEmpty()
            if (p.isEmpty()) toast("Password is empty") else copySecret("password", p)
        }
        copy.layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        row.addView(copy)
        if (existing != null) {
            val del = actionButton("Delete") {
                confirm("Delete login?", "Remove \"${existing.title}\" from your vault? This can't be undone.", "Delete") {
                    val candidate = entries.filter { it.id != existing.id }
                    if (persistEntries(candidate)) {
                        editing = null
                        screen = Screen.UNLOCKED
                        render()
                    }
                }
            }.apply {
                setTextColor(palette.dangerInt)
                background = roundedBg(palette.surface2Int, 12, palette.dangerInt, 1)
                layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
                    marginStart = dp(8)
                }
            }
            row.addView(del)
        }
        body.addView(row)
        body.addView(
            label("Entries are encrypted on this device with your vault key. Nothing is uploaded.", 12f, palette.mutedInt).apply {
                setPadding(0, dp(12), 0, 0)
            }
        )
        addScrolling(rootLayout, scroll)
        return rootLayout
    }

    private fun showHistoryDialog(history: List<PasswordChange>) {
        val fmt = DateFormat.getDateInstance(DateFormat.MEDIUM)
        val items = history.reversed().map { h ->
            val date = if (h.changedAt > 0L) fmt.format(Date(h.changedAt)) else "Earlier password"
            "••••••••  ·  $date  (tap to copy)"
        }.toTypedArray()
        AlertDialog.Builder(this)
            .setTitle("Password history")
            .setItems(items) { _, which ->
                val h = history.reversed().getOrNull(which) ?: return@setItems
                copySecret("old password", h.password)
            }
            .setNegativeButton(android.R.string.cancel, null)
            .show()
    }

    // ---------------- generator ----------------

    private fun buildGenerator(): View {
        val rootLayout = baseScreen("Generator") {
            screen = if (genForEditor) Screen.EDITOR else Screen.UNLOCKED
            render()
        }
        val (scroll, body) = scrollBody()
        val initial = genResult ?: PasswordGen.generate(genOptions).also { genResult = it }

        val output = label(initial.password, 18f, palette.textInt, bold = true).apply {
            typeface = Typeface.MONOSPACE
            setTextIsSelectable(true)
            background = roundedBg(palette.startBgInt, 12, palette.lineInt, 1)
            setPadding(dp(14), dp(14), dp(14), dp(14))
            setLineSpacing(dp(4).toFloat(), 1f)
        }
        body.addView(output)
        val bar = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 100
            progressTintList = ColorStateList.valueOf(palette.accentInt)
            progressBackgroundTintList = ColorStateList.valueOf(palette.surface2Int)
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(8)).apply {
                topMargin = dp(12)
            }
        }
        body.addView(bar)
        val strengthLabel = label("", 12.5f, palette.mutedInt).apply { setPadding(0, dp(6), 0, 0) }
        body.addView(strengthLabel)

        fun refreshOutput() {
            val r = genResult ?: return
            output.text = r.password
            bar.progress = arrayOf(8, 30, 55, 80, 100)[r.strength.score.coerceIn(0, 4)]
            strengthLabel.text = "Strength: ${r.strength.label} · ~${r.strength.bits} bits"
        }
        fun regenerate() {
            genResult = PasswordGen.generate(genOptions)
            refreshOutput()
        }
        refreshOutput()

        val actions = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, dp(12), 0, 0)
        }
        val regen = actionButton("Regenerate") { regenerate() }
        val copy = actionButton("Copy") {
            genResult?.let { copySecret("generated password", it.password) }
        }
        val actionList = ArrayList<TextView>()
        actionList.add(regen)
        actionList.add(copy)
        if (genForEditor) {
            actionList.add(actionButton("Use in form", primary = true) {
                val r = genResult ?: return@actionButton
                draft.password = r.password
                screen = Screen.EDITOR
                render()
            })
        }
        for ((i, b) in actionList.withIndex()) {
            b.textSize = 13f
            b.layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
                if (i < actionList.size - 1) marginEnd = dp(6)
            }
            actions.addView(b)
        }
        body.addView(actions)

        body.addView(sectionLabel("MODE"))
        val modeRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        val isPhrase = genOptions.mode == "passphrase"
        fun modeButton(text: String, selected: Boolean, onClick: () -> Unit): TextView =
            label(text, 13.5f, if (selected) palette.accentInkInt else palette.textInt, bold = true).apply {
                gravity = Gravity.CENTER
                background = if (selected) primaryBg() else roundedBg(palette.surface2Int, 12, palette.lineStrongInt, 1)
                isClickable = true
                isFocusable = true
                setPadding(dp(10), dp(10), dp(10), dp(10))
                setOnClickListener { onClick() }
            }
        val randBtn = modeButton("Random password", !isPhrase) {
            if (genOptions.mode != "random") {
                genOptions = genOptions.copy(mode = "random")
                genResult = null
                render()
            }
        }.apply { layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply { marginEnd = dp(6) } }
        val phraseBtn = modeButton("Passphrase", isPhrase) {
            if (genOptions.mode != "passphrase") {
                genOptions = genOptions.copy(mode = "passphrase")
                genResult = null
                render()
            }
        }.apply { layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f) }
        modeRow.addView(randBtn)
        modeRow.addView(phraseBtn)
        body.addView(modeRow)

        if (!isPhrase) {
            body.addView(sectionLabel("LENGTH"))
            val lenLabel = label("${genOptions.length} characters", 13.5f, palette.textInt, bold = true)
            body.addView(lenLabel)
            val lenBar = SeekBar(this).apply {
                max = PasswordGen.MAX_LENGTH - PasswordGen.MIN_LENGTH
                progress = genOptions.length - PasswordGen.MIN_LENGTH
                progressTintList = ColorStateList.valueOf(palette.accentInt)
                thumbTintList = ColorStateList.valueOf(palette.accentInt)
                progressBackgroundTintList = ColorStateList.valueOf(palette.lineStrongInt)
                setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                    override fun onProgressChanged(seekBar: SeekBar?, progress: Int, fromUser: Boolean) {
                        if (!fromUser) return
                        genOptions = genOptions.copy(length = PasswordGen.MIN_LENGTH + progress)
                        lenLabel.text = "${genOptions.length} characters"
                        regenerate()
                    }
                    override fun onStartTrackingTouch(seekBar: SeekBar?) {}
                    override fun onStopTrackingTouch(seekBar: SeekBar?) {}
                })
            }
            body.addView(lenBar)
            body.addView(sectionLabel("CHARACTERS"))
            fun toggleRow(title: String, checked: Boolean, onChange: (Boolean) -> Boolean) {
                val sw = Switch(this).apply {
                    isChecked = checked
                    styleSwitch(this)
                }
                val row = LinearLayout(this).apply {
                    orientation = LinearLayout.HORIZONTAL
                    gravity = Gravity.CENTER_VERTICAL
                    setPadding(0, dp(2), 0, dp(2))
                }
                row.addView(
                    label(title, 14f, palette.textInt).apply {
                        layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
                    }
                )
                row.addView(sw)
                sw.setOnCheckedChangeListener { _, value ->
                    if (!onChange(value)) {
                        sw.isChecked = !value
                        return@setOnCheckedChangeListener
                    }
                    regenerate()
                }
                body.addView(row)
            }
            toggleRow("Lowercase letters (a-z)", genOptions.lowercase) { v ->
                val next = genOptions.copy(lowercase = v)
                if (!next.lowercase && !next.uppercase && !next.numbers && !next.symbols) return@toggleRow false
                genOptions = next
                true
            }
            toggleRow("Uppercase letters (A-Z)", genOptions.uppercase) { v ->
                val next = genOptions.copy(uppercase = v)
                if (!next.lowercase && !next.uppercase && !next.numbers && !next.symbols) return@toggleRow false
                genOptions = next
                true
            }
            toggleRow("Numbers (0-9)", genOptions.numbers) { v ->
                val next = genOptions.copy(numbers = v)
                if (!next.lowercase && !next.uppercase && !next.numbers && !next.symbols) return@toggleRow false
                genOptions = next
                true
            }
            toggleRow("Symbols (!@#$…)", genOptions.symbols) { v ->
                val next = genOptions.copy(symbols = v)
                if (!next.lowercase && !next.uppercase && !next.numbers && !next.symbols) return@toggleRow false
                genOptions = next
                true
            }
            toggleRow("Exclude look-alike characters (i l 1 L I 0 O)", genOptions.excludeAmbiguous) { v ->
                genOptions = genOptions.copy(excludeAmbiguous = v)
                true
            }
        } else {
            body.addView(sectionLabel("WORDS"))
            val wordLabel = label("${genOptions.words} words", 13.5f, palette.textInt, bold = true)
            body.addView(wordLabel)
            val wordBar = SeekBar(this).apply {
                max = PasswordGen.MAX_WORDS - PasswordGen.MIN_WORDS
                progress = genOptions.words - PasswordGen.MIN_WORDS
                progressTintList = ColorStateList.valueOf(palette.accentInt)
                thumbTintList = ColorStateList.valueOf(palette.accentInt)
                progressBackgroundTintList = ColorStateList.valueOf(palette.lineStrongInt)
                setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                    override fun onProgressChanged(seekBar: SeekBar?, progress: Int, fromUser: Boolean) {
                        if (!fromUser) return
                        genOptions = genOptions.copy(words = PasswordGen.MIN_WORDS + progress)
                        wordLabel.text = "${genOptions.words} words"
                        regenerate()
                    }
                    override fun onStartTrackingTouch(seekBar: SeekBar?) {}
                    override fun onStopTrackingTouch(seekBar: SeekBar?) {}
                })
            }
            body.addView(wordBar)
            body.addView(sectionLabel("OPTIONS"))
            val sepRow = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                setPadding(0, dp(2), 0, dp(2))
            }
            fun separatorLabel(sep: String): String = when (sep) {
                " " -> "Space"
                "" -> "None"
                else -> "\"$sep\""
            }
            val sepValue = label(separatorLabel(genOptions.separator), 13f, palette.accentSoftInt, bold = true).apply {
                background = roundedBg(palette.surface2Int, 9, palette.lineInt, 1)
                setPadding(dp(10), dp(7), dp(10), dp(7))
                isClickable = true
                isFocusable = true
            }
            sepRow.addView(
                label("Separator", 14f, palette.textInt).apply {
                    layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
                }
            )
            sepRow.addView(sepValue)
            sepValue.setOnClickListener {
                val idx = PasswordGen.SEPARATORS.indexOf(genOptions.separator).coerceAtLeast(0)
                val next = PasswordGen.SEPARATORS[(idx + 1) % PasswordGen.SEPARATORS.size]
                genOptions = genOptions.copy(separator = next)
                sepValue.text = separatorLabel(next)
                regenerate()
            }
            body.addView(sepRow)
            val capSwitch = Switch(this).apply {
                isChecked = genOptions.capitalize
                styleSwitch(this)
            }
            val capRow = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                setPadding(0, dp(4), 0, dp(2))
            }
            capRow.addView(
                label("Capitalize words", 14f, palette.textInt).apply {
                    layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
                }
            )
            capRow.addView(capSwitch)
            capSwitch.setOnCheckedChangeListener { _, checked ->
                genOptions = genOptions.copy(capitalize = checked)
                regenerate()
            }
            body.addView(capRow)
        }
        body.addView(
            label(
                "Generated offline with this phone's secure random generator. Nothing is sent anywhere.",
                12f, palette.mutedInt
            ).apply { setPadding(0, dp(16), 0, 0) }
        )
        addScrolling(rootLayout, scroll)
        return rootLayout
    }

    // ---------------- CSV import ----------------

    private fun pickCsv() {
        if (busy) return
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "*/*"
        }
        try {
            startActivityForResult(intent, REQ_IMPORT_CSV)
        } catch (_: Exception) {
            toast("No file picker found on this device")
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode == REQ_IMPORT_CSV) {
            if (resultCode == Activity.RESULT_OK) {
                val uri = data?.data
                if (uri != null && screen == Screen.UNLOCKED && dataKey != null) {
                    toast("Reading CSV…")
                    Thread {
                        var text: String? = null
                        var err: Throwable? = null
                        try {
                            text = readCsvText(uri)
                        } catch (t: Throwable) {
                            err = t
                        }
                        mainHandler.post {
                            if (isFinishing || isDestroyed) return@post
                            if (screen != Screen.UNLOCKED || dataKey == null) return@post
                            val t = text
                            if (err != null || t == null) showDialog("Import failed", friendlyMessage(err)) else handleCsvText(t)
                        }
                    }.start()
                }
            }
            return
        }
        super.onActivityResult(requestCode, resultCode, data)
    }

    private fun readCsvText(uri: Uri): String {
        val input = try {
            contentResolver.openInputStream(uri)
        } catch (_: Exception) {
            null
        } ?: throw VaultException("Couldn't open that file.")
        input.use { stream ->
            val reader = stream.bufferedReader(Charsets.UTF_8)
            val sb = StringBuilder()
            val buf = CharArray(8192)
            while (true) {
                val n = reader.read(buf)
                if (n < 0) break
                sb.append(buf, 0, n)
                if (sb.length > MAX_CSV_CHARS) throw VaultException("That file is too large to be a passwords CSV.")
            }
            return sb.toString()
        }
    }

    private fun handleCsvText(text: String) {
        val result = try {
            VaultModel.importCsvEntries(text)
        } catch (e: VaultException) {
            showDialog("Import failed", e.message ?: "That file isn't a passwords CSV.")
            return
        }
        val candidate = ArrayList(entries)
        var added = 0
        var duplicates = 0
        var full = 0
        for (e in result.entries) {
            if (candidate.size >= VaultModel.MAX_ENTRIES) {
                full++
                continue
            }
            if (VaultModel.isDuplicate(candidate, e)) {
                duplicates++
                continue
            }
            candidate.add(e.copy(id = UUID.randomUUID().toString()))
            added++
        }
        if (added > 0 && !persistEntries(candidate)) return
        val msg = buildString {
            append("Imported ").append(added).append(if (added == 1) " login." else " logins.")
            val extra = ArrayList<String>()
            if (result.skipped > 0) extra.add("${result.skipped} invalid row${if (result.skipped == 1) "" else "s"}")
            if (duplicates > 0) extra.add("$duplicates duplicate${if (duplicates == 1) "" else "s"}")
            if (full > 0) extra.add("$full over the ${VaultModel.MAX_ENTRIES}-login limit")
            if (extra.isNotEmpty()) append(" Skipped ").append(extra.joinToString(", ")).append(".")
            if (added > 0) append("\n\nThe CSV file was plain text. Delete it from Downloads or Files now and empty the Trash or Recycle Bin.")
        }
        if (added > 0) renderList()
        showDialog("Import complete", msg)
    }
}
