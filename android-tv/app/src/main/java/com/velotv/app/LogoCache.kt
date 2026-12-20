package com.velotv.app

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.LruCache
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.net.HttpURLConnection
import java.net.URL

/**
 * Zero-dependency logo loader capped to 36 downsampled bitmaps (~1 MB total RAM).
 */
object LogoCache {
    private val cache = LruCache<String, ImageBitmap>(36)
    private val failedUrls = HashSet<String>(128)

    fun getCached(url: String): ImageBitmap? = if (url.isEmpty()) null else cache.get(url)

    suspend fun load(url: String): ImageBitmap? {
        if (url.isEmpty() || failedUrls.contains(url)) return null
        cache.get(url)?.let { return it }

        return withContext(Dispatchers.IO) {
            runCatching {
                val conn = (URL(url).openConnection() as HttpURLConnection).apply {
                    connectTimeout = 3500
                    readTimeout = 4000
                }
                try {
                    if (conn.responseCode !in 200..299) {
                        failedUrls.add(url)
                        return@withContext null
                    }
                    val bytes = conn.inputStream.use { it.readBytes() }
                    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
                    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) {
                        failedUrls.add(url)
                        return@withContext null
                    }

                    val targetPx = 80
                    var sample = 1
                    while (bounds.outWidth / (sample * 2) >= targetPx && bounds.outHeight / (sample * 2) >= targetPx) {
                        sample *= 2
                    }

                    val opts = BitmapFactory.Options().apply {
                        inSampleSize = sample
                        inPreferredConfig = Bitmap.Config.RGB_565
                    }
                    val bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, opts)
                        ?: return@withContext null
                    val img = bmp.asImageBitmap()
                    cache.put(url, img)
                    img
                } finally {
                    conn.disconnect()
                }
            }.getOrElse {
                failedUrls.add(url)
                null
            }
        }
    }
}
