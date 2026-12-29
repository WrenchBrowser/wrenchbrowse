package com.wrenchbrowse.app

import android.app.Activity
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.view.ContextThemeWrapper
import android.view.View
import android.view.ViewGroup
import android.widget.ImageView
import android.widget.Switch
import android.widget.TextView

/**
 * Process-local appearance glue: reads the saved appearance from SharedPreferences, maps theme
 * ids to generated Android theme styles and applies the resolved palette to views. Everything is
 * local; nothing here touches the network.
 */
object AppearanceManager {
    @Volatile
    private var current: Palette = Palette(Appearance.DEFAULTS)

    fun refresh(context: Context) {
        current = Palette(Prefs(context.applicationContext).appearance())
    }

    fun palette(): Palette = current

    fun themeRes(themeId: String): Int = when (themeId) {
        "midnight" -> R.style.Theme_WrenchBrowse_Midnight
        "forest" -> R.style.Theme_WrenchBrowse_Forest
        "ember" -> R.style.Theme_WrenchBrowse_Ember
        "light" -> R.style.Theme_WrenchBrowse_Light
        else -> R.style.Theme_WrenchBrowse
    }

    /** Reads prefs, selects the matching static theme (for dialogs, switches, text cursors) and returns the palette. */
    fun applyTheme(activity: Activity): Palette {
        refresh(activity)
        val p = current
        activity.setTheme(themeRes(p.appearance.theme))
        return p
    }

    @Suppress("DEPRECATION")
    fun applySystemBars(activity: Activity, p: Palette = current) {
        val window = activity.window
        window.statusBarColor = p.bgInt
        window.navigationBarColor = p.bgInt
        var flags = window.decorView.systemUiVisibility
        val lightStatus = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
        val lightNav = View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
        flags = if (p.dark) flags and lightStatus.inv() and lightNav.inv() else flags or lightStatus or lightNav
        window.decorView.systemUiVisibility = flags
    }

    fun color(context: Context, resId: Int): Int = colorOf(current, resId) ?: context.getColor(resId)

    fun colorOf(p: Palette, resId: Int): Int? = when (resId) {
        R.color.bg -> p.bgInt
        R.color.surface -> p.surfaceInt
        R.color.surface2 -> p.surface2Int
        R.color.line -> p.lineInt
        R.color.line_strong -> p.lineStrongInt
        R.color.text -> p.textInt
        R.color.muted -> p.mutedInt
        R.color.accent -> p.accentInt
        R.color.accent_soft -> p.accentSoftInt
        R.color.accent_gradient_start -> p.accentGradStartInt
        R.color.icon_ink -> p.accentInkInt
        R.color.green -> p.greenInt
        R.color.private_surface -> p.privateSurfaceInt
        R.color.private_bar -> p.privateBarInt
        R.color.private_line -> p.privateLineInt
        R.color.private_accent -> p.privateAccentInt
        R.color.private_text -> p.privateTextInt
        R.color.scrim -> p.scrimInt
        else -> null
    }
}

/** Context wrapped with the current appearance theme, for AlertDialogs and PopupMenus. */
fun Context.dialogContext(): Context =
    ContextThemeWrapper(this, AppearanceManager.themeRes(AppearanceManager.palette().appearance.theme))

/**
 * Base activity that applies the chosen theme before the content view is inflated, styles
 * system bars and restyles tagged views from the runtime palette (so custom accents and live
 * theme changes reach XML layouts too).
 */
abstract class ThemedActivity : Activity() {
    protected var palette: Palette = Palette(Appearance.DEFAULTS)
        private set

    override fun onCreate(savedInstanceState: Bundle?) {
        palette = AppearanceManager.applyTheme(this)
        super.onCreate(savedInstanceState)
    }

    /** Swaps in a freshly resolved palette (used by BrowserActivity for live restyles). */
    protected fun setPalette(p: Palette) {
        palette = p
    }

    override fun setContentView(layoutResID: Int) {
        super.setContentView(layoutResID)
        styleContent()
    }

    override fun setContentView(view: View) {
        super.setContentView(view)
        styleContent()
    }

