package com.fluxhub.app.ui

import androidx.annotation.OptIn
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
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
    val activeSource = activeCandidate?.sourceName ?: sourceLabel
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

    fun tryNextFailover(reason: String): Boolean {
        if (queueIndex + 1 < failoverQueue.size) {
            queueIndex += 1
            failoverBanner = "Server busy ($reason) — switching to backup stream (${queueIndex + 1}/${failoverQueue.size})..."
            playerError = null
            return true
        }
        return false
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
            .background(Color(0xF005080F))
    ) {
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
            modifier = Modifier.fillMaxSize()
        )

        // Top translucent glass bar
        GlassSurface(
            modifier = Modifier
                .align(Alignment.TopCenter)
                .fillMaxWidth()
                .padding(16.dp),
            cornerRadius = 20.dp,
            elevated = true
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(onClick = onClose) {
                    Icon(Icons.Rounded.ArrowBack, contentDescription = "Close Player", tint = Color.White)
                }
                Spacer(modifier = Modifier.width(8.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = activeTitle,
                        color = Color.White,
                        fontWeight = FontWeight.Bold,
                        fontSize = 16.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = failoverBanner ?: "Media3 Singleton · $activeSource",
                        color = if (failoverBanner != null) FluxWarnAmber else FluxAccentCyan,
                        fontSize = 12.sp
                    )
                }
                Button(
                    onClick = { SingletonPlayerManager.openInVlc(context, activeUrl, activeTitle) },
                    colors = ButtonDefaults.buttonColors(containerColor = FluxWarnAmber),
                    shape = RoundedCornerShape(12.dp)
                ) {
                    Icon(Icons.Rounded.OpenInNew, contentDescription = null, tint = Color.Black, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Open in VLC", color = Color.Black, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                }
            }
        }

        // Buffering indicator for Live TV / VOD tuning
        if (isBuffering && playerError == null) {
            GlassSurface(
                modifier = Modifier.align(Alignment.Center),
                cornerRadius = 16.dp,
                elevated = true
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 18.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    CircularProgressIndicator(modifier = Modifier.size(20.dp), color = FluxAccentCyan, strokeWidth = 2.dp)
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
                        onClick = { SingletonPlayerManager.openInVlc(context, activeUrl, activeTitle) },
                        colors = ButtonDefaults.buttonColors(containerColor = FluxWarnAmber)
                    ) {
                        Text("Open in VLC Fallback", color = Color.Black, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }

        // Bottom translucent glass transport & track controls
        GlassSurface(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .padding(16.dp),
            cornerRadius = 22.dp,
            elevated = true
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 12.dp)
            ) {
                val progress = if (durationMs > 0) (positionMs.toFloat() / durationMs.toFloat()).coerceIn(0f, 1f) else 0f
                Slider(
                    value = progress,
                    onValueChange = { fraction ->
                        if (durationMs > 0) {
                            player.seekTo((durationMs * fraction).toLong())
                        }
                    },
                    colors = SliderDefaults.colors(
                        thumbColor = FluxAccentCyan,
                        activeTrackColor = FluxAccentCyan
                    )
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = "${formatDuration(positionMs)} / ${formatDuration(durationMs)}",
                        color = Color(0xFFCBD5E1),
                        fontSize = 12.sp
                    )

                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        IconButton(onClick = { player.seekTo((player.currentPosition - 10_000L).coerceAtLeast(0L)) }) {
                            Icon(Icons.Rounded.Replay10, contentDescription = "Seek Back 10s", tint = Color.White)
                        }
                        FilledIconButton(
                            onClick = {
                                if (player.isPlaying) player.pause() else player.play()
                            },
                            colors = IconButtonDefaults.filledIconButtonColors(containerColor = FluxAccentCyan)
                        ) {
                            Icon(
                                imageVector = if (isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                                contentDescription = if (isPlaying) "Pause" else "Play",
                                tint = Color.Black
                            )
                        }
                        IconButton(onClick = { player.seekTo(player.currentPosition + 10_000L) }) {
                            Icon(Icons.Rounded.Forward10, contentDescription = "Seek Forward 10s", tint = Color.White)
                        }
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        OutlinedButton(onClick = { showAudioDialog = true }) {
                            Icon(Icons.Rounded.Audiotrack, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(modifier = Modifier.width(4.dp))
                            Text("Audio", fontSize = 12.sp)
                        }
                        OutlinedButton(onClick = { showSubtitleDialog = true }) {
                            Icon(Icons.Rounded.Subtitles, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(modifier = Modifier.width(4.dp))
                            Text("Subtitles", fontSize = 12.sp)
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
            },
            onDismiss = { showAudioDialog = false }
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
            },
            onDismiss = { showSubtitleDialog = false }
        )
    }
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
