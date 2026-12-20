package com.velotv.app

import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

object EpgHelper {
    private const val SLOT_MS = 30L * 60L * 1000L
    private const val DEMO_STREAM_A = "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8"
    private const val DEMO_STREAM_B =
        "https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8"

    val fallbackHboChannels = listOf(
        Channel(
            id = "fallback_hbo_sig_latam",
            tvgId = "HBOSignatureLatinAmerica.us",
            name = "HBO Signature Latin America",
            logo = "",
            url = DEMO_STREAM_A,
            region = ChannelRegion.HBO,
            category = ChannelCategory.MOVIES
        ),
        Channel(
            id = "fallback_hbo_main",
            tvgId = "HBO.us",
            name = "HBO HD",
            logo = "",
            url = DEMO_STREAM_B,
            region = ChannelRegion.HBO,
            category = ChannelCategory.MOVIES
        ),
        Channel(
            id = "fallback_hbo_hits",
            tvgId = "HBOHits.sg",
            name = "HBO Hits",
            logo = "",
            url = DEMO_STREAM_A,
            region = ChannelRegion.HBO,
            category = ChannelCategory.MOVIES
        ),
        Channel(
            id = "fallback_hbo_family",
            tvgId = "HBOFamily.us",
            name = "HBO Family",
            logo = "",
            url = DEMO_STREAM_B,
            region = ChannelRegion.HBO,
            category = ChannelCategory.KIDS
        )
    )

    val fallbackIndiaChannels = listOf(
        Channel("fallback_in_aajtak", "AajTak.in", "Aaj Tak", "", DEMO_STREAM_A, ChannelRegion.INDIA, ChannelCategory.NEWS),
        Channel("fallback_in_ndtv", "NDTV24x7.in", "NDTV 24x7", "", DEMO_STREAM_B, ChannelRegion.INDIA, ChannelCategory.NEWS),
        Channel("fallback_in_ddnews", "DDNews.in", "DD News", "", DEMO_STREAM_A, ChannelRegion.INDIA, ChannelCategory.NEWS),
        Channel("fallback_in_starsports", "StarSports1.in", "Star Sports 1", "", DEMO_STREAM_B, ChannelRegion.INDIA, ChannelCategory.SPORTS),
        Channel("fallback_in_sonymax", "SonyMax.in", "Sony MAX", "", DEMO_STREAM_A, ChannelRegion.INDIA, ChannelCategory.MOVIES),
        Channel("fallback_in_ddnational", "DDNational.in", "DD National", "", DEMO_STREAM_B, ChannelRegion.INDIA, ChannelCategory.ENTERTAINMENT)
    )

    private val showScheduleMap = mapOf(
        "hbosignaturelatinamerica.us" to listOf(
            "Succession: Connor's Wedding",
            "True Detective: Night Country",
            "The White Lotus",
            "Chernobyl: 1:23:45",
            "The Sopranos: Pine Barrens",
            "Euphoria: Special"
        ),
        "hbo.us" to listOf("Dune: Part Two", "House of the Dragon", "The Last of Us", "Oppenheimer", "The Batman", "Interstellar"),
        "hbohits.sg" to listOf("Mad Max: Fury Road", "John Wick: Chapter 4", "The Batman", "Inception", "Tenet", "Top Gun: Maverick"),
        "hbofamily.us" to listOf("Paddington 2", "The Lego Movie", "Fantastic Beasts", "Harry Potter", "Spirited Away", "Wallace & Gromit"),
        "aajtak.in" to listOf("Halla Bol Live", "100 Shehar 100 Khabar", "Black & White", "Special Report", "Nonstop 100", "Late Bulletin"),
        "ndtv24x7.in" to listOf("Left, Right & Centre", "Prime Time India", "The Big Fight", "World Tonight", "India Matters", "Midnight Edition"),
        "ddnews.in" to listOf("Samachar Express", "Desh Deshantar", "Good Evening India", "Late Bulletin", "World Panorama", "Morning Briefing"),
        "starsports1.in" to listOf("IND vs AUS Highlights", "Cricket Live Studio", "IPL Rewind", "Match Point", "Super Over Classics", "World Cup Archive"),
        "sonymax.in" to listOf("3 Idiots", "Hera Pheri", "KGF Chapter 2", "Sooryavansham", "Drishyam", "Baahubali 2"),
        "ddnational.in" to listOf("Bharat Ek Khoj", "Malgudi Days", "Surabhi Classic", "Chitrahaar", "Fauji", "Wagle Ki Duniya")
    )

    private val nameAliasToKey = listOf(
        "hbo signature" to "hbosignaturelatinamerica.us",
        "hbo hits" to "hbohits.sg",
        "hbo family" to "hbofamily.us",
        "hbo asia" to "hbo.us",
        "hbo hd" to "hbo.us",
        "hbo" to "hbo.us",
        "aaj tak" to "aajtak.in",
        "ndtv 24x7" to "ndtv24x7.in",
        "dd news" to "ddnews.in",
        "star sports 1" to "starsports1.in",
        "sony max" to "sonymax.in",
        "dd national" to "ddnational.in"
    )

