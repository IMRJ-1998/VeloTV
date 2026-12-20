package com.velotv.app

enum class ChannelRegion(val label: String) {
    HBO("HBO"),
    INDIA("India")
}

enum class ChannelCategory(val label: String) {
    MOVIES("Movies"),
    NEWS("News"),
    ENTERTAINMENT("Entertainment"),
    SPORTS("Sports"),
    KIDS("Kids"),
    MUSIC("Music")
}

enum class FilterPill(val label: String) {
    ALL("All (India + HBO)"),
    HBO("HBO"),
    MOVIES("Movies"),
    NEWS("News"),
    ENTERTAINMENT("Entertainment"),
    SPORTS("Sports"),
    KIDS("Kids"),
    MUSIC("Music")
}

data class Channel(
    val id: String,
    val tvgId: String,
    val name: String,
    val logo: String,
    val url: String,
    val region: ChannelRegion,
    val category: ChannelCategory,
    val userAgent: String = "",
    val referrer: String = ""
)

data class EpgProgram(
    val title: String,
    val startMs: Long,
    val stopMs: Long
)

data class ChannelFourSlots(
    val now: EpgProgram,
    val future1: EpgProgram,
    val future2: EpgProgram,
    val future3: EpgProgram,
    val progress: Int,
    val isLiveFallback: Boolean
)

data class SubtitleTrackOption(
    val groupIndex: Int,
    val trackIndex: Int,
    val label: String
)

data class AudioTrackOption(
    val groupIndex: Int,
    val trackIndex: Int,
    val label: String
)

data class OtaRelease(
    val tagName: String,
    val apkUrl: String
)
