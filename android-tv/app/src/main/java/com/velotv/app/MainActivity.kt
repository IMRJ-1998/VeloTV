package com.velotv.app

import android.os.Bundle
import android.view.KeyEvent
import android.view.ViewGroup
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.annotation.OptIn
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.util.UnstableApi
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private val BgColor = Color(0xFF0A0D12)
private val SurfaceColor = Color(0xFF121720)
private val ElevatedColor = Color(0xFF1C2433)
private val AccentBlue = Color(0xFF3B82F6)
private val TextPrimary = Color(0xFFE6EDF3)
private val TextMuted = Color(0xFF8B949E)
private val LiveRed = Color(0xFFEF4444)

class MainActivity : ComponentActivity() {
    private lateinit var playerController: PlayerController

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        playerController = PlayerController(applicationContext)

        setContent {
            VeloTvApp(playerController = playerController)
        }
    }

    override fun onStop() {
        super.onStop()
        playerController.stopAndFreeDecoder()
    }

    override fun onDestroy() {
        super.onDestroy()
        playerController.release()
    }
}

@Composable
private fun VeloTvApp(playerController: PlayerController) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var channels by remember {
        val cached = M3uRepository.loadCached(context)
        mutableStateOf(
            cached?.channels
                ?: (EpgHelper.fallbackHboChannels + EpgHelper.fallbackIndiaChannels)
        )
    }
    var isRefreshing by remember { mutableStateOf(false) }
    var isGridExpanded by remember { mutableStateOf(false) }
    var selectedPill by remember { mutableStateOf(FilterPill.ALL) }
    var searchQuery by remember { mutableStateOf("") }
    var fullscreenChannel by remember { mutableStateOf<Channel?>(null) }
    var otaRelease by remember { mutableStateOf<OtaRelease?>(null) }
    var isDownloadingOta by remember { mutableStateOf(false) }
    var slotEpoch by remember { mutableLongStateOf(System.currentTimeMillis() / (30L * 60L * 1000L)) }
    var featuredFallbackStep by remember { mutableStateOf(0) }
    var restoreGridChannelId by remember { mutableStateOf<String?>(null) }

    val stageFullscreenFocus = remember { FocusRequester() }
    val backToHboFocus = remember { FocusRequester() }
    val listState = rememberLazyListState()

    // Prioritized featured HBO candidates so if HBO Signature LatAm is offline, stage auto-switches fast to live HBO Asia HD
    val featuredCandidates = remember(channels) {
        val hboList = channels.filter { it.region == ChannelRegion.HBO }
        val sigLatAm = hboList.firstOrNull { it.name.contains("hbo signature latin america", ignoreCase = true) }
        val asiaHd = hboList.firstOrNull { it.name.contains("hbo asia hd", ignoreCase = true) }
        val otherLive = hboList.filter {
            it.id != sigLatAm?.id &&
                it.id != asiaHd?.id &&
                !it.name.contains("Geo-blocked", ignoreCase = true) &&
                !it.url.contains("sattvgo.com.br", ignoreCase = true)
        }
        listOfNotNull(asiaHd, sigLatAm) + otherLive + EpgHelper.fallbackHboChannels.first()
    }
    val featuredHbo = featuredCandidates[featuredFallbackStep.coerceIn(0, featuredCandidates.lastIndex)]
    val timeSlots = remember(slotEpoch) { EpgHelper.getUpcomingTimeSlots(slotEpoch * 30L * 60L * 1000L) }

    // 30-second clock alignment check
    LaunchedEffect(Unit) {
        while (true) {
            delay(30_000L)
            val next = System.currentTimeMillis() / (30L * 60L * 1000L)
            if (next != slotEpoch) slotEpoch = next
        }
    }

    fun triggerPlaylistRefresh() {
        if (isRefreshing) return
        scope.launch {
            isRefreshing = true
            val india = M3uRepository.fetchIndiaOnly()
            val currentHbo = channels.filter { it.region == ChannelRegion.HBO }
                .ifEmpty { EpgHelper.fallbackHboChannels }
            channels = EpgHelper.orderFeaturedFirst(currentHbo + india)

            val hbo = M3uRepository.fetchHboOnly()
            val seen = hbo.mapTo(HashSet()) { it.url }
            val merged = EpgHelper.orderFeaturedFirst(hbo + india.filter { it.url !in seen })
            channels = merged
            M3uRepository.saveCached(context, merged)
            isRefreshing = false
        }
    }

    // Stale-while-revalidate background playlist refresh & GitHub Releases OTA check
    LaunchedEffect(Unit) {
        val cached = M3uRepository.loadCached(context)
        if (cached == null || cached.isStale) {
            delay(100L)
            triggerPlaylistRefresh()
        }
        delay(3_000L)
        otaRelease = OtaUpdater.checkLatestRelease()
    }

    // Manage single shared ExoPlayer lifecycle between FeaturedStage and Fullscreen
    LaunchedEffect(fullscreenChannel, isGridExpanded, featuredHbo.url) {
        val target = fullscreenChannel ?: if (!isGridExpanded) featuredHbo else null
        if (target == null) {
            playerController.stopAndFreeDecoder()
        } else {
            playerController.play(target)
        }
    }

    // Auto-advance featured HBO stream if the primary one errors out so the top stage plays live video
    LaunchedEffect(playerController.uiState, fullscreenChannel, isGridExpanded) {
        if (fullscreenChannel == null && !isGridExpanded &&
            playerController.uiState == PlaybackUiState.ERROR &&
            featuredFallbackStep + 1 < featuredCandidates.size &&
            featuredFallbackStep < 4
        ) {
            featuredFallbackStep += 1
        }
    }

    // Initial focus on FeaturedStage Fullscreen button
    LaunchedEffect(Unit) {
        delay(60L)
        runCatching { stageFullscreenFocus.requestFocus() }
    }

    val filteredChannels = remember(channels, selectedPill, searchQuery, timeSlots) {
        val q = searchQuery.trim()
        channels.filter { ch ->
            val matchesPill = when (selectedPill) {
                FilterPill.ALL -> true
                FilterPill.HBO -> ch.region == ChannelRegion.HBO
                else -> ch.category.label.equals(selectedPill.label, ignoreCase = true)
            }
            if (!matchesPill) return@filter false
            if (q.isEmpty()) return@filter true
            if (ch.name.contains(q, ignoreCase = true)) return@filter true
            val slots = EpgHelper.getChannel4Slots(ch, timeSlots)
            slots.now.title.contains(q, ignoreCase = true) ||
                slots.future1.title.contains(q, ignoreCase = true) ||
                slots.future2.title.contains(q, ignoreCase = true) ||
                slots.future3.title.contains(q, ignoreCase = true)
        }
    }

    LaunchedEffect(restoreGridChannelId, filteredChannels) {
        val channelId = restoreGridChannelId ?: return@LaunchedEffect
        val index = filteredChannels.indexOfFirst { it.id == channelId }
        if (index >= 0) listState.scrollToItem(index)
    }

    BackHandler(enabled = fullscreenChannel != null || isGridExpanded) {
        when {
            fullscreenChannel != null -> {
                fullscreenChannel = null
                if (!isGridExpanded) {
                    scope.launch {
                        delay(40L)
                        runCatching { stageFullscreenFocus.requestFocus() }
                    }
                }
            }
            isGridExpanded -> {
                isGridExpanded = false
                scope.launch {
                    delay(40L)
                    runCatching { stageFullscreenFocus.requestFocus() }
                }
            }
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(BgColor)
    ) {
        if (!isGridExpanded) {
            Column(modifier = Modifier.fillMaxSize()) {
                // Top 52%: Featured Live HBO Stage
                FeaturedStage(
                    channel = featuredHbo,
                    timeSlots = timeSlots,
                    playerController = playerController,
                    showVideo = fullscreenChannel == null,
                    fullscreenFocusRequester = stageFullscreenFocus,
                    onFullscreen = { fullscreenChannel = featuredHbo },
                    onExpandGrid = {
                        isGridExpanded = true
                        scope.launch {
                            delay(40L)
                            runCatching { backToHboFocus.requestFocus() }
                        }
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(0.52f)
                )

                // Bottom 48%: 4-Column Time-Slot Guide Peek
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(0.48f)
                        .padding(horizontal = 20.dp, vertical = 8.dp)
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(bottom = 6.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "LIVE GUIDE (INDIA + HBO) • ${EpgHelper.formatSlotTime(System.currentTimeMillis())}",
                            color = TextPrimary,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = "Press ↓ past first row for Full Guide & Search",
                            color = TextMuted,
                            fontSize = 11.sp
                        )
                    }

                    TimeSlotHeader(channelCount = filteredChannels.size, timeSlots = timeSlots)
                    Spacer(Modifier.height(6.dp))

                    LazyColumn(
                        state = listState,
                        modifier = Modifier.fillMaxSize(),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                        contentPadding = PaddingValues(bottom = 8.dp)
                    ) {
                        itemsIndexed(
                            items = filteredChannels,
                            key = { _, ch -> ch.id }
                        ) { index, ch ->
                            ChannelTimelineRow(
                                channel = ch,
                                timeSlots = timeSlots,
                                restoreFocus = restoreGridChannelId == ch.id,
                                onFocusRestored = { restoreGridChannelId = null },
                                onClick = {
                                    restoreGridChannelId = ch.id
                                    fullscreenChannel = ch
                                },
                                onDpadDownFromRow0 = if (index == 0) {
                                    { isGridExpanded = true }
                                } else null
                            )
                        }
                    }
                }
            }
        } else {
            // 100% Full-Screen Expanded Grid + Search + Categories
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(horizontal = 20.dp, vertical = 12.dp)
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(SurfaceColor)
                        .border(1.dp, Color.White.copy(alpha = 0.08f), RoundedCornerShape(12.dp))
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    TvPillButton(
                        label = "↑ Back to HBO",
                        focusRequester = backToHboFocus,
                        onClick = {
                            isGridExpanded = false
                            scope.launch {
                                delay(40L)
                                runCatching { stageFullscreenFocus.requestFocus() }
                            }
                        }
                    )

                    SearchBox(
                        query = searchQuery,
                        onQueryChange = { searchQuery = it }
                    )

                    LazyRow(
                        modifier = Modifier.weight(1f),
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        items(FilterPill.entries) { pill ->
                            TvPillButton(
                                label = pill.label,
                                selected = selectedPill == pill,
                                onClick = { selectedPill = pill }
                            )
                        }
                    }

                    TvPillButton(
                        label = if (isRefreshing) "Syncing…" else "Refresh",
                        onClick = { triggerPlaylistRefresh() }
                    )

                    val pendingRelease = otaRelease
                    if (pendingRelease != null) {
                        TvPillButton(
                            label = if (isDownloadingOta) "Updating…" else "Update ${pendingRelease.tagName}",
                            selected = true,
                            onClick = {
                                if (!isDownloadingOta) {
                                    isDownloadingOta = true
                                    scope.launch {
                                        OtaUpdater.downloadAndInstall(context, pendingRelease)
                                        isDownloadingOta = false
                                    }
                                }
                            }
                        )
                    }
                }

                Spacer(Modifier.height(10.dp))
                TimeSlotHeader(channelCount = filteredChannels.size, timeSlots = timeSlots)
                Spacer(Modifier.height(6.dp))

                LazyColumn(
                    state = listState,
                    modifier = Modifier.fillMaxSize(),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    contentPadding = PaddingValues(bottom = 12.dp)
                ) {
                    itemsIndexed(
                        items = filteredChannels,
                        key = { _, ch -> ch.id }
                    ) { _, ch ->
                        ChannelTimelineRow(
                            channel = ch,
                            timeSlots = timeSlots,
                            restoreFocus = restoreGridChannelId == ch.id,
                            onFocusRestored = { restoreGridChannelId = null },
                            onClick = {
                                restoreGridChannelId = ch.id
                                fullscreenChannel = ch
                            },
                            onDpadDownFromRow0 = null
                        )
                    }
                }
            }
        }

        val activeFullscreen = fullscreenChannel
        if (activeFullscreen != null) {
            FullscreenPlayerOverlay(
                channel = activeFullscreen,
                timeSlots = timeSlots,
                playerController = playerController,
                onClose = {
                    fullscreenChannel = null
                    if (restoreGridChannelId == null && !isGridExpanded) {
                        scope.launch {
                            delay(40L)
                            runCatching { stageFullscreenFocus.requestFocus() }
                        }
                    }
                }
            )
        }
    }
}

