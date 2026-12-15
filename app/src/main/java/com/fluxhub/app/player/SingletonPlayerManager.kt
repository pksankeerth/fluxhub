package com.fluxhub.app.player

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.TrackGroup
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.Tracks
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import com.fluxhub.app.BuildConfig

data class TrackOption(
    val id: String,
    val label: String,
    val group: TrackGroup,
    val trackIndex: Int,
    val isSelected: Boolean
)

/**
 * Maintains a single shared ExoPlayer instance across the entire app lifecycle
 * to prevent MediaCodec hardware decoder exhaustion on Fire TV / Android TV sticks.
 */
object SingletonPlayerManager {

    @Volatile
    private var sharedPlayer: ExoPlayer? = null

    @Volatile
    private var activeFailoverQueue: List<com.fluxhub.app.data.providers.StreamCandidate> = emptyList()

    @Volatile
    private var activeFailoverIndex: Int = 0

    fun setFailoverQueue(queue: List<com.fluxhub.app.data.providers.StreamCandidate>) {
        activeFailoverQueue = queue
        activeFailoverIndex = 0
    }

    fun currentFailoverIndex(): Int = activeFailoverIndex

    fun currentQueueSize(): Int = activeFailoverQueue.size

    fun advanceFailover(): com.fluxhub.app.data.providers.StreamCandidate? {
        val nextIndex = activeFailoverIndex + 1
        if (nextIndex >= activeFailoverQueue.size) return null
        activeFailoverIndex = nextIndex
        return activeFailoverQueue[nextIndex]
    }

    fun getOrCreatePlayer(context: Context): ExoPlayer {
        return sharedPlayer ?: synchronized(this) {
            sharedPlayer ?: ExoPlayer.Builder(context.applicationContext)
                .build()
                .also { sharedPlayer = it }
        }
    }

    @OptIn(UnstableApi::class)
    fun prepareStream(
        context: Context,
        url: String,
        title: String,
        headers: Map<String, String> = emptyMap()
    ): ExoPlayer {
        val player = getOrCreatePlayer(context)
        player.stop()
        player.clearMediaItems()
        val mediaItem = MediaItem.Builder()
            .setUri(url)
            .setMediaMetadata(
                MediaMetadata.Builder()
                    .setTitle(title)
                    .build()
            )
            .build()
        val dataSourceFactory = DefaultHttpDataSource.Factory()
            .setUserAgent(headers["User-Agent"] ?: "FluxHub/${BuildConfig.VERSION_NAME} (Android TV)")
            .setAllowCrossProtocolRedirects(true)
            .setConnectTimeoutMs(10_000)
            .setReadTimeoutMs(15_000)
            .apply {
                if (headers.isNotEmpty()) {
                    setDefaultRequestProperties(headers)
                }
            }
        val mediaSource = DefaultMediaSourceFactory(dataSourceFactory)
            .createMediaSource(mediaItem)
        player.setMediaSource(mediaSource)
        player.prepare()
        player.playWhenReady = true
        return player
    }

    fun pauseAndClear() {
        sharedPlayer?.let { player ->
            player.playWhenReady = false
            player.stop()
            player.clearMediaItems()
        }
    }

    fun releasePlayer() {
        synchronized(this) {
            sharedPlayer?.release()
            sharedPlayer = null
        }
    }

    @OptIn(UnstableApi::class)
    fun extractTracks(tracks: Tracks, trackType: @C.TrackType Int): List<TrackOption> {
        val result = mutableListOf<TrackOption>()
        tracks.groups.forEachIndexed { groupIdx, trackGroup ->
            if (trackGroup.type == trackType) {
                for (i in 0 until trackGroup.length) {
                    val format = trackGroup.getTrackFormat(i)
                    val lang = format.language?.uppercase() ?: "UND"
                    val label = format.label ?: "$lang Track ${result.size + 1}"
                    result.add(
                        TrackOption(
                            id = "${trackType}_${groupIdx}_$i",
                            label = "$label ($lang)",
                            group = trackGroup.mediaTrackGroup,
                            trackIndex = i,
                            isSelected = trackGroup.isTrackSelected(i)
                        )
                    )
                }
            }
        }
        return result
    }

    fun selectTrack(player: ExoPlayer, trackType: @C.TrackType Int, option: TrackOption?) {
        val builder = player.trackSelectionParameters.buildUpon()
        if (option == null) {
            builder.setTrackTypeDisabled(trackType, true)
        } else {
            builder.setTrackTypeDisabled(trackType, false)
            builder.setOverrideForType(TrackSelectionOverride(option.group, option.trackIndex))
        }
        player.trackSelectionParameters = builder.build()
    }

    fun openInVlc(context: Context, url: String, title: String) {
        val uri = Uri.parse(url)
        val vlcIntent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "video/*")
            setPackage("org.videolan.vlc")
            putExtra("title", title)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        try {
            context.startActivity(vlcIntent)
        } catch (_: ActivityNotFoundException) {
            val fallbackIntent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "video/*")
                putExtra("title", title)
            }
            val chooser = Intent.createChooser(fallbackIntent, "Open stream with").apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            runCatching { context.startActivity(chooser) }
        }
    }

    fun openMagnetExternal(context: Context, magnetUrl: String) {
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(magnetUrl)).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        runCatching { context.startActivity(intent) }
    }
}
