package com.velotv.app

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.BufferedReader
import java.io.File
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL

object M3uRepository {
    private const val INDIA_M3U_URL = "https://iptv-org.github.io/iptv/countries/in.m3u"
    private const val GLOBAL_INDEX_M3U_URL = "https://iptv-org.github.io/iptv/index.m3u"
    private const val CACHE_FILE = "channels_v2.tsv"
    private const val CACHE_TTL_MS = 6L * 60L * 60L * 1000L

    data class CacheResult(
        val channels: List<Channel>,
        val isStale: Boolean
    )

    fun loadCached(context: Context): CacheResult? {
        val file = File(context.filesDir, CACHE_FILE)
        if (!file.exists()) return null

        return try {
            val lines = file.readLines(Charsets.UTF_8)
            if (lines.isEmpty()) return null
            val timestamp = lines.first().toLongOrNull() ?: 0L
            val channels = ArrayList<Channel>(lines.size)
            for (i in 1 until lines.size) {
                val parts = lines[i].split('\t')
                if (parts.size < 6) continue
                val region = if (parts[4] == "HBO") ChannelRegion.HBO else ChannelRegion.INDIA
                val category = runCatching { ChannelCategory.valueOf(parts[5]) }
                    .getOrDefault(ChannelCategory.ENTERTAINMENT)
                channels.add(
                    Channel(
                        id = parts[0],
                        tvgId = parts[1],
                        name = parts[2],
                        logo = parts[3],
                        url = parts[6],
                        region = region,
                        category = category,
                        userAgent = parts.getOrElse(7) { "" },
                        referrer = parts.getOrElse(8) { "" }
                    )
                )
            }
            if (channels.isEmpty()) null
            else CacheResult(
                channels = EpgHelper.orderFeaturedFirst(channels),
                isStale = System.currentTimeMillis() - timestamp > CACHE_TTL_MS
            )
        } catch (_: Throwable) {
            null
        }
    }

    fun saveCached(context: Context, channels: List<Channel>) {
        runCatching {
            val file = File(context.filesDir, CACHE_FILE)
            file.bufferedWriter(Charsets.UTF_8).use { writer ->
                writer.write(System.currentTimeMillis().toString())
                writer.newLine()
                for (c in channels) {
                    writer.write(
                        listOf(
                            cleanField(c.id),
                            cleanField(c.tvgId),
                            cleanField(c.name),
                            cleanField(c.logo),
                            c.region.name,
                            c.category.name,
                            cleanField(c.url),
                            cleanField(c.userAgent),
                            cleanField(c.referrer)
                        ).joinToString("\t")
                    )
                    writer.newLine()
                }
            }
        }
    }

    private fun cleanField(s: String): String = s.replace('\t', ' ').replace('\n', ' ').replace('\r', ' ')

    suspend fun fetchIndiaOnly(): List<Channel> = withContext(Dispatchers.IO) {
        runCatching {
            streamParseM3u(INDIA_M3U_URL, ChannelRegion.INDIA, onlyHbo = false)
        }.getOrElse { emptyList() }.ifEmpty { EpgHelper.fallbackIndiaChannels }
    }

    suspend fun fetchHboOnly(): List<Channel> = withContext(Dispatchers.IO) {
        runCatching {
            streamParseM3u(GLOBAL_INDEX_M3U_URL, ChannelRegion.HBO, onlyHbo = true)
        }.getOrElse { emptyList() }.ifEmpty { EpgHelper.fallbackHboChannels }
    }

    /**
     * Streams M3U line-by-line without holding the entire file in memory.
     * When `onlyHbo == true`, skips ~11,000 non-HBO entries before allocating Channel objects.
     */
    private fun streamParseM3u(
        urlStr: String,
        region: ChannelRegion,
        onlyHbo: Boolean
    ): List<Channel> {
        val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
            connectTimeout = 8000
            readTimeout = 15000
            setRequestProperty("Accept-Encoding", "gzip")
        }

        val channels = ArrayList<Channel>(if (onlyHbo) 48 else 900)
        val seenUrls = HashSet<String>(1024)