@OptIn(UnstableApi::class)
@Composable
private fun FeaturedStage(
    channel: Channel,
    timeSlots: LongArray,
    playerController: PlayerController,
    showVideo: Boolean,
    fullscreenFocusRequester: FocusRequester,
    onFullscreen: () -> Unit,
    onExpandGrid: () -> Unit,
    modifier: Modifier = Modifier
) {
    val slots = remember(channel, timeSlots) { EpgHelper.getChannel4Slots(channel, timeSlots) }

    Box(modifier = modifier.background(Color(0xFF080B10))) {
        if (showVideo) {
            AndroidView(
                factory = { ctx ->
                    PlayerView(ctx).apply {
                        useController = false
                        resizeMode = AspectRatioFrameLayout.RESIZE_MODE_ZOOM
                        layoutParams = ViewGroup.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.MATCH_PARENT
                        )
                        player = playerController.player
                    }
                },
                update = { view ->
                    if (view.player !== playerController.player) {
                        view.player = playerController.player
                    }
                },
                onRelease = { view -> view.player = null },
                modifier = Modifier.fillMaxSize()
            )
        }

        if (playerController.uiState == PlaybackUiState.LOADING) {
            Box(
                modifier = Modifier.fillMaxSize(),
                contentAlignment = Alignment.Center
            ) {
                Text(
                    text = playerController.statusMessage.ifEmpty { "Connecting to ${channel.name}…" },
                    color = TextMuted,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Medium
                )
            }
        }

        if (playerController.uiState == PlaybackUiState.ERROR) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color(0xFF0D121B)),
                contentAlignment = Alignment.Center
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(
                        text = "FEATURED CHANNEL OFFLINE",
                        color = TextMuted,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold
                    )
                    Spacer(Modifier.height(4.dp))
                    Text(text = channel.name, color = TextPrimary, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(4.dp))
                    Text(
                        text = playerController.statusMessage,
                        color = TextMuted,
                        fontSize = 12.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }
        }

        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(170.dp)
                .align(Alignment.BottomCenter)
                .background(
                    Brush.verticalGradient(
                        colors = listOf(Color.Transparent, Color(0xCC0A0D12), BgColor)
                    )
                )
        )

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .align(Alignment.BottomCenter)
                .padding(horizontal = 24.dp, vertical = 18.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.Bottom
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(50))
                            .background(LiveRed.copy(alpha = 0.2f))
                            .border(1.dp, LiveRed.copy(alpha = 0.5f), RoundedCornerShape(50))
                            .padding(horizontal = 8.dp, vertical = 2.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp)
                    ) {
                        Box(
                            modifier = Modifier
                                .size(7.dp)
                                .clip(CircleShape)
                                .background(LiveRed)
                        )
                        Text(text = "LIVE", color = LiveRed, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                    }
                    Text(text = "FEATURED STAGE", color = TextMuted, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                }

                Spacer(Modifier.height(6.dp))
                Text(
                    text = channel.name,
                    color = TextPrimary,
                    fontSize = 22.sp,
                    fontWeight = FontWeight.Bold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )

                Spacer(Modifier.height(4.dp))
                Text(
                    text = "${slots.now.title}  •  Up Next: ${slots.future1.title}",
                    color = TextPrimary.copy(alpha = 0.88f),
                    fontSize = 13.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )

                Spacer(Modifier.height(8.dp))
                Box(
                    modifier = Modifier
                        .width(260.dp)
                        .height(4.dp)
                        .clip(RoundedCornerShape(2.dp))
                        .background(Color.White.copy(alpha = 0.18f))
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxHeight()
                            .fillMaxWidth(slots.progress / 100f)
                            .background(AccentBlue)
                    )
                }
            }

            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                TvPillButton(
                    label = "Fullscreen",
                    selected = true,
                    focusRequester = fullscreenFocusRequester,
                    onClick = onFullscreen
                )
                TvPillButton(
                    label = "Retry",
                    onClick = { playerController.retry() }
                )
                TvPillButton(
                    label = "All Channels ↓",
                    onClick = onExpandGrid
                )
            }
        }
    }
}

