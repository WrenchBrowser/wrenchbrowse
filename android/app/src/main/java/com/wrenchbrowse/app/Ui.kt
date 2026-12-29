package com.wrenchbrowse.app

import android.content.Context
import android.graphics.Typeface
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.ViewGroup
import android.widget.ImageButton
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView

fun Context.dp(value: Int): Int = (value * resources.displayMetrics.density + 0.5f).toInt()

fun Context.appColor(id: Int): Int = AppearanceManager.color(this, id)

fun Context.primaryBg(): GradientDrawable = GradientDrawable(
    GradientDrawable.Orientation.LEFT_RIGHT,
    intArrayOf(appColor(R.color.accent_gradient_start), appColor(R.color.accent)),
).apply { cornerRadius = dp(12).toFloat() }

fun Context.roundedBg(fill: Int, radiusDp: Int, stroke: Int? = null, strokeDp: Int = 1): GradientDrawable {
    val g = GradientDrawable()
    g.shape = GradientDrawable.RECTANGLE
    g.setColor(fill)
    g.cornerRadius = dp(radiusDp).toFloat()
    if (stroke != null) g.setStroke(dp(strokeDp), stroke)
    return g
}

fun Context.ovalBg(fill: Int): GradientDrawable = GradientDrawable().apply {
    shape = GradientDrawable.OVAL
    setColor(fill)
}

fun Context.selectableBg(): Drawable? {
    val out = TypedValue()
    if (!theme.resolveAttribute(android.R.attr.selectableItemBackgroundBorderless, out, true)) return null
    return getDrawable(out.resourceId)
}

fun Context.label(text: String, sizeSp: Float, color: Int, bold: Boolean = false): TextView = TextView(this).apply {
    this.text = text
    textSize = sizeSp
    setTextColor(color)
    if (bold) setTypeface(typeface, Typeface.BOLD)
}

fun Context.iconButton(iconRes: Int, description: String, tint: Int, onClick: () -> Unit): ImageButton =
    ImageButton(this).apply {
        setImageResource(iconRes)
        setColorFilter(tint)
        background = selectableBg()
        contentDescription = description
        scaleType = ImageView.ScaleType.CENTER_INSIDE
        setPadding(dp(9), dp(9), dp(9), dp(9))
        setOnClickListener { onClick() }
    }

fun Context.topBar(title: String, onBack: () -> Unit): LinearLayout {
    val bar = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        setBackgroundColor(appColor(R.color.surface))
        setPadding(dp(4), 0, dp(8), 0)
        layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(56))
    }
    val back = iconButton(R.drawable.ic_arrow_back, getString(R.string.back), appColor(R.color.text), onBack).apply {
        layoutParams = LinearLayout.LayoutParams(dp(44), dp(44))
    }
    val titleView = label(title, 19f, appColor(R.color.text), bold = true).apply {
        maxLines = 1
        ellipsize = TextUtils.TruncateAt.END
        layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply { marginStart = dp(6) }
    }
    bar.addView(back)
    bar.addView(titleView)
    return bar
}
