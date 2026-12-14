package com.fluxhub.app.data.db

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey
import com.fluxhub.app.model.MediaItem
import com.fluxhub.app.model.QualityTier

/**
 * Indexed VOD catalog entry stored in Room SQLite to avoid in-memory OOMs
 * on 1.5GB-2GB Fire TV sticks.
 */
@Entity(
    tableName = "vod_catalog",
    indices = [
        Index(value = ["title"]),
        Index(value = ["mediaType"]),
        Index(value = ["qualityTier"])
    ]
)
data class VodCatalogEntity(
    @PrimaryKey val id: String,
    val title: String,
    val mediaType: String, // "movie" or "series"
    val year: Int,
    val genre: String,
    val runtimeMinutes: Int,
    val synopsis: String,
    val qualityTier: String, // QualityTier.name
    val resolutionLabel: String,
    val editionLabel: String,
    val audioFormat: String,
    val fileSizeLabel: String,
    val sourceName: String,
    val streamUrl: String?,
    val inMyList: Boolean = false,
    val posterUrl: String? = null,
    val backdropUrl: String? = null,
    val imdbId: String? = null
) {
    fun toMediaItem(): MediaItem = MediaItem(
        id = id,
        title = title,
        year = year,
        genre = genre,
        runtimeMinutes = runtimeMinutes,
        synopsis = synopsis,
        qualityTier = runCatching { QualityTier.valueOf(qualityTier) }.getOrDefault(QualityTier.UNKNOWN),
        resolutionLabel = resolutionLabel,
        editionLabel = editionLabel,
        audioFormat = audioFormat,
        fileSizeLabel = fileSizeLabel,
        sourceName = sourceName,
        streamUrl = streamUrl,
        isSeries = mediaType.equals("series", ignoreCase = true),
        posterUrl = posterUrl,
        backdropUrl = backdropUrl,
        imdbId = imdbId
    )

    companion object {
        fun fromMediaItem(item: MediaItem, inMyList: Boolean = false): VodCatalogEntity = VodCatalogEntity(
            id = item.id,
            title = item.title,
            mediaType = if (item.isSeries) "series" else "movie",
            year = item.year,
            genre = item.genre,
            runtimeMinutes = item.runtimeMinutes,
            synopsis = item.synopsis,
            qualityTier = item.qualityTier.name,
            resolutionLabel = item.resolutionLabel,
            editionLabel = item.editionLabel,
            audioFormat = item.audioFormat,
            fileSizeLabel = item.fileSizeLabel,
            sourceName = item.sourceName,
            streamUrl = item.streamUrl,
            inMyList = inMyList,
            posterUrl = item.posterUrl,
            backdropUrl = item.backdropUrl,
            imdbId = item.imdbId
        )
    }
}

/**
 * Per-profile My List bookmark entry.
 */
@Entity(
    tableName = "my_list_entries",
    primaryKeys = ["profileId", "vodId"],
    indices = [Index(value = ["profileId"])]
)
data class MyListEntity(
    val profileId: String,
    val vodId: String
)

/**
 * Indexed IPTV / Live TV channel entry stored in Room SQLite so large M3U
 * playlists can be queried without holding thousands of objects in memory.
 */
@Entity(
    tableName = "live_channels",
    indices = [
        Index(value = ["profileId"]),
        Index(value = ["category"]),
        Index(value = ["channelName"]),
        Index(value = ["epgId"])
    ]
)
data class LiveChannelEntity(
    @PrimaryKey val id: String,
    val profileId: String = "default",
    val channelName: String,
    val category: String,
    val epgId: String,
    val streamUrl: String,
    val logoUrl: String? = null,
    val language: String = "English",
    val qualityLabel: String = "1080p",
    val isConnected: Boolean = true,
    val isFavorite: Boolean = false,
    val isDemo: Boolean = false
)