@Composable
private fun TimeSlotHeader(channelCount: Int, timeSlots: LongArray) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(8.dp))
            .background(SurfaceColor)
            .border(1.dp, Color.White.copy(alpha = 0.08f), RoundedCornerShape(8.dp))
            .padding(horizontal = 14.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            text = "CHANNEL ($channelCount)",
            color = TextMuted,
            fontSize = 11.sp,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.width(210.dp)
        )
        Text(
            text = "NOW • ${EpgHelper.formatSlotTime(timeSlots[0])}",
            color = AccentBlue,
            fontSize = 11.sp,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.weight(1.2f)
        )
        Text(
            text = "+30 MIN • ${EpgHelper.formatSlotTime(timeSlots[1])}",
            color = TextMuted,
            fontSize = 11.sp,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.weight(1f)
        )
        Text(
            text = "+60 MIN • ${EpgHelper.formatSlotTime(timeSlots[2])}",
            color = TextMuted,
            fontSize = 11.sp,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.weight(1f)
        )
        Text(
            text = "+90 MIN • ${EpgHelper.formatSlotTime(timeSlots[3])}",
            color = TextMuted,
            fontSize = 11.sp,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.weight(1f)
        )
    }
}

@Composable
private fun ChannelTimelineRow(
    channel: Channel,
    timeSlots: LongArray,
    restoreFocus: Boolean,
    onFocusRestored: () -> Unit,
    onClick: () -> Unit,
    onDpadDownFromRow0: (() -> Unit)?
) {
    var focused by remember { mutableStateOf(false) }
    val rowFocus = remember { FocusRequester() }
    val slots = remember(channel, timeSlots) { EpgHelper.getChannel4Slots(channel, timeSlots) }

    LaunchedEffect(restoreFocus) {
        if (restoreFocus) {
            delay(60L)
            runCatching { rowFocus.requestFocus() }
            onFocusRestored()
        }
    }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .height(68.dp)
            .graphicsLayer {
                val s = if (focused) 1.008f else 1f
                scaleX = s
                scaleY = s
            }
            .clip(RoundedCornerShape(10.dp))
            .background(if (focused) ElevatedColor else SurfaceColor)
            .border(
                width = if (focused) 2.dp else 1.dp,
                color = if (focused) AccentBlue else Color.White.copy(alpha = 0.08f),
                shape = RoundedCornerShape(10.dp)
            )
            .onFocusChanged { focused = it.isFocused }
            .focusRequester(rowFocus)
            .onPreviewKeyEvent { evt ->
                if (evt.type == KeyEventType.KeyDown && evt.key == Key.DirectionDown && onDpadDownFromRow0 != null) {
                    onDpadDownFromRow0()
                    true
                } else {
                    false
                }
            }
            .focusable()
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        // Channel Logo + Name
        Row(
            modifier = Modifier
                .width(210.dp)
                .padding(end = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            ChannelLogoView(channel = channel)
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = channel.name,
                    color = TextPrimary,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = if (channel.region == ChannelRegion.HBO) "HBO" else channel.category.label.uppercase(),
                    color = TextMuted,
                    fontSize = 10.sp,
                    fontWeight = FontWeight.SemiBold
                )
            }
        }

        // Now Slot with accent left bar + progress
        Row(
            modifier = Modifier
                .weight(1.2f)
                .padding(end = 10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(
                modifier = Modifier
                    .width(2.dp)
                    .height(34.dp)
                    .background(AccentBlue)
            )
            Spacer(Modifier.width(8.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = slots.now.title,
                    color = TextPrimary,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Spacer(Modifier.height(6.dp))
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(4.dp)
                        .clip(RoundedCornerShape(2.dp))
                        .background(BgColor)
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxHeight()
                            .fillMaxWidth(slots.progress / 100f)
                            .background(AccentBlue)
                    )
                }
            }
        }

        // Future Slots (+30m, +60m, +90m)
        FutureSlotCell(slots.future1, Modifier.weight(1f))
        FutureSlotCell(slots.future2, Modifier.weight(1f))
        FutureSlotCell(slots.future3, Modifier.weight(1f))
    }
}

