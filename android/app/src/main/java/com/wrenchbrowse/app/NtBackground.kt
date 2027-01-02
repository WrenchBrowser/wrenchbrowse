package com.wrenchbrowse.app

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import java.io.File
import java.io.FileOutputStream
import java.util.Base64
import kotlin.math.max

/**
 * Local New Tab background image storage. Picked photos are decoded, rotated upright, shrunk to a
 * sane size and re-encoded as JPEG inside the app's private files directory. Nothing is uploaded and
 * the file is only ever shown to the local New Tab page as a data: URL (so the page still needs no
 * file or network access).
 */
object NtBackground {
    const val FILE_NAME = "nt-bg.jpg"
    const val MAX_DIM = 1920
    const val MAX_EMBED_BYTES = 6 * 1024 * 1024
    private const val TEMP_NAME = "$FILE_NAME.tmp"

    fun validFileName(name: String?): Boolean = name == FILE_NAME

    /** Largest power-of-two inSampleSize that keeps the longest side at or below maxDim. */
    fun sampleSizeFor(width: Int, height: Int, maxDim: Int = MAX_DIM): Int {
        val longest = max(width, height)
        if (longest <= 0 || maxDim <= 0) return 1
        var sample = 1
        while (longest / sample > maxDim) sample *= 2
        return sample
    }

    /** Degrees to rotate clockwise for an EXIF orientation constant. */
    fun orientationDegrees(orientation: Int): Int = when (orientation) {
        6 -> 90   // ORIENTATION_ROTATE_90
        3 -> 180  // ORIENTATION_ROTATE_180
        8 -> 270  // ORIENTATION_ROTATE_270
        else -> 0
    }

    fun dataUrlFor(name: String?, bytes: ByteArray?): String? {
        if (!validFileName(name) || bytes == null || bytes.isEmpty() || bytes.size > MAX_EMBED_BYTES) return null
        return "data:image/jpeg;base64," + Base64.getEncoder().encodeToString(bytes)
    }

    fun fileFor(context: Context, name: String): File? =
        if (validFileName(name)) File(context.filesDir, name) else null

    fun hasImage(context: Context, prefs: Prefs): Boolean {
        val f = fileFor(context, prefs.ntBgFile) ?: return false
        return try {
            f.isFile && f.length() in 1..MAX_EMBED_BYTES.toLong()
        } catch (_: Exception) {
            false
        }
    }

    fun loadDataUrl(context: Context, prefs: Prefs): String? {
        val f = fileFor(context, prefs.ntBgFile) ?: return null
        return try {
            if (!f.isFile) return null
            val len = f.length()
            if (len <= 0 || len > MAX_EMBED_BYTES) return null
            dataUrlFor(prefs.ntBgFile, f.readBytes())
        } catch (_: Exception) {
            null
        }
    }

    /**
     * Imports a picked image into private storage. Returns true when a valid image was written.
     * The previous image is kept if decoding or writing fails.
     */
    fun importImage(context: Context, prefs: Prefs, uri: Uri): Boolean {
        val resolver = context.contentResolver
        return try {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            // decodeStream always returns null when inJustDecodeBounds is set; the dimensions land in
            // bounds. Do not treat that null as a failed open, or every picked image is rejected.
            val boundsStream = resolver.openInputStream(uri) ?: return false
            boundsStream.use { BitmapFactory.decodeStream(it, null, bounds) }
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return false

            var degrees = 0
            try {
                resolver.openInputStream(uri)?.use { input ->
                    val exif = ExifInterface(input)
                    val raw = exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
                    degrees = orientationDegrees(raw)
                }
            } catch (_: Exception) {
                degrees = 0
            }

            val opts = BitmapFactory.Options().apply {
                inSampleSize = sampleSizeFor(bounds.outWidth, bounds.outHeight)
            }
            val decoded = resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opts) } ?: return false
            val upright: Bitmap = if (degrees != 0) {
                val matrix = Matrix().apply { postRotate(degrees.toFloat()) }
                Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, matrix, true)
            } else {
                decoded
            }

            val tmp = File(context.filesDir, TEMP_NAME)
            var wrote = false
            for (quality in intArrayOf(84, 70, 55)) {
                FileOutputStream(tmp).use { out ->
                    wrote = upright.compress(Bitmap.CompressFormat.JPEG, quality, out)
                }
                if (wrote && tmp.length() in 1..MAX_EMBED_BYTES.toLong()) break
                wrote = false
            }
            if (!wrote) {
                try { tmp.delete() } catch (_: Exception) {}
                return false
            }
            val dest = File(context.filesDir, FILE_NAME)
            if (dest.exists()) {
                if (!tmp.renameTo(dest)) {
                    // Fall back to copying over the old file if an atomic rename is not possible.
                    tmp.copyTo(dest, overwrite = true)
                    tmp.delete()
                }
            } else if (!tmp.renameTo(dest)) {
                tmp.copyTo(dest, overwrite = true)
                tmp.delete()
            }
            if (!dest.isFile || dest.length() <= 0) return false
            prefs.ntBgFile = FILE_NAME
            true
        } catch (_: Exception) {
            try { File(context.filesDir, TEMP_NAME).delete() } catch (_: Exception) {}
            false
        }
    }

    /** Deletes the stored background and falls back to theme colours if it was selected. */
    fun remove(context: Context, prefs: Prefs) {
        try {
            File(context.filesDir, FILE_NAME).delete()
            File(context.filesDir, TEMP_NAME).delete()
        } catch (_: Exception) {
        }
        if (prefs.ntBgFile.isNotEmpty()) prefs.ntBgFile = ""
        val cur = prefs.appearance()
        if (cur.ntBackground == "image") prefs.setAppearance(cur.copy(ntBackground = "theme"))
    }
}
