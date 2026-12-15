package com.fluxhub.app.ui

import androidx.activity.compose.BackHandler
import androidx.annotation.OptIn
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.C
import androidx.media3.common.Player
import androidx.media3.common.Tracks
import androidx.media3.common.util.UnstableApi
import androidx.media3.ui.PlayerView
import com.fluxhub.app.data.providers.ReleaseMetadataParser
import com.fluxhub.app.data.providers.StreamCandidate
import com.fluxhub.app.player.SingletonPlayerManager
import com.fluxhub.app.player.TrackOption
import com.fluxhub.app.ui.theme.*
import kotlinx.coroutines.delay

@OptIn(UnstableApi::class)
@Composable
fun UnifiedPlayerOverlay(
    title: String,
    streamUrl: String,
    sourceLabel: String,
    headers: Map<String, String> = emptyMap(),
    failoverQueue: List<StreamCandidate> = emptyList(),
    onClose: () -> Unit
) {
    val context = LocalContext.current
    var queueIndex by remember(streamUrl) { mutableIntStateOf(0) }
    val activeCandidate = failoverQueue.getOrNull(queueIndex)
    val activeUrl = activeCandidate?.url ?: streamUrl
    val activeTitle = activeCandidate?.title ?: title
    val activeHeaders = activeCandidate?.headers ?: headers

    val player = remember(activeUrl, activeHeaders) {
        SingletonPlayerManager.prepareStream(context, activeUrl, activeTitle, activeHeaders)
    }

    var isPlaying by remember { mutableStateOf(true) }
    var isBuffering by remember { mutableStateOf(true) }
    var positionMs by remember { mutableLongStateOf(0L) }
    var durationMs by remember { mutableLongStateOf(0L) }
    var audioTracks by remember { mutableStateOf<List<TrackOption>>(emptyList()) }
    var subtitleTracks by remember { mutableStateOf<List<TrackOption>>(emptyList()) }
    var showAudioDialog by remember { mutableStateOf(false) }
    var showSubtitleDialog by remember { mutableStateOf(false) }
    var playerError by remember { mutableStateOf<String?>(null) }
    var failoverBanner by remember { mutableStateOf<String?>(null) }

    var hudVisible by remember { mutableStateOf(true) }
    var lastInteractionMs by remember { mutableLongStateOf(System.currentTimeMillis()) }
    var centerFeedback by remember { mutableStateOf<String?>(null) }
    var isSurfaceFocused by remember { mutableStateOf(true) }

    val surfaceFocusRequester = remember { FocusRequester() }
    val audioButtonFocusRequester = remember { FocusRequester() }

    val displayTitle = remember(activeTitle) { cleanDisplayTitle(activeTitle) }
    val qualityBadge = remember(activeTitle, activeCandidate) {
        val meta = activeCandidate?.parsed ?: ReleaseMetadataParser.parse(activeTitle)
        val hdr = meta.hdrBadges.firstOrNull()
        if (hdr != null) "${meta.qualityLabel} $hdr" else meta.qualityLabel
    }

    fun tryNextFailover(reason: String): Boolean {
        if (queueIndex + 1 < failoverQueue.size) {
            queueIndex += 1
            failoverBanner = "Switching to backup stream (${queueIndex + 1}/${failoverQueue.size})..."
            playerError = null
            return true
        }
        return false
    }

    fun revealHud() {
        hudVisible = true
        lastInteractionMs = System.currentTimeMillis()
    }

    BackHandler(enabled = true) {
        when {
            showAudioDialog -> showAudioDialog = false
            showSubtitleDialog -> showSubtitleDialog = false
            hudVisible && playerError == null -> {
                hudVisible = false
                runCatching { surfaceFocusRequester.requestFocus() }
            }
            else -> onClose()
        }
    }

    LaunchedEffect(Unit) {
        runCatching { surfaceFocusRequester.requestFocus() }
    }

    // Auto-hide HUD after 3 seconds of active playback
    LaunchedEffect(hudVisible, lastInteractionMs, isPlaying, isBuffering, showAudioDialog, showSubtitleDialog, playerError) {
        if (hudVisible && isPlaying && !isBuffering && !showAudioDialog && !showSubtitleDialog && playerError == null) {
            delay(3_000L)
            hudVisible = false
            runCatching { surfaceFocusRequester.requestFocus() }
        }
    }

    // Fade center feedback indicator cleanly
    LaunchedEffect(centerFeedback) {
        if (centerFeedback != null) {
            delay(1_100L)
            centerFeedback = null
        }
    }

    DisposableEffect(player) {
        val listener = object : Player.Listener {
            override fun onIsPlayingChanged(playing: Boolean) {
                isPlaying = playing
            }

            override fun onPlaybackStateChanged(playbackState: Int) {
                isBuffering = playbackState == Player.STATE_BUFFERING
                if (playbackState == Player.STATE_READY) {
                    playerError = null
                    failoverBanner = null
                }
            }

            override fun onTracksChanged(tracks: Tracks) {
                audioTracks = SingletonPlayerManager.extractTracks(tracks, C.TRACK_TYPE_AUDIO)
                subtitleTracks = SingletonPlayerManager.extractTracks(tracks, C.TRACK_TYPE_TEXT)
            }

            override fun onPlayerError(error: androidx.media3.common.PlaybackException) {
                if (!tryNextFailover("HTTP/Stream error")) {
                    playerError = error.localizedMessage ?: "Playback failed. Try Open in VLC."
                }
            }
        }
        player.addListener(listener)
        onDispose {
            player.removeListener(listener)
            SingletonPlayerManager.pauseAndClear()
        }
    }

    LaunchedEffect(player, queueIndex) {
        var bufferingElapsedMs = 0L
        while (true) {
            positionMs = player.currentPosition.coerceAtLeast(0L)
            durationMs = player.duration.coerceAtLeast(0L)
            if (isBuffering && positionMs == 0L) {
                bufferingElapsedMs += 500L
                if (bufferingElapsedMs > 5_000L && tryNextFailover("5s stall")) {
                    bufferingElapsedMs = 0L
                }
            } else {
                bufferingElapsedMs = 0L
            }
            delay(500L)
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black)
            .onPreviewKeyEvent { ev ->
                if (ev.type != KeyEventType.KeyDown) return@onPreviewKeyEvent false
                when (ev.key) {
                    Key.DirectionLeft -> {
                        if (isSurfaceFocused || !hudVisible) {
                            val target = (player.currentPosition - 10_000L).coerceAtLeast(0L)
                            player.seekTo(target)
                            positionMs = target
                            centerFeedback = "-10s"
                            revealHud()
                            true
                        } else {
                            lastInteractionMs = System.currentTimeMillis()
                            false
                        }
                    }
                    Key.DirectionRight -> {
                        if (isSurfaceFocused || !hudVisible) {
                            val rawTarget = player.currentPosition + 10_000L
                            val target = if (durationMs > 0L) rawTarget.coerceAtMost(durationMs) else rawTarget
                            player.seekTo(target)
                            positionMs = target
                            centerFeedback = "+10s"
                            revealHud()
                            true
                        } else {
                            lastInteractionMs = System.currentTimeMillis()
                            false
                        }
                    }
                    Key.DirectionCenter, Key.Enter -> {
                        if (isSurfaceFocused || !hudVisible) {
                            if (player.isPlaying) {
                                player.pause()
                                centerFeedback = "Paused"
                                revealHud()
                            } else {
                                player.play()
                                centerFeedback = "Playing"
                                revealHud()
                            }
                            true
                        } else {
                            lastInteractionMs = System.currentTimeMillis()
                            false
                        }
                    }
                    Key.DirectionUp, Key.DirectionDown -> {
                        if (!hudVisible) {
                            revealHud()
                            runCatching { audioButtonFocusRequester.requestFocus() }
                            true
                        } else {
                            lastInteractionMs = System.currentTimeMillis()
                            false
                        }
                    }
                    else -> false
                }
            }
    ) {
        // Full-bleed video surface (focusable for direct D-pad Left/Right/OK)
        AndroidView(
            factory = { ctx ->
                PlayerView(ctx).apply {
                    useController = false
                    this.player = player
                }
            },
            update = { view ->
                if (view.player !== player) {
                    view.player = player
                }
            },
            modifier = Modifier
                .fillMaxSize()
                .focusRequester(surfaceFocusRequester)
                .onFocusChanged { isSurfaceFocused = it.isFocused }
                .focusable()
        )

        // Subtle center play/pause/seek indicator
        AnimatedVisibility(
            visible = centerFeedback != null,
            enter = fadeIn(),
            exit = fadeOut(),
            modifier = Modifier.align(Alignment.Center)
        ) {
            Surface(
                color = Color(0xAA000000),
                shape = CircleShape
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 20.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(
                        imageVector = when (centerFeedback) {
                            "-10s" -> Icons.Rounded.Replay10
                            "+10s" -> Icons.Rounded.Forward10
                            "Paused" -> Icons.Rounded.Pause
                            else -> Icons.Rounded.PlayArrow
                        },
                        contentDescription = null,
                        tint = FluxAccentCyan,
                        modifier = Modifier.size(22.dp)
                    )
                    Text(
                        text = centerFeedback.orEmpty(),
                        color = Color.White,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold
                    )
                }
            }
        }

        // Sleek Top Gradient HUD (no heavy opaque box)
        AnimatedVisibility(
            visible = hudVisible || playerError != null,
            enter = fadeIn(),
            exit = fadeOut(),
            modifier = Modifier.align(Alignment.TopCenter)
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(
                        Brush.verticalGradient(
                            listOf(Color(0xCC000000), Color(0x66000000), Color.Transparent)
                        )
                    )
                    .padding(horizontal = 24.dp, vertical = 18.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(
                    onClick = onClose,
                    modifier = Modifier.size(36.dp)
                ) {
                    Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back", tint = Color.White)
                }
                Spacer(modifier = Modifier.width(10.dp))
                Text(
                    text = displayTitle,
                    color = Color.White,
                    fontWeight = FontWeight.Bold,
                    fontSize = 17.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false)
                )
                Spacer(modifier = Modifier.width(10.dp))
                Surface(
                    color = Color(0x33FFFFFF),
                    shape = RoundedCornerShape(6.dp)
                ) {
                    Text(
                        text = qualityBadge,
                        color = FluxAccentCyan,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                    )
                }
                failoverBanner?.let { banner ->
                    Spacer(modifier = Modifier.width(10.dp))
                    Surface(
                        color = FluxWarnAmber.copy(alpha = 0.25f),
                        shape = CircleShape
                    ) {
                        Text(
                            text = banner,
                            color = FluxWarnAmber,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
                        )
                    }
                }
                Spacer(modifier = Modifier.weight(1f))
                FilledTonalButton(
                    onClick = { SingletonPlayerManager.openInVlc(context, activeUrl, displayTitle) },
                    colors = ButtonDefaults.filledTonalButtonColors(containerColor = Color(0x33FFFFFF)),
                    shape = CircleShape,
                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp)
                ) {
                    Icon(Icons.AutoMirrored.Rounded.OpenInNew, contentDescription = null, tint = Color.White, modifier = Modifier.size(15.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Open in VLC", color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 12.sp)
                }
            }
        }

        // Buffering indicator
        if (isBuffering && playerError == null) {
            Surface(
                color = Color(0x99000000),
                shape = CircleShape,
                modifier = Modifier.align(Alignment.Center)
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 18.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    CircularProgressIndicator(modifier = Modifier.size(18.dp), color = FluxAccentCyan, strokeWidth = 2.dp)
                    Text("Tuning stream...", color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                }
            }
        }

        // Error banner if stream cannot be decoded natively
        playerError?.let { err ->
            GlassSurface(
                modifier = Modifier
                    .align(Alignment.Center)
                    .padding(24.dp),
                cornerRadius = 18.dp,
                elevated = true
            ) {
                Column(
                    modifier = Modifier.padding(18.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Icon(Icons.Rounded.WarningAmber, contentDescription = null, tint = FluxWarnAmber, modifier = Modifier.size(32.dp))
                    Text(err, color = Color.White, fontSize = 13.sp)
                    Button(
                        onClick = { SingletonPlayerManager.openInVlc(context, activeUrl, displayTitle) },
                        colors = ButtonDefaults.buttonColors(containerColor = FluxWarnAmber)
                    ) {
                        Text("Open in VLC Fallback", color = Color.Black, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }

        // Sleek Bottom Gradient HUD (~10% screen height, slim 4dp progress bar, no transport buttons)
        AnimatedVisibility(
            visible = hudVisible,
            enter = fadeIn(),
            exit = fadeOut(),
            modifier = Modifier.align(Alignment.BottomCenter)
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(
                        Brush.verticalGradient(
                            listOf(Color.Transparent, Color(0x88000000), Color(0xDD000000))
                        )
                    )
                    .padding(horizontal = 24.dp, vertical = 14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                val progress = if (durationMs > 0) (positionMs.toFloat() / durationMs.toFloat()).coerceIn(0f, 1f) else 0f
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(4.dp)
                        .clip(CircleShape)
                        .background(Color(0x44FFFFFF))
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxHeight()
                            .fillMaxWidth(progress)
                            .clip(CircleShape)
                            .background(Brush.horizontalGradient(listOf(FluxAccentCyan, Color.White)))
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = "${formatDuration(positionMs)} / ${formatDuration(durationMs)}",
                        color = Color(0xFFE2E8F0),
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Medium
                    )

                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilledTonalButton(
                            onClick = { showAudioDialog = true },
                            colors = ButtonDefaults.filledTonalButtonColors(containerColor = Color(0x33FFFFFF)),
                            shape = CircleShape,
                            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp),
                            modifier = Modifier.focusRequester(audioButtonFocusRequester)
                        ) {
                            Icon(Icons.Rounded.Audiotrack, contentDescription = null, tint = Color.White, modifier = Modifier.size(15.dp))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text("Audio", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                        FilledTonalButton(
                            onClick = { showSubtitleDialog = true },
                            colors = ButtonDefaults.filledTonalButtonColors(containerColor = Color(0x33FFFFFF)),
                            shape = CircleShape,
                            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp)
                        ) {
                            Icon(Icons.Rounded.Subtitles, contentDescription = null, tint = Color.White, modifier = Modifier.size(15.dp))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text("Subtitles", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }
        }
    }

    if (showAudioDialog) {
        TrackSelectorDialog(
            title = "Select Audio Track",
            tracks = audioTracks,
            includeDisableOption = false,
            onSelect = { opt ->
                SingletonPlayerManager.selectTrack(player, C.TRACK_TYPE_AUDIO, opt)
                showAudioDialog = false
                revealHud()
            },
            onDismiss = {
                showAudioDialog = false
                revealHud()
            }
        )
    }

    if (showSubtitleDialog) {
        TrackSelectorDialog(
            title = "Select Subtitle Track",
            tracks = subtitleTracks,
            includeDisableOption = true,
            onSelect = { opt ->
                SingletonPlayerManager.selectTrack(player, C.TRACK_TYPE_TEXT, opt)
                showSubtitleDialog = false
                revealHud()
            },
            onDismiss = {
                showSubtitleDialog = false
                revealHud()
            }
        )
    }
}

private fun cleanDisplayTitle(rawTitle: String): String {
    val withoutExt = rawTitle.replace(Regex("""\.(mkv|mp4|avi|m3u8|ts)$""", RegexOption.IGNORE_CASE), "")
    val tokens = withoutExt.split('.', ' ', '_')
    val stopWords = setOf(
        "2160p", "1080p", "720p", "480p", "4k", "uhd", "web-dl", "webdl", "webrip",
        "bluray", "bdrip", "remux", "hdr", "hdr10", "dv", "hevc", "h265", "x265",
        "h264", "x264", "10bit", "ddp5", "eac3", "ac3", "atmos", "dts", "aac"
    )
    val cleaned = tokens.takeWhile { token ->
        !stopWords.contains(token.lowercase())
    }.joinToString(" ").trim()
    return cleaned.ifBlank { withoutExt.replace('.', ' ').trim() }
}

@Composable
private fun TrackSelectorDialog(
    title: String,
    tracks: List<TrackOption>,
    includeDisableOption: Boolean,
    onSelect: (TrackOption?) -> Unit,
    onDismiss: () -> Unit
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title, fontWeight = FontWeight.Bold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                if (includeDisableOption) {
                    TextButton(onClick = { onSelect(null) }) {
                        Text("Off / Disabled")
                    }
                }
                if (tracks.isEmpty()) {
                    Text("No tracks reported for this stream.", fontSize = 13.sp, color = Color(0xFF94A3B8))
                } else {
                    tracks.forEach { track ->
                        TextButton(onClick = { onSelect(track) }) {
                            Text(
                                text = if (track.isSelected) "✓ ${track.label}" else track.label,
                                color = if (track.isSelected) FluxAccentCyan else Color.White
                            )
                        }
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) { Text("Close") }
        }
    )
}

private fun formatDuration(ms: Long): String {
    if (ms <= 0L) return "00:00"
    val totalSeconds = ms / 1000L
    val hours = totalSeconds / 3600L
    val minutes = (totalSeconds % 3600L) / 60L
    val seconds = totalSeconds % 60L
    return if (hours > 0) {
        "%d:%02d:%02d".format(hours, minutes, seconds)
    } else {
        "%02d:%02d".format(minutes, seconds)
    }
}