@Composable
private fun FutureSlotCell(program: EpgProgram, modifier: Modifier) {
    Column(
        modifier = modifier.padding(end = 8.dp),
        verticalArrangement = Arrangement.Center
    ) {
        Text(
            text = EpgHelper.formatSlotTime(program.startMs),
            color = TextMuted,
            fontSize = 10.sp
        )
        Text(
            text = program.title,
            color = TextPrimary.copy(alpha = 0.9f),
            fontSize = 12.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
    }
}

@Composable
private fun ChannelLogoView(channel: Channel) {
    var bitmap by remember(channel.logo) { mutableStateOf<ImageBitmap?>(LogoCache.getCached(channel.logo)) }

    LaunchedEffect(channel.logo) {
        if (bitmap == null && channel.logo.isNotEmpty()) {
            bitmap = LogoCache.load(channel.logo)
        }
    }

    val boxBg = if (channel.region == ChannelRegion.HBO) Color(0xFF2B1D3F) else ElevatedColor

    Box(
        modifier = Modifier
            .size(38.dp)
            .clip(RoundedCornerShape(8.dp))
            .background(if (bitmap != null) BgColor else boxBg)
            .border(1.dp, Color.White.copy(alpha = 0.1f), RoundedCornerShape(8.dp)),
        contentAlignment = Alignment.Center
    ) {
        val loaded = bitmap
        if (loaded != null) {
            Image(
                bitmap = loaded,
                contentDescription = channel.name,
                contentScale = ContentScale.Fit,
                modifier = Modifier
                    .fillMaxSize()
                    .padding(4.dp)
            )
        } else {
            val initials = remember(channel.name) {
                channel.name
                    .replace(Regex("\\[.*?]|\\b(HD|TV|LIVE)\\b", RegexOption.IGNORE_CASE), "")
                    .trim()
                    .split(Regex("\\s+"))
                    .filter { it.isNotEmpty() }
                    .let { words ->
                        when {
                            words.isEmpty() -> channel.name.take(2).uppercase()
                            words.size == 1 -> words[0].take(2).uppercase()
                            else -> "${words[0][0]}${words[1][0]}".uppercase()
                        }
                    }
            }
            Text(text = initials, color = TextPrimary, fontSize = 11.sp, fontWeight = FontWeight.Bold)
        }
    }
}

@Composable
private fun TvPillButton(
    label: String,
    selected: Boolean = false,
    focusRequester: FocusRequester? = null,
    onClick: () -> Unit
) {
    var focused by remember { mutableStateOf(false) }

    Box(
        modifier = Modifier
            .then(if (focusRequester != null) Modifier.focusRequester(focusRequester) else Modifier)
            .graphicsLayer {
                val s = if (focused) 1.03f else 1f
                scaleX = s
                scaleY = s
            }
            .clip(RoundedCornerShape(50))
            .background(if (selected) AccentBlue else ElevatedColor)
            .border(
                width = if (focused) 2.dp else 1.dp,
                color = if (focused) Color.White else Color.White.copy(alpha = 0.14f),
                shape = RoundedCornerShape(50)
            )
            .onFocusChanged { focused = it.isFocused }
            .focusable()
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 7.dp),
        contentAlignment = Alignment.Center
    ) {
        Text(
            text = label,
            color = if (selected) Color.White else TextPrimary,
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1
        )
    }
}

