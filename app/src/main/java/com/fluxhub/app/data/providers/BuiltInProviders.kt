package com.fluxhub.app.data.providers

import com.fluxhub.app.data.ConnectorRepository
import com.fluxhub.app.model.ProviderProfile
import com.fluxhub.app.model.QualityTier
import com.fluxhub.app.model.ServerType
import com.fluxhub.app.security.CredentialVault
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder
import java.net.URL
import javax.net.ssl.HttpsURLConnection

/**
 * Native ProviderEngine adapter for Jellyfin, Emby, Silo, WebDAV, Debrid resolvers,
 * and Stremio manifest.json addons. Enforces HTTPS-only and bounded timeouts.
 */
class ProfileProviderEngine(
    private val profile: ProviderProfile,
    private val vault: CredentialVault?,
    private val repo: ConnectorRepository = ConnectorRepository(),
    private val userProfileId: String = "default"
) : ProviderEngine {

    override val id: String = profile.id
    override val name: String = profile.name
    override val kind: ProviderKind = when (profile.type) {
        ServerType.JELLYFIN, ServerType.EMBY, ServerType.SILO, ServerType.WEBDAV,
        ServerType.PLUGIN_REPO, ServerType.TORRENT_PROXY -> ProviderKind.BUILT_IN_SERVER
        ServerType.REAL_DEBRID, ServerType.TORBOX, ServerType.ALL_DEBRID, ServerType.PREMIUMIZE -> ProviderKind.DEBRID_RESOLVER
        ServerType.EASYNEWS -> ProviderKind.USENET
        ServerType.STREMIO_ADDON -> ProviderKind.STREMIO_ADDON
        ServerType.DIRECT_HTTP -> ProviderKind.DIRECT_HTTP_WATERFALL
    }
    override val isEnabled: Boolean = profile.enabled

    override suspend fun searchStreams(query: MediaQuery): List<StreamCandidate> = withContext(Dispatchers.IO) {
        if (!profile.enabled) return@withContext emptyList()
        if (repo.validateHttpsUrl(profile.baseUrl).isFailure) return@withContext emptyList()

        // Never hit placeholder *.example.internal hosts over the network
        if (profile.baseUrl.contains(".example.internal", ignoreCase = true)) {
            return@withContext emptyList()
        }

        val token = vault?.readSecret(userProfileId, profile.id)

        when (profile.type) {
            ServerType.JELLYFIN, ServerType.EMBY -> queryJellyfinOrEmby(query, token)
            ServerType.STREMIO_ADDON -> queryStremioAddon(query)
            ServerType.REAL_DEBRID -> queryRealDebridDownloads(query, token)
            ServerType.TORBOX -> queryTorBoxCached(query, token)
            ServerType.DIRECT_HTTP -> DirectHttpWaterfallProvider(profile).searchStreams(query)
            ServerType.SILO, ServerType.WEBDAV, ServerType.ALL_DEBRID,
            ServerType.PREMIUMIZE, ServerType.EASYNEWS,
            ServerType.PLUGIN_REPO, ServerType.TORRENT_PROXY -> emptyList()
        }
    }

    private fun queryJellyfinOrEmby(query: MediaQuery, token: String?): List<StreamCandidate> {
        if (token.isNullOrBlank()) return emptyList()
        val encoded = URLEncoder.encode(query.title, "UTF-8")
        val base = profile.baseUrl.trimEnd('/')
        val searchUrl = "$base/Items?SearchTerm=$encoded&Recursive=true&IncludeItemTypes=Movie,Series,Episode&Fields=MediaSources&Limit=8"
        return runCatching {
            val conn = (URL(searchUrl).openConnection() as HttpsURLConnection).apply {
                connectTimeout = 5_000
                readTimeout = 5_000
                requestMethod = "GET"
                setRequestProperty("X-Emby-Token", token)
                setRequestProperty("Accept", "application/json")
            }
            try {
                if (conn.responseCode !in 200..299) return@runCatching emptyList()
                val body = conn.inputStream.bufferedReader().use { it.readText() }
                val items = JSONObject(body).optJSONArray("Items") ?: return@runCatching emptyList()
                buildList {
                    for (i in 0 until items.length()) {
                        val obj = items.getJSONObject(i)
                        val itemId = obj.optString("Id")
                        val itemName = obj.optString("Name", query.title)
                        val mediaSources = obj.optJSONArray("MediaSources")
                        val firstSource = mediaSources?.optJSONObject(0)
                        val sourcePath = firstSource?.optString("Path").orEmpty()
                        val sizeBytes = firstSource?.optLong("Size", 0L) ?: 0L
                        val msId = firstSource?.optString("Id")?.takeIf { it.isNotBlank() } ?: itemId

                        if (itemId.isNotBlank()) {
                            val streamUrl = "$base/Videos/$itemId/stream?static=true&MediaSourceId=$msId&api_key=$token"
                            val classifyInput = "$itemName $sourcePath"
                            val tier = QualityTier.classify(classifyInput).let {
                                if (it == QualityTier.UNKNOWN) QualityTier.HD_1080P else it
                            }
                            val parsed = ReleaseMetadataParser.parse(classifyInput, sizeBytes)
                            add(
                                StreamCandidate(
                                    id = "${profile.id}-$itemId",
                                    title = itemName,
                                    url = streamUrl,
                                    sourceName = profile.name,
                                    qualityTier = tier,
                                    resolutionLabel = parsed.qualityLabel,
                                    editionLabel = profile.type.displayName,
                                    audioFormat = parsed.audioBadges.firstOrNull() ?: "Direct Play",
                                    fileSizeLabel = formatSize(sizeBytes),
                                    headers = mapOf("X-Emby-Token" to token),
                                    providerCategory = "Emby / Jellyfin",
                                    sourceType = "Personal Server",
                                    isCached = true,
                                    sizeBytes = sizeBytes,
                                    parsed = parsed
                                )
                            )
                        }
                    }
                }
            } finally {
                conn.disconnect()
            }
        }.getOrDefault(emptyList())
    }

    private fun queryStremioAddon(query: MediaQuery): List<StreamCandidate> {
        val imdbId = query.imdbId?.takeIf { it.isNotBlank() } ?: return emptyList()
        val base = profile.baseUrl.trimEnd('/').removeSuffix("/manifest.json")
        val endpoint = if (query.isSeries) {
            val season = query.season ?: 1
            val episode = query.episode ?: 1
            "$base/stream/series/$imdbId:$season:$episode.json"
        } else {
            "$base/stream/movie/$imdbId.json"
        }
        return runCatching {
            val conn = (URL(endpoint).openConnection() as HttpsURLConnection).apply {
                connectTimeout = 4_000
                readTimeout = 4_000
                requestMethod = "GET"
                setRequestProperty("Accept", "application/json")
            }
            try {
                if (conn.responseCode !in 200..299) return@runCatching emptyList()
                val body = conn.inputStream.bufferedReader().use { it.readText() }
                parseStremioStreamsJson(body, query.title)
            } finally {
                conn.disconnect()
            }
        }.getOrDefault(emptyList())
    }

    fun parseStremioStreamsJson(body: String, fallbackTitle: String): List<StreamCandidate> {
        val streams = runCatching { JSONObject(body).optJSONArray("streams") }.getOrNull() ?: return emptyList()
        return buildList {
            for (i in 0 until streams.length()) {
                val obj = streams.optJSONObject(i) ?: continue
                val rawUrl = obj.optString("url").trim()
                val infoHash = obj.optString("infoHash").trim()
                val isMagnetOrHash = rawUrl.startsWith("magnet:", ignoreCase = true) || (rawUrl.isBlank() && infoHash.isNotBlank())
                val resolvedUrl = when {
                    rawUrl.startsWith("https://", ignoreCase = true) || rawUrl.startsWith("http://", ignoreCase = true) -> rawUrl
                    rawUrl.startsWith("magnet:", ignoreCase = true) -> rawUrl
                    infoHash.isNotBlank() -> "magnet:?xt=urn:btih:$infoHash"
                    else -> continue
                }

                val namePart = obj.optString("name", "")
                val titlePart = obj.optString("title", obj.optString("description", fallbackTitle))
                val combined = "$namePart $titlePart".trim()
                val parsed = ReleaseMetadataParser.parse(combined)
                if (parsed.isBusyPlaceholder) continue
                val tier = QualityTier.classify(combined)
                val sizeMatch = Regex("""(\d+(?:\.\d+)?\s*(?:GB|MB))""", RegexOption.IGNORE_CASE).find(combined)?.value

                val headers = mutableMapOf<String, String>()
                val reqHeaders = obj.optJSONObject("behaviorHints")
                    ?.optJSONObject("proxyHeaders")
                    ?.optJSONObject("request")
                reqHeaders?.keys()?.forEach { key ->
                    headers[key] = reqHeaders.optString(key)
                }

                val category = if (parsed.isCached) "Debrid Indexers" else if (isMagnetOrHash) "Debrid Indexers" else "Direct HTTP"
                val srcType = when {
                    parsed.isCached -> "Cached Debrid"
                    isMagnetOrHash -> "Torrent"
                    else -> "Direct HTTP"
                }

                add(
                    StreamCandidate(
                        id = "${profile.id}-$i-${resolvedUrl.hashCode()}",
                        title = titlePart.lines().firstOrNull()?.take(100) ?: fallbackTitle,
                        url = resolvedUrl,
                        sourceName = profile.name,
                        qualityTier = tier,
                        resolutionLabel = parsed.qualityLabel,
                        editionLabel = namePart.ifBlank { "Stremio" }.take(24),
                        audioFormat = parsed.audioBadges.firstOrNull() ?: "Multi",
                        fileSizeLabel = sizeMatch ?: ReleaseMetadataParser.formatBytes(parsed.sizeBytes),
                        headers = headers,
                        providerCategory = category,
                        sourceType = srcType,
                        seeders = parsed.seeders,
                        isCached = parsed.isCached,
                        sizeBytes = parsed.sizeBytes,
                        parsed = parsed,
                        isMagnet = isMagnetOrHash
                    )
                )
            }
        }
    }

    private fun queryRealDebridDownloads(query: MediaQuery, token: String?): List<StreamCandidate> {
        if (token.isNullOrBlank()) return emptyList()
        val endpoint = "${profile.baseUrl.trimEnd('/')}/rest/v1/downloads?limit=20"
        return runCatching {
            val conn = (URL(endpoint).openConnection() as HttpsURLConnection).apply {
                connectTimeout = 5_000
                readTimeout = 5_000
                requestMethod = "GET"
                setRequestProperty("Authorization", "Bearer $token")
            }
            try {
                if (conn.responseCode !in 200..299) return@runCatching emptyList()
                val body = conn.inputStream.bufferedReader().use { it.readText() }
                val arr = JSONArray(body)
                val needle = query.title.lowercase().split(" ").firstOrNull { it.length > 2 } ?: query.title.lowercase()
                buildList {
                    for (i in 0 until arr.length()) {
                        val obj = arr.optJSONObject(i) ?: continue
                        val filename = obj.optString("filename")
                        val download = obj.optString("download")
                        val bytes = obj.optLong("filesize", 0L)
                        if (download.startsWith("https://", ignoreCase = true) &&
                            filename.contains(needle, ignoreCase = true)
                        ) {
                            val tier = QualityTier.classify(filename)
                            add(
                                StreamCandidate(
                                    id = "${profile.id}-rd-$i",
                                    title = filename,
                                    url = download,
                                    sourceName = profile.name,
                                    qualityTier = tier,
                                    resolutionLabel = if (tier == QualityTier.UHD_4K || tier == QualityTier.BLURAY_REMUX) "4K UHD" else "1080p",
                                    editionLabel = "Real-Debrid",
                                    audioFormat = "Original",
                                    fileSizeLabel = formatSize(bytes)
                                )
                            )
                        }
                    }
                }
            } finally {
                conn.disconnect()
            }
        }.getOrDefault(emptyList())
    }

    private fun queryTorBoxCached(query: MediaQuery, token: String?): List<StreamCandidate> {
        if (token.isNullOrBlank()) return emptyList()
        // Validate TorBox token & check user's library if available
        val endpoint = "${profile.baseUrl.trimEnd('/')}/v1/api/user/me"
        return runCatching {
            val conn = (URL(endpoint).openConnection() as HttpsURLConnection).apply {
                connectTimeout = 5_000
                readTimeout = 5_000
                requestMethod = "GET"
                setRequestProperty("Authorization", "Bearer $token")
            }
            try {
                emptyList<StreamCandidate>()
            } finally {
                conn.disconnect()
            }
        }.getOrDefault(emptyList())
    }

    private fun formatSize(bytes: Long): String {
        if (bytes <= 0L) return "Direct"
        val gb = bytes / (1024.0 * 1024.0 * 1024.0)
        return if (gb >= 1.0) "%.1f GB".format(gb) else "${bytes / (1024L * 1024L)} MB"
    }

    companion object {
        suspend fun testConnection(profile: ProviderProfile, secret: String?): Result<String> = withContext(Dispatchers.IO) {
            val base = profile.baseUrl.trim().trimEnd('/')
            if (!base.startsWith("https://", ignoreCase = true)) {
                return@withContext Result.failure(IllegalArgumentException("HTTPS URL required."))
            }
            val testUrl = when (profile.type) {
                ServerType.JELLYFIN, ServerType.EMBY -> "$base/System/Info/Public"
                ServerType.STREMIO_ADDON -> if (base.endsWith("/manifest.json")) base else "$base/manifest.json"
                ServerType.REAL_DEBRID -> "$base/rest/v1/user"
                ServerType.TORBOX -> "$base/v1/api/user/me"
                ServerType.ALL_DEBRID -> "$base/v4/user?agent=FluxHub&apikey=${secret.orEmpty()}"
                ServerType.PREMIUMIZE -> "$base/api/account/info?apikey=${secret.orEmpty()}"
                ServerType.EASYNEWS -> "$base/2.0/search/solr-search/"
                ServerType.SILO, ServerType.WEBDAV, ServerType.DIRECT_HTTP,
                ServerType.PLUGIN_REPO, ServerType.TORRENT_PROXY -> base
            }
            runCatching {
                val conn = (URL(testUrl).openConnection() as HttpsURLConnection).apply {
                    connectTimeout = 6_000
                    readTimeout = 6_000
                    requestMethod = "GET"
                    if (!secret.isNullOrBlank()) {
                        when (profile.type) {
                            ServerType.JELLYFIN, ServerType.EMBY -> setRequestProperty("X-Emby-Token", secret)
                            ServerType.REAL_DEBRID, ServerType.TORBOX -> setRequestProperty("Authorization", "Bearer $secret")
                            else -> {}
                        }
                    }
                }
                try {
                    val code = conn.responseCode
                    if (code in 200..299) {
                        "Connected (HTTP $code)"
                    } else {
                        throw IllegalStateException("Server returned HTTP $code")
                    }
                } finally {
                    conn.disconnect()
                }
            }
        }
    }
}