    private val qualitySuffixRegex = Regex("@(sd|hd|fhd|uhd|4k)\\b", RegexOption.IGNORE_CASE)
    private val bracketRegex = Regex("\\[.*?]|\\(.*?\\)")
    private val whitespaceRegex = Regex("\\s+")

    fun normalizeEpgKey(channel: Channel): String {
        val idKey = channel.tvgId.trim().lowercase(Locale.ROOT).replace(qualitySuffixRegex, "").trim()
        if (idKey.isNotEmpty() && showScheduleMap.containsKey(idKey)) return idKey

        val nameKey = channel.name
            .lowercase(Locale.ROOT)
            .replace(bracketRegex, "")
            .replace(qualitySuffixRegex, "")
            .replace(whitespaceRegex, " ")
            .trim()

        for ((needle, canonical) in nameAliasToKey) {
            if (nameKey == needle || nameKey.contains(needle)) {
                return canonical
            }
        }
        return idKey.ifEmpty { nameKey }
    }

    fun getUpcomingTimeSlots(nowMs: Long = System.currentTimeMillis()): LongArray {
        val currentSlot = (nowMs / SLOT_MS) * SLOT_MS
        return longArrayOf(
            currentSlot,
            currentSlot + SLOT_MS,
            currentSlot + 2 * SLOT_MS,
            currentSlot + 3 * SLOT_MS
        )
    }

    fun formatSlotTime(ms: Long): String {
        val sdf = SimpleDateFormat("h:mm a", Locale.getDefault())
        return sdf.format(Date(ms))
    }

    fun getChannel4Slots(
        channel: Channel,
        timeSlots: LongArray,
        nowMs: Long = System.currentTimeMillis()
    ): ChannelFourSlots {
        val key = normalizeEpgKey(channel)
        val mockTitles = showScheduleMap[key]

        val fallbackTitles = when {
            channel.region == ChannelRegion.HBO ->
                listOf("HBO Feature Presentation", "HBO Prime Series", "HBO Spotlight Film", "HBO Late Night")
            channel.category == ChannelCategory.MOVIES ->
                listOf("LIVE Feature Film", "Prime Cinema", "Late Night Feature", "Classic Encore")
            channel.category == ChannelCategory.NEWS ->
                listOf("LIVE News Desk", "Prime Bulletin", "Special Report", "World Roundup")
            channel.category == ChannelCategory.SPORTS ->
                listOf("LIVE Match Coverage", "Sports Center", "Highlight Reel", "Post-Game Analysis")
            channel.category == ChannelCategory.KIDS ->
                listOf("LIVE Animated Hour", "Adventure Block", "Cartoon Showcase", "Family Classics")
            channel.category == ChannelCategory.MUSIC ->
                listOf("LIVE Top Hits", "Evening Beats", "Retro Classics", "Late Night Lounge")
            else ->
                listOf("LIVE Broadcast", "Prime Showcase", "Evening Drama", "Late Night Variety")
        }

        val elapsed = (nowMs - timeSlots[0]).coerceAtLeast(0L)
        val progress = ((elapsed * 100L) / SLOT_MS).toInt().coerceIn(5, 100)

        fun slotProgram(idx: Int): EpgProgram {
            val title = mockTitles?.getOrNull(idx) ?: fallbackTitles[idx]
            return EpgProgram(
                title = title,
                startMs = timeSlots[idx],
                stopMs = timeSlots[idx] + SLOT_MS
            )
        }

        return ChannelFourSlots(
            now = slotProgram(0),
            future1 = slotProgram(1),
            future2 = slotProgram(2),
            future3 = slotProgram(3),
            progress = progress,
            isLiveFallback = mockTitles == null
        )
    }

    fun pickFeaturedHboChannel(channels: List<Channel>): Channel {
        return channels.firstOrNull { it.name.contains("hbo signature latin america", ignoreCase = true) }
            ?: channels.firstOrNull { it.tvgId.startsWith("HBOSignatureLatinAmerica", ignoreCase = true) }
            ?: channels.firstOrNull { it.name.contains("hbo asia hd", ignoreCase = true) }
            ?: channels.firstOrNull { it.region == ChannelRegion.HBO }
            ?: fallbackHboChannels.first()
    }

    fun orderFeaturedFirst(channels: List<Channel>): List<Channel> {
        val featured = pickFeaturedHboChannel(channels)
        val hasFeatured = channels.any { it.id == featured.id }
        if (!hasFeatured) return channels
        return buildList(channels.size) {
            add(featured)
            for (c in channels) {
                if (c.id != featured.id) add(c)
            }
        }
    }
}
