package com.velotv.app

import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.annotation.OptIn
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.Tracks
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.datasource.HttpDataSource
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.source.UnrecognizedInputFormatException
import androidx.media3.exoplayer.upstream.DefaultLoadErrorHandlingPolicy

enum class PlaybackUiState { IDLE, LOADING, PLAYING, ERROR }

@OptIn(UnstableApi::class)
class PlayerController(private val context: Context) {
    private val prefs = context.getSharedPreferences("velotv_prefs", Context.MODE_PRIVATE)
    private val handler = Handler(Looper.getMainLooper())
    private var retryRunnable: Runnable? = null
    private var stallWatchdogRunnable: Runnable? = null
    private var autoRetryCount = 0
    private var triedForceHls = false
    private var currentChannel: Channel? = null

    private val defaultUserAgent =
        "Mozilla/5.0 (Linux; Android 10; MiTV-Stick) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36"

    var uiState by mutableStateOf(PlaybackUiState.IDLE)
        private set
    var statusMessage by mutableStateOf("")
        private set
    var isPaused by mutableStateOf(false)
        private set
    var subtitlesEnabled by mutableStateOf(prefs.getBoolean("subtitles_on", false))
        private set
    var subtitleTracks by mutableStateOf<List<SubtitleTrackOption>>(emptyList())
        private set
    var activeSubtitleIdx by mutableIntStateOf(0)
        private set
    var audioTracks by mutableStateOf<List<AudioTrackOption>>(emptyList())
        private set
    var activeAudioIdx by mutableIntStateOf(0)
        private set

    // Balanced buffer tuned for smooth live IPTV playback on 1GB RAM Mi TV Stick
    private val loadControl = DefaultLoadControl.Builder()
        .setBufferDurationsMs(
            8_000,   // minBufferMs
            25_000,  // maxBufferMs
            2_000,   // bufferForPlaybackMs
            4_000    // bufferForPlaybackAfterRebufferMs
        )
        .setTargetBufferBytes(16 * 1024 * 1024) // 16 MB cap
        .setPrioritizeTimeOverSizeThresholds(true)
        .build()

    val player: ExoPlayer = ExoPlayer.Builder(context)
        .setLoadControl(loadControl)
        .build()

    private val listener = object : Player.Listener {
        override fun onPlaybackStateChanged(playbackState: Int) {
            when (playbackState) {
                Player.STATE_BUFFERING -> {
                    if (uiState != PlaybackUiState.ERROR) {
                        uiState = PlaybackUiState.LOADING
                        if (statusMessage.isEmpty()) {
                            statusMessage = "Buffering ${currentChannel?.name ?: "stream"}…"
                        }
                    }
                    if (player.playWhenReady) {
                        armStallWatchdog()
                    }
                }
                Player.STATE_READY -> {
                    cancelStallWatchdog()
                    autoRetryCount = 0
                    uiState = PlaybackUiState.PLAYING
                    statusMessage = ""
                }
                Player.STATE_ENDED -> {
                    cancelStallWatchdog()
                    scheduleAutoRetry("Live stream ended — refreshing…")
                }
                Player.STATE_IDLE -> cancelStallWatchdog()
            }
        }

        override fun onIsPlayingChanged(isPlaying: Boolean) {
            isPaused = !isPlaying && player.playbackState == Player.STATE_READY
            if (isPlaying) {
                cancelStallWatchdog()
            }
        }

        override fun onTracksChanged(tracks: Tracks) {
            val foundSubtitles = ArrayList<SubtitleTrackOption>()
            val foundAudio = ArrayList<AudioTrackOption>()
            for (gIdx in 0 until tracks.groups.size) {
                val group = tracks.groups[gIdx]
                if (group.type == C.TRACK_TYPE_TEXT) {
                    for (tIdx in 0 until group.length) {
                        val fmt = group.getTrackFormat(tIdx)
                        val label = fmt.label ?: fmt.language?.uppercase() ?: "CC ${foundSubtitles.size + 1}"
                        foundSubtitles.add(SubtitleTrackOption(gIdx, tIdx, label))
                    }
                } else if (group.type == C.TRACK_TYPE_AUDIO) {
                    for (tIdx in 0 until group.length) {
                        val fmt = group.getTrackFormat(tIdx)
                        val label = fmt.label ?: fmt.language?.uppercase() ?: "Audio ${foundAudio.size + 1}"
                        foundAudio.add(AudioTrackOption(gIdx, tIdx, label))
                    }
                }
            }
            subtitleTracks = foundSubtitles
            audioTracks = foundAudio
            applySubtitleSelection(tracks)
            applyAudioSelection(tracks)
        }

        override fun onPlayerError(error: PlaybackException) {
            cancelStallWatchdog()
            Log.e("VeloTV", "Playback error on ${currentChannel?.name} (${currentChannel?.url}): ${error.errorCodeName}", error)
            val cause = error.cause
            if (!triedForceHls && cause is UnrecognizedInputFormatException) {
                val ch = currentChannel ?: return
                triedForceHls = true
                play(ch, resetRetryBudget = false, forceHls = true)
                return
            }
            if (cause is HttpDataSource.InvalidResponseCodeException && cause.responseCode in listOf(401, 403, 404, 410)) {
                uiState = PlaybackUiState.ERROR
                statusMessage = "HTTP ${cause.responseCode} (stream offline or geo-blocked)"
                return
            }
            scheduleAutoRetry(error.localizedMessage ?: "Playback error (${error.errorCodeName})")
        }
    }

