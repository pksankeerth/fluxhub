package com.fluxhub.app.data.providers

import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.supervisorScope
import kotlinx.coroutines.withTimeoutOrNull

data class PlaybackPreferences(
    val maxQualityCap: String = "4K",
    val allowRemuxOver30Gb: Boolean = false,
    val preferredLanguage: String = "English",
    val allowLocalTorrentProxy: Boolean = false,
    val torrentProxyUrl: String = ""
)

/**
 * Scores and ranks StreamCandidates using weighted watchability rules and
 * produces a top-5 failover queue for instant playback & busy-server bypass.
 */
object BestStreamSelector {

    private const val THIRTY_GB_BYTES = 30L * 1024L * 1024L * 1024L

    fun scoreStream(candidate: StreamCandidate, prefs: PlaybackPreferences = PlaybackPreferences()): Int {
        val meta = candidate.parsed ?: ReleaseMetadataParser.parse(candidate.title, candidate.sizeBytes)
        if (meta.isBusyPlaceholder) return -10_000

        var score = 0

        // 1. Cached Debrid or Direct HTTP priority
        if (meta.isCached || candidate.isCached || candidate.sourceType == "Direct HTTP" || candidate.sourceType == "Personal Server") {
            score += 500
        }

        // 2. Quality score respecting Max Quality Cap
        val qualityScore = when (meta.qualityLabel) {
            "4K" -> if (prefs.maxQualityCap == "4K") 300 else 150
            "1080p" -> 200
            "720p" -> 100
            else -> -500
        }
        score += qualityScore
        if (meta.sourceRip == "Cam") score -= 500

        // 3. Codec / HDR / Audio bonuses
        if (meta.videoCodec == "H.265 HEVC") score += 50
        if (meta.hdrBadges.isNotEmpty()) score += 40
        if (meta.audioBadges.any { it == "ATMOS" || it == "5.1" || it == "DOLBY DIGITAL+" }) score += 30

        // 4. File-size guardrail (>30 GB penalized unless Allow Remux is ON)
        val bytes = maxOf(candidate.sizeBytes, meta.sizeBytes)
        if (bytes > THIRTY_GB_BYTES && !prefs.allowRemuxOver30Gb) {
            score -= 400
        }

        // 5. Preferred audio language
        if (meta.languages.any { it.equals(prefs.preferredLanguage, ignoreCase = true) }) {
            score += 120
        }

        // 6. Latency bonus/penalty (fast-responding resolvers win ties)
        when {
            candidate.latencyMs in 1L..800L -> score += 60
            candidate.latencyMs in 801L..1_500L -> score += 30
            candidate.latencyMs > 3_000L -> score -= 20
        }

        return score
    }

    fun selectTopFailoverQueue(
        candidates: List<StreamCandidate>,
        prefs: PlaybackPreferences = PlaybackPreferences(),
        limit: Int = 5
    ): List<StreamCandidate> {
        return candidates
            .filter { !(it.parsed?.isBusyPlaceholder ?: false) }
            .sortedByDescending { scoreStream(it, prefs) }
            .take(limit)
    }

    fun formatBadgeSummary(candidate: StreamCandidate): String {
        val meta = candidate.parsed ?: ReleaseMetadataParser.parse(candidate.title, candidate.sizeBytes)
        val parts = mutableListOf(meta.qualityLabel)
        if (meta.hdrBadges.isNotEmpty()) parts.add(meta.hdrBadges.joinToString("/"))
        if (meta.videoCodec == "H.265 HEVC") parts.add("HEVC")
        if (meta.isCached || candidate.isCached) parts.add("Cached")
        return parts.joinToString(" • ")
    }

    /**
     * Gives priority providers a 2.5s fast-response race window so ▶ Play best
     * starts immediately without waiting for slow scrapers.
     */
    suspend fun raceBestStreams(
        providers: List<ProviderEngine>,
        query: MediaQuery,
        prefs: PlaybackPreferences = PlaybackPreferences(),
        fastWindowMs: Long = 2_500L
    ): List<StreamCandidate> = supervisorScope {
        val enabled = providers.filter { it.isEnabled }
        if (enabled.isEmpty()) return@supervisorScope emptyList()

        val fastResults = enabled.map { provider ->
            async {
                runCatching {
                    withTimeoutOrNull(fastWindowMs) {
                        provider.searchStreams(query)
                    }.orEmpty()
                }.getOrDefault(emptyList())
            }
        }.awaitAll().flatten()

        selectTopFailoverQueue(fastResults, prefs, limit = 5)
    }

    /**
     * Hybrid Smart Fallback:
     * 1. Races optional Pro/Personal providers within a 2.5s fast window.
     * 2. If Pro sources return 0 streams (or on fresh install with zero setup),
     *    immediately runs the 52-Source Built-In Waterfall Engine.
     */
    suspend fun hybridPlayBest(
        proProviders: List<ProviderEngine>,
        waterfallEngine: ProviderEngine,
        query: MediaQuery,
        prefs: PlaybackPreferences = PlaybackPreferences()
    ): List<StreamCandidate> {
        val proQueue = raceBestStreams(proProviders, query, prefs, fastWindowMs = 2_500L)
        if (proQueue.isNotEmpty()) return proQueue

        if (!waterfallEngine.isEnabled) return emptyList()
        val fallbackResults = runCatching { waterfallEngine.searchStreams(query) }.getOrDefault(emptyList())
        return selectTopFailoverQueue(fallbackResults, prefs, limit = 5)
    }
}
