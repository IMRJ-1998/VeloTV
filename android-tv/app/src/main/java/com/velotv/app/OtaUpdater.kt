package com.velotv.app

import android.content.Context
import android.content.Intent
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

object OtaUpdater {
    private const val RELEASES_API = "https://api.github.com/repos/IMRJ-1998/VeloTV/releases/latest"

    suspend fun checkLatestRelease(): OtaRelease? = withContext(Dispatchers.IO) {
        runCatching {
            val conn = (URL(RELEASES_API).openConnection() as HttpURLConnection).apply {
                connectTimeout = 4000
                readTimeout = 5000
                setRequestProperty("Accept", "application/vnd.github+json")
            }
            try {
                if (conn.responseCode !in 200..299) return@withContext null
                val body = conn.inputStream.bufferedReader().use { it.readText() }
                val json = JSONObject(body)
                val tag = json.optString("tag_name", "").trim()
                val remoteVer = tag.removePrefix("v")
                if (remoteVer.isEmpty() || !isNewerVersion(remoteVer, BuildConfig.VERSION_NAME)) {
                    return@withContext null
                }

                val assets = json.optJSONArray("assets") ?: return@withContext null
                for (i in 0 until assets.length()) {
                    val asset = assets.getJSONObject(i)
                    val dlUrl = asset.optString("browser_download_url", "")
                    if (dlUrl.endsWith(".apk", ignoreCase = true)) {
                        return@withContext OtaRelease(tagName = tag, apkUrl = dlUrl)
                    }
                }
                null
            } finally {
                conn.disconnect()
            }
        }.getOrNull()
    }

    suspend fun downloadAndInstall(context: Context, release: OtaRelease): Boolean =
        withContext(Dispatchers.IO) {
            runCatching {
                val otaDir = File(context.cacheDir, "ota").apply { mkdirs() }
                val apkFile = File(otaDir, "velotv-update.apk")

                val conn = (URL(release.apkUrl).openConnection() as HttpURLConnection).apply {
                    connectTimeout = 8000
                    readTimeout = 30000
                    instanceFollowRedirects = true
                }
                try {
                    if (conn.responseCode !in 200..299) return@withContext false
                    conn.inputStream.use { input ->
                        apkFile.outputStream().use { output ->
                            input.copyTo(output, 16 * 1024)
                        }
                    }
                } finally {
                    conn.disconnect()
                }

                val uri = FileProvider.getUriForFile(
                    context,
                    "${context.packageName}.fileprovider",
                    apkFile
                )
                val installIntent = Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(uri, "application/vnd.android.package-archive")
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                withContext(Dispatchers.Main) {
                    context.startActivity(installIntent)
                }
                true
            }.getOrDefault(false)
        }

    private fun isNewerVersion(remote: String, current: String): Boolean {
        val rParts = remote.split('.').map { it.toIntOrNull() ?: 0 }
        val cParts = current.split('.').map { it.toIntOrNull() ?: 0 }
        val maxLen = maxOf(rParts.size, cParts.size)
        for (i in 0 until maxLen) {
            val r = rParts.getOrElse(i) { 0 }
            val c = cParts.getOrElse(i) { 0 }
            if (r > c) return true
            if (r < c) return false
        }
        return false
    }
}