@Composable
private fun SearchBox(query: String, onQueryChange: (String) -> Unit) {
    var focused by remember { mutableStateOf(false) }

    Box(
        modifier = Modifier
            .width(190.dp)
            .clip(RoundedCornerShape(8.dp))
            .background(BgColor)
            .border(
                width = if (focused) 2.dp else 1.dp,
                color = if (focused) Color.White else Color.White.copy(alpha = 0.14f),
                shape = RoundedCornerShape(8.dp)
            )
            .onFocusChanged { focused = it.isFocused }
            .padding(horizontal = 10.dp, vertical = 7.dp)
    ) {
        if (query.isEmpty()) {
            Text(text = "Search channel or show…", color = TextMuted, fontSize = 12.sp)
        }
        BasicTextField(
            value = query,
            onValueChange = onQueryChange,
            singleLine = true,
            textStyle = TextStyle(color = TextPrimary, fontSize = 12.sp),
            cursorBrush = SolidColor(AccentBlue),
            modifier = Modifier.fillMaxWidth()
        )
    }
}

@OptIn(UnstableApi::class)
@Composable
private fun FullscreenPlayerOverlay(
    channel: Channel,
    timeSlots: LongArray,
    playerController: PlayerController,
    onClose: () -> Unit
) {
    var osdVisible by remember { mutableStateOf(true) }
    var lastActivityTick by remember { mutableLongStateOf(System.currentTimeMillis()) }
    val playFocus = remember { FocusRequester() }
    val overlayFocus = remember { FocusRequester() }
    val scope = rememberCoroutineScope()
    val slots = remember(channel, timeSlots) { EpgHelper.getChannel4Slots(channel, timeSlots) }

    LaunchedEffect(Unit) {
        delay(50L)
        runCatching { playFocus.requestFocus() }
    }

    // Auto-hide OSD after 4s of inactivity
    LaunchedEffect(lastActivityTick, playerController.uiState) {
        osdVisible = true
        if (playerController.uiState == PlaybackUiState.PLAYING) {
            delay(4000L)
            osdVisible = false
            delay(16L)
            runCatching { overlayFocus.requestFocus() }
        }
    }

    val subtitleLabel = when {
        !playerController.subtitlesEnabled -> "Subtitles: Off"
        playerController.subtitleTracks.isNotEmpty() -> {
            val idx = playerController.activeSubtitleIdx.coerceIn(0, playerController.subtitleTracks.lastIndex)
            "CC: ${playerController.subtitleTracks[idx].label}"
        }
        else -> "Subtitles: On"
    }
    val audioLabel = playerController.audioTracks
        .getOrNull(playerController.activeAudioIdx)
        ?.let { "Audio: ${it.label}" }
        ?: "Audio"

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black)
            .focusRequester(overlayFocus)
            .focusable()
            .onPreviewKeyEvent { evt ->
                if (evt.type == KeyEventType.KeyDown) {
                    lastActivityTick = System.currentTimeMillis()
                    if (evt.nativeKeyEvent.keyCode == KeyEvent.KEYCODE_BACK) {
                        onClose()
                        return@onPreviewKeyEvent true
                    }
                    if (!osdVisible) {
                        osdVisible = true
                        scope.launch {
                            delay(16L)
                            runCatching { playFocus.requestFocus() }
                        }
                        return@onPreviewKeyEvent true
                    }
                }
                false
            }
            .clickable { lastActivityTick = System.currentTimeMillis() }
    ) {
        AndroidView(
            factory = { ctx ->
                PlayerView(ctx).apply {
                    useController = false
                    resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
                    layoutParams = ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                    )
                    player = playerController.player
                }
            },
            update = { view ->
                if (view.player !== playerController.player) {
                    view.player = playerController.player
                }
            },
            onRelease = { view -> view.player = null },
            modifier = Modifier.fillMaxSize()
        )

        if (playerController.uiState == PlaybackUiState.LOADING) {
            Box(
                modifier = Modifier
                    .align(Alignment.Center)
                    .clip(RoundedCornerShape(12.dp))
                    .background(SurfaceColor)
                    .border(1.dp, Color.White.copy(alpha = 0.12f), RoundedCornerShape(12.dp))
                    .padding(horizontal = 18.dp, vertical = 12.dp)
            ) {
                Text(
                    text = playerController.statusMessage.ifEmpty { "Loading ${channel.name}…" },
                    color = TextPrimary,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold
                )
            }
        }

        if (playerController.uiState == PlaybackUiState.ERROR) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(BgColor.copy(alpha = 0.9f)),
                contentAlignment = Alignment.Center
            ) {
                Column(
                    modifier = Modifier
                        .width(420.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .background(SurfaceColor)
                        .border(1.dp, LiveRed.copy(alpha = 0.4f), RoundedCornerShape(14.dp))
                        .padding(20.dp),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Text(text = "Stream Unavailable", color = TextPrimary, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(6.dp))
                    Text(text = playerController.statusMessage, color = TextMuted, fontSize = 12.sp)
                }
            }
        }

        if (osdVisible) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .align(Alignment.BottomCenter)
                    .background(
                        Brush.verticalGradient(
                            colors = listOf(Color.Transparent, Color(0xD90A0D12), BgColor)
                        )
                    )
                    .padding(horizontal = 24.dp, vertical = 20.dp)
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(16.dp))
                        .background(SurfaceColor)
                        .border(1.dp, Color.White.copy(alpha = 0.12f), RoundedCornerShape(16.dp))
                        .padding(horizontal = 20.dp, vertical = 16.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Text(
                                text = channel.name,
                                color = TextPrimary,
                                fontSize = 16.sp,
                                fontWeight = FontWeight.Bold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Text(text = "• LIVE", color = LiveRed, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                        }
                        Spacer(Modifier.height(4.dp))
                        Text(
                            text = "${slots.now.title}  •  Up Next: ${slots.future1.title}",
                            color = TextMuted,
                            fontSize = 12.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Spacer(Modifier.height(8.dp))
                        Box(
                            modifier = Modifier
                                .width(240.dp)
                                .height(4.dp)
                                .clip(RoundedCornerShape(2.dp))
                                .background(BgColor)
                        ) {
                            Box(
                                modifier = Modifier
                                    .fillMaxHeight()
                                    .fillMaxWidth(slots.progress / 100f)
                                    .background(AccentBlue)
                            )
                        }
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        TvPillButton(
                            label = if (playerController.isPaused) "Play" else "Pause",
                            selected = true,
                            focusRequester = playFocus,
                            onClick = {
                                playerController.togglePlayPause()
                                lastActivityTick = System.currentTimeMillis()
                            }
                        )
                        TvPillButton(
                            label = subtitleLabel,
                            selected = playerController.subtitlesEnabled,
                            onClick = {
                                playerController.toggleSubtitles()
                                lastActivityTick = System.currentTimeMillis()
                            }
                        )
                        TvPillButton(
                            label = audioLabel,
                            selected = playerController.audioTracks.size > 1,
                            onClick = {
                                playerController.cycleAudioTrack()
                                lastActivityTick = System.currentTimeMillis()
                            }
                        )
                        TvPillButton(
                            label = "Retry",
                            onClick = {
                                playerController.retry()
                                lastActivityTick = System.currentTimeMillis()
                            }
                        )
                        TvPillButton(
                            label = "Back",
                            onClick = onClose
                        )
                    }
                }
            }
        }
    }
}
