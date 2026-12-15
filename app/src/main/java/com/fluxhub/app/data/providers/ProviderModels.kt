package com.fluxhub.app.data.providers

import com.fluxhub.app.model.QualityTier

enum class ProviderKind(val timeoutMs: Long) {
    BUILT_IN_SERVER(6_000L),
    DEBRID_RESOLVER(6_000L),
    STREMIO_ADDON(4_500L),
    SIDELOADED_CS3(4_500L),
    DIRECT_HTTP_WATERFALL(4_500L),
    USENET(5_000L)
}

data class MediaQuery(
    val title: String,
    val year: Int? = null,
    val imdbId: String? = null,
    val isSeries: Boolean = false,
    val season: Int? = null,
    val episode: Int? = null
)

data class ParsedReleaseMetadata(
    val qualityLabel: String, // "4K", "1080p", "720p", "SD"
    val sourceRip: String,    // "BluRay", "WEB-DL", "WEBRip", "Cam", "Other"
    val hdrBadges: List<String>,
    val bitDepth: String?,
    val audioBadges: List<String>,
    val videoCodec: String?,
    val languages: List<String>,
    val sizeBytes: Long,
    val sizeBucket: String,
    val seeders: Int,
    val isCached: Boolean,
    val isBusyPlaceholder: Boolean
)

data class StreamCandidate(
    val id: String,
    val title: String,
    val url: String,
    val sourceName: String,
    val qualityTier: QualityTier,
    val resolutionLabel: String,
    val editionLabel: String,
    val audioFormat: String,
    val fileSizeLabel: String,
    val headers: Map<String, String> = emptyMap(),
    val isDirectPlayable: Boolean = true,
    val providerCategory: String = "Direct HTTP",
    val sourceType: String = "Direct HTTP",
    val seeders: Int = 0,
    val isCached: Boolean = false,
    val sizeBytes: Long = 0L,
    val parsed: ParsedReleaseMetadata? = null,
    val isMagnet: Boolean = false,
    val latencyMs: Long = 0L
)

interface ProviderEngine {
    val id: String
    val name: String
    val kind: ProviderKind
    val isEnabled: Boolean

    suspend fun searchStreams(query: MediaQuery): List<StreamCandidate>
}

data class SideloadedModuleInfo(
    val id: String,
    val displayName: String,
    val fileName: String,
    val stagedPath: String,
    val enabled: Boolean = true
)