    init {
        player.addListener(listener)
        player.trackSelectionParameters = player.trackSelectionParameters
            .buildUpon()
            .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, !subtitlesEnabled)
            .build()
    }

    fun play(channel: Channel, resetRetryBudget: Boolean = true, forceHls: Boolean = false) {
        cancelScheduledRetry()
        cancelStallWatchdog()
        if (resetRetryBudget) {
            autoRetryCount = 0
            triedForceHls = false
        }
        currentChannel = channel
        subtitleTracks = emptyList()
        activeSubtitleIdx = 0
        audioTracks = emptyList()
        activeAudioIdx = 0
        uiState = PlaybackUiState.LOADING
        statusMessage = if (autoRetryCount > 0) {
            "Refreshing stream (${autoRetryCount}/4)…"
        } else {
            "Loading ${channel.name}…"
        }

        Log.i("VeloTV", "Playing ${channel.name} -> ${channel.url} (forceHls=$forceHls, retry=$autoRetryCount)")

        val httpFactory = DefaultHttpDataSource.Factory().apply {
            setConnectTimeoutMs(10_000)
            setReadTimeoutMs(15_000)
            setAllowCrossProtocolRedirects(true)
            setUserAgent(channel.userAgent.ifEmpty { defaultUserAgent })
            if (channel.referrer.isNotEmpty()) {
                setDefaultRequestProperties(mapOf("Referer" to channel.referrer))
            }
        }

        val lowerUrl = channel.url.lowercase()
        val itemBuilder = MediaItem.Builder().setUri(Uri.parse(channel.url))
        when {
            forceHls || lowerUrl.contains(".m3u8") -> itemBuilder.setMimeType(MimeTypes.APPLICATION_M3U8)
            lowerUrl.contains(".mpd") -> itemBuilder.setMimeType(MimeTypes.APPLICATION_MPD)
        }

        val mediaSourceFactory = DefaultMediaSourceFactory(httpFactory)
            .setLoadErrorHandlingPolicy(DefaultLoadErrorHandlingPolicy(4))
        val source = mediaSourceFactory.createMediaSource(itemBuilder.build())

        player.setMediaSource(source)
        player.seekToDefaultPosition()
        player.prepare()
        player.playWhenReady = true
        armStallWatchdog()
    }

    fun stopAndFreeDecoder() {
        cancelScheduledRetry()
        cancelStallWatchdog()
        player.playWhenReady = false
        player.stop()
        player.clearMediaItems()
        uiState = PlaybackUiState.IDLE
        statusMessage = ""
    }

    fun togglePlayPause() {
        if (player.isPlaying) {
            cancelStallWatchdog()
            player.pause()
            isPaused = true
        } else {
            player.play()
            isPaused = false
        }
    }

    fun retry() {
        currentChannel?.let { play(it, resetRetryBudget = true) }
    }

    fun toggleSubtitles() {
        if (!subtitlesEnabled) {
            subtitlesEnabled = true
            activeSubtitleIdx = 0
        } else if (subtitleTracks.size > 1 && activeSubtitleIdx + 1 < subtitleTracks.size) {
            activeSubtitleIdx += 1
        } else {
            subtitlesEnabled = false
            activeSubtitleIdx = 0
        }
        prefs.edit().putBoolean("subtitles_on", subtitlesEnabled).apply()
        applySubtitleSelection(player.currentTracks)
    }

    fun cycleAudioTrack() {
        if (audioTracks.isEmpty()) return
        activeAudioIdx = (activeAudioIdx + 1) % audioTracks.size
        applyAudioSelection(player.currentTracks)
    }

    private fun applySubtitleSelection(tracks: Tracks) {
        val builder = player.trackSelectionParameters.buildUpon()
            .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, !subtitlesEnabled)
            .clearOverridesOfType(C.TRACK_TYPE_TEXT)

        if (subtitlesEnabled && subtitleTracks.isNotEmpty()) {
            val opt = subtitleTracks[activeSubtitleIdx.coerceIn(0, subtitleTracks.lastIndex)]
            val group = tracks.groups.getOrNull(opt.groupIndex)?.mediaTrackGroup
            if (group != null) {
                builder.addOverride(TrackSelectionOverride(group, opt.trackIndex))
            }
        }
        player.trackSelectionParameters = builder.build()
    }

    private fun applyAudioSelection(tracks: Tracks) {
        if (audioTracks.isEmpty()) return
        val opt = audioTracks[activeAudioIdx.coerceIn(0, audioTracks.lastIndex)]
        val group = tracks.groups.getOrNull(opt.groupIndex)?.mediaTrackGroup ?: return
        player.trackSelectionParameters = player.trackSelectionParameters.buildUpon()
            .clearOverridesOfType(C.TRACK_TYPE_AUDIO)
            .addOverride(TrackSelectionOverride(group, opt.trackIndex))
            .build()
    }

    private fun armStallWatchdog() {
        cancelStallWatchdog()
        val runnable = Runnable {
            if (player.playWhenReady && player.playbackState == Player.STATE_BUFFERING) {
                Log.w("VeloTV", "Buffering stall detected on ${currentChannel?.name} — auto-refreshing")
                scheduleAutoRetry("Stream stalled — refreshing…")
            }
        }
        stallWatchdogRunnable = runnable
        handler.postDelayed(runnable, 10_000L)
    }

    private fun cancelStallWatchdog() {
        stallWatchdogRunnable?.let { handler.removeCallbacks(it) }
        stallWatchdogRunnable = null
    }

    private fun scheduleAutoRetry(reason: String) {
        val ch = currentChannel ?: return
        cancelScheduledRetry()
        cancelStallWatchdog()
        if (autoRetryCount < 4) {
            autoRetryCount += 1
            val delay = when (autoRetryCount) {
                1 -> 1500L
                2 -> 3000L
                3 -> 5000L
                else -> 8000L
            }
            uiState = PlaybackUiState.LOADING
            statusMessage = "Stream interrupted — refreshing ($autoRetryCount/4)…"
            val runnable = Runnable { play(ch, resetRetryBudget = false) }
            retryRunnable = runnable
            handler.postDelayed(runnable, delay)
        } else {
            uiState = PlaybackUiState.ERROR
            statusMessage = reason
        }
    }

    private fun cancelScheduledRetry() {
        retryRunnable?.let { handler.removeCallbacks(it) }
        retryRunnable = null
    }

    fun release() {
        cancelScheduledRetry()
        cancelStallWatchdog()
        player.removeListener(listener)
        player.release()
    }
}
