package com.fluxhub.app.data.providers

import android.content.Context
import com.fluxhub.app.data.db.FluxHubDatabase
import com.fluxhub.app.model.ProviderProfile
import com.fluxhub.app.model.QualityTier
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.URL
import java.net.URLEncoder
import javax.net.ssl.HttpsURLConnection

/**
 * Loads remote JSON endpoint manifests for the 55-Source Direct HTTP Waterfall
 * and custom external HTTP stream resolvers.
 */
class DirectHttpWaterfallProvider(
    private val profile: ProviderProfile
) : ProviderEngine {

    override val id: String = profile.id
    override val name: String = profile.name
    override val kind: ProviderKind = ProviderKind.DIRECT_HTTP_WATERFALL
    override val isEnabled: Boolean = profile.enabled

    override suspend fun searchStreams(query: MediaQuery): List<StreamCandidate> = withContext(Dispatchers.IO) {
        if (!profile.enabled) return@withContext emptyList()
        if (profile.baseUrl.contains(".example.internal", ignoreCase = true)) return@withContext emptyList()
        if (!profile.baseUrl.startsWith("https://", ignoreCase = true)) return@withContext emptyList()

        val encodedTitle = URLEncoder.encode(query.title, "UTF-8")
        val endpoint = if (profile.baseUrl.contains("{query}")) {
            profile.baseUrl.replace("{query}", encodedTitle)
        } else {
            val base = profile.baseUrl.trimEnd('/')
            val imdb = query.imdbId.orEmpty()
            "$base?title=$encodedTitle&imdb=$imdb&type=${if (query.isSeries) "series" else "movie"}"
        }

        val startMs = System.currentTimeMillis()
        runCatching {
            val conn = (URL(endpoint).openConnection() as HttpsURLConnection).apply {
                connectTimeout = 4_000
                readTimeout = 4_000
                requestMethod = "GET"
                setRequestProperty("Accept", "application/json")
            }
            try {
                if (conn.responseCode == 429 || conn.responseCode == 503) {
                    return@runCatching emptyList()
                }
                if (conn.responseCode !in 200..299) return@runCatching emptyList()
                val body = conn.inputStream.bufferedReader().use { it.readText() }
                val latency = (System.currentTimeMillis() - startMs).coerceAtLeast(1L)
                parseWaterfallJson(body, query.title, latency)
            } finally {
                conn.disconnect()
            }
        }.getOrDefault(emptyList())
    }

    fun parseWaterfallJson(jsonBody: String, fallbackTitle: String, latencyMs: Long = 0L): List<StreamCandidate> {
        val arr = runCatching {
            val trimmed = jsonBody.trim()
            if (trimmed.startsWith("[")) JSONArray(trimmed)
            else JSONObject(trimmed).optJSONArray("streams") ?: JSONObject(trimmed).optJSONArray("sources")
        }.getOrNull() ?: return emptyList()

        return buildList {
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val url = obj.optString("url").trim()
                if (!url.startsWith("https://", ignoreCase = true)) continue
                val rawTitle = obj.optString("title", obj.optString("name", fallbackTitle))
                val parsed = ReleaseMetadataParser.parse(rawTitle)
                if (parsed.isBusyPlaceholder) continue
                add(
                    StreamCandidate(
                        id = "${profile.id}-http-$i-${url.hashCode()}",
                        title = rawTitle,
                        url = url,
                        sourceName = obj.optString("provider", profile.name),
                        qualityTier = QualityTier.classify(rawTitle),
                        resolutionLabel = parsed.qualityLabel,
                        editionLabel = parsed.sourceRip,
                        audioFormat = parsed.audioBadges.firstOrNull() ?: "AAC",
                        fileSizeLabel = ReleaseMetadataParser.formatBytes(parsed.sizeBytes),
                        providerCategory = "Direct HTTP",
                        sourceType = "Direct HTTP",
                        seeders = parsed.seeders,
                        isCached = true,
                        sizeBytes = parsed.sizeBytes,
                        parsed = parsed,
                        latencyMs = latencyMs
                    )
                )
            }
        }
    }
}

/**
 * Queries local Room IPTV channels / VOD entries as a ProviderEngine
 * so IPTV VOD results participate in Sources and Play Best.
 */
class IptvVodProviderEngine(
    private val context: Context,
    private val activeProfileId: String
) : ProviderEngine {
    override val id: String = "iptv-vod-$activeProfileId"
    override val name: String = "IPTV VOD"
    override val kind: ProviderKind = ProviderKind.BUILT_IN_SERVER
    override val isEnabled: Boolean = true

    override suspend fun searchStreams(query: MediaQuery): List<StreamCandidate> = withContext(Dispatchers.IO) {
        val db = FluxHubDatabase.getInstance(context)
        val matches = db.liveChannelDao().searchChannels(activeProfileId, query.title, limit = 10)
        matches.filter { !it.isDemo && it.streamUrl.isNotBlank() }.map { ch ->
            val parsed = ReleaseMetadataParser.parse("${ch.channelName} ${ch.qualityLabel}")
            StreamCandidate(
                id = "iptv-${ch.id}",
                title = ch.channelName,
                url = ch.streamUrl,
                sourceName = "IPTV · ${ch.category}",
                qualityTier = QualityTier.HD_1080P,
                resolutionLabel = parsed.qualityLabel,
                editionLabel = "IPTV",
                audioFormat = "Live",
                fileSizeLabel = "Stream",
                providerCategory = "IPTV VOD",
                sourceType = "IPTV VOD",
                isCached = true,
                parsed = parsed
            )
        }
    }
}