        try {
            if (conn.responseCode !in 200..299) return emptyList()
            val input = if ("gzip".equals(conn.contentEncoding, ignoreCase = true)) {
                java.util.zip.GZIPInputStream(conn.inputStream)
            } else {
                conn.inputStream
            }

            BufferedReader(InputStreamReader(input, Charsets.UTF_8), 16 * 1024).use { reader ->
                var currentExtInf: String? = null
                var optUserAgent = ""
                var optReferrer = ""

                while (true) {
                    val rawLine = reader.readLine() ?: break
                    val line = rawLine.trim()
                    if (line.isEmpty()) continue

                    if (line.startsWith("#EXTINF:")) {
                        if (onlyHbo && !line.contains("hbo", ignoreCase = true)) {
                            currentExtInf = null
                        } else {
                            currentExtInf = line
                            optUserAgent = extractAttr(line, "http-user-agent")
                            optReferrer = extractAttr(line, "http-referrer")
                        }
                    } else if (line.startsWith("#EXTVLCOPT:")) {
                        if (currentExtInf != null) {
                            val opt = line.removePrefix("#EXTVLCOPT:").trim()
                            when {
                                opt.startsWith("http-user-agent=", ignoreCase = true) ->
                                    optUserAgent = opt.substringAfter('=').trim()
                                opt.startsWith("http-referrer=", ignoreCase = true) ->
                                    optReferrer = opt.substringAfter('=').trim()
                            }
                        }
                    } else if (!line.startsWith("#")) {
                        val ext = currentExtInf
                        if (ext != null && (line.startsWith("http://") || line.startsWith("https://"))) {
                            if (seenUrls.add(line)) {
                                val commaIdx = ext.lastIndexOf(',')
                                val rawName = if (commaIdx != -1) ext.substring(commaIdx + 1).trim() else "Channel"
                                val cleanName = rawName.replace(Regex("\\s*\\(\\d+p\\)\\s*", RegexOption.IGNORE_CASE), "").trim()
                                    .ifEmpty { rawName }
                                val tvgId = extractAttr(ext, "tvg-id")

                                if (!onlyHbo || cleanName.contains("hbo", ignoreCase = true) || tvgId.contains("hbo", ignoreCase = true)) {
                                    val logo = extractAttr(ext, "tvg-logo")
                                    val rawGroup = extractAttr(ext, "group-title")
                                    channels.add(
                                        Channel(
                                            id = "${region.name.lowercase()}_${channels.size}",
                                            tvgId = tvgId.ifEmpty { cleanName },
                                            name = cleanName,
                                            logo = logo,
                                            url = line,
                                            region = region,
                                            category = normalizeCategory(rawGroup, cleanName, region),
                                            userAgent = optUserAgent,
                                            referrer = optReferrer
                                        )
                                    )
                                }
                            }
                        }
                        currentExtInf = null
                        optUserAgent = ""
                        optReferrer = ""
                    }
                }
            }
        } finally {
            conn.disconnect()
        }

        return channels
    }

    private fun extractAttr(line: String, attr: String): String {
        val key = "$attr=\""
        val start = line.indexOf(key)
        if (start == -1) return ""
        val valStart = start + key.length
        val end = line.indexOf('"', valStart)
        if (end == -1) return ""
        return line.substring(valStart, end).trim()
    }

    private fun normalizeCategory(
        rawGroup: String,
        name: String,
        region: ChannelRegion
    ): ChannelCategory {
        if (region == ChannelRegion.HBO) {
            return if (name.contains("family", ignoreCase = true)) ChannelCategory.KIDS else ChannelCategory.MOVIES
        }
        val hay = "$rawGroup $name".lowercase()
        return when {
            hay.contains("news") || hay.contains("samachar") || hay.contains("aaj tak") ||
                hay.contains("ndtv") || hay.contains("republic") || hay.contains("wion") || hay.contains("abp") ->
                ChannelCategory.NEWS
            hay.contains("movie") || hay.contains("cinema") || hay.contains("film") || hay.contains("b4u movies") ->
                ChannelCategory.MOVIES
            hay.contains("sport") || hay.contains("cricket") || hay.contains("ten ") || hay.contains("dd sports") ->
                ChannelCategory.SPORTS
            hay.contains("music") || hay.contains("9xm") || hay.contains("mtv") || hay.contains("mastiii") || hay.contains("zing") ->
                ChannelCategory.MUSIC
            hay.contains("kid") || hay.contains("cartoon") || hay.contains("pogo") ||
                hay.contains("nick") || hay.contains("hungama") || hay.contains("disney") ->
                ChannelCategory.KIDS
            else -> ChannelCategory.ENTERTAINMENT
        }
    }
}