    private fun styleContent() {
        AppearanceManager.applySystemBars(this, palette)
        AppearanceStyler.apply(findViewById(android.R.id.content), palette)
    }
}

/**
 * Applies palette-driven styles to views marked with `android:tag` in XML (for example
 * `bg_primary|fg_ink`). Compound tags are separated by `|`. Called after inflation and again
 * whenever BrowserActivity has to restyle live without recreating its tabs.
 */
object AppearanceStyler {
    fun apply(root: View, p: Palette = AppearanceManager.palette()) {
        val tag = root.tag as? String
        if (!tag.isNullOrEmpty()) {
            for (part in tag.split('|')) applyTag(root, part.trim(), p)
        }
        if (root is ViewGroup) {
            for (i in 0 until root.childCount) apply(root.getChildAt(i), p)
        }
    }

    private fun applyTag(v: View, tag: String, p: Palette) {
        val ctx = v.context
        when (tag) {
            "bg_bg" -> v.setBackgroundColor(p.bgInt)
            "bg_surface" -> v.setBackgroundColor(p.surfaceInt)
            "bg_surface2" -> v.setBackgroundColor(p.surface2Int)
            "bg_private_bar" -> v.setBackgroundColor(p.privateBarInt)
            "bg_private_surface" -> v.setBackgroundColor(p.privateSurfaceInt)
            "bg_start" -> v.setBackgroundColor(p.startBgInt)
            "bg_primary" -> v.background = GradientDrawable(
                GradientDrawable.Orientation.LEFT_RIGHT,
                intArrayOf(p.accentGradStartInt, p.accentInt),
            ).apply { cornerRadius = ctx.dp(12).toFloat() }
            "bg_ghost" -> v.background = ctx.roundedBg(p.surface2Int, 12, p.lineStrongInt, 1)
            "bg_card" -> v.background = ctx.roundedBg(p.surfaceInt, 16, p.lineInt, 1)
            "bg_field" -> v.background = ctx.roundedBg(p.startBgInt, 10, p.lineInt, 1)
            "bg_address" -> v.background = ctx.roundedBg(p.startBgInt, 22, p.lineInt, 1)
            "bg_private" -> v.background = ctx.roundedBg(p.privateSurfaceInt, 12, p.privateLineInt, 1)
            "bg_pill" -> v.background = ctx.roundedBg(p.accentPillBgInt, 999, p.accentPillBorderInt, 1)
            "bg_badge" -> v.background = ctx.ovalBg(p.accentInt)

            "fg_text" -> (v as? TextView)?.setTextColor(p.textInt)
            "fg_muted" -> (v as? TextView)?.setTextColor(p.mutedInt)
            "fg_accent" -> (v as? TextView)?.setTextColor(p.accentInt)
            "fg_accent_soft" -> (v as? TextView)?.setTextColor(p.accentSoftInt)
            "fg_ink" -> (v as? TextView)?.setTextColor(p.accentInkInt)
            "fg_private_text" -> (v as? TextView)?.setTextColor(p.privateTextInt)
            "fg_green" -> (v as? TextView)?.setTextColor(p.greenInt)
            "hint_muted" -> (v as? TextView)?.setHintTextColor(p.mutedInt)

            "tint_text" -> (v as? ImageView)?.imageTintList = ColorStateList.valueOf(p.textInt)
            "tint_accent" -> (v as? ImageView)?.imageTintList = ColorStateList.valueOf(p.accentInt)
            "tint_control" -> (v as? ImageView)?.imageTintList = controlTint(p)
            "switch_accent" -> (v as? Switch)?.let { sw ->
                val states = arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf())
                sw.thumbTintList = ColorStateList(states, intArrayOf(p.accentInt, p.mutedInt))
                sw.trackTintList = ColorStateList(
                    states,
                    intArrayOf(ColorMath.alpha(p.accentInt, 0.55f), ColorMath.alpha(p.lineInt, 0.7f)),
                )
            }
        }
    }

    fun controlTint(p: Palette): ColorStateList = ColorStateList(
        arrayOf(intArrayOf(-android.R.attr.state_enabled), intArrayOf()),
        intArrayOf(ColorMath.alpha(p.mutedInt, 0.55f), p.textInt),
    )
}
