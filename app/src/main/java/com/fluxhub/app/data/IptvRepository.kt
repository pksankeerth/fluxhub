package com.fluxhub.app.data

import com.fluxhub.app.data.db.FluxHubDatabase
import com.fluxhub.app.data.db.LiveChannelEntity
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URLEncoder
import java.net.URL

/**
 * Streaming M3U / Xtream Codes IPTV repository that parses playlists
 * line-by-line into indexed Room SQLite storage without holding large
 * playlists in memory (safe for 1.5GB-2GB Fire TV sticks).
 */
class IptvRepository(private val db: FluxHubDatabase? = null) {

    suspend fun syncM3uUrl(m3uUrl: String, profileId: String): Result<Int> = withContext(Dispatchers.IO) {
        val trimmed = m3uUrl.trim()
        if (!trimmed.startsWith("http://", ignoreCase = true) && !trimmed.startsWith("https://", ignoreCase = true)) {
            return@withContext Result.failure(IllegalArgumentException("Enter a valid http:// or https:// M3U URL."))
        }

        runCatching {
            val conn = (URL(trimmed).openConnection() as HttpURLConnection).apply {
                connectTimeout = 10_000
                readTimeout = 15_000
                instanceFollowRedirects = true
                requestMethod = "GET"
                setRequestProperty("User-Agent", "FluxHub-IPTV/1.0")
            }
            try {
                if (conn.responseCode !in 200..299) {
                    throw IllegalStateException("Playlist server returned HTTP ${conn.responseCode}")
                }
                val dao = db?.liveChannelDao()
                var totalImported = 0
                val pendingBatches = mutableListOf<List<LiveChannelEntity>>()

                BufferedReader(InputStreamReader(conn.inputStream, Charsets.UTF_8)).useLines { lines ->
                    totalImported = parseM3uLines(lines, profileId) { batch ->
                        pendingBatches.add(batch)
                    }
                }

                if (dao != null && totalImported > 0) {
                    dao.deleteDemoChannels(profileId)
                    pendingBatches.forEach { batch -> dao.upsertAll(batch) }
                }
                totalImported
            } finally {
                conn.disconnect()
            }
        }
    }

    suspend fun syncXtreamCodes(
        serverUrl: String,
        username: String,
        password: String,
        profileId: String
    ): Result<Int> = withContext(Dispatchers.IO) {
        val base = serverUrl.trim().trimEnd('/')
        if (!base.startsWith("http://", ignoreCase = true) && !base.startsWith("https://", ignoreCase = true)) {
            return@withContext Result.failure(IllegalArgumentException("Enter a valid http:// or https:// Xtream server URL."))
        }
        val encUser = URLEncoder.encode(username.trim(), "UTF-8")
        val encPass = URLEncoder.encode(password.trim(), "UTF-8")

        runCatching {
            val categoryMap = fetchXtreamCategories("$base/player_api.php?username=$encUser&password=$encPass&action=get_live_categories")
            val streamsBody = fetchHttpText("$base/player_api.php?username=$encUser&password=$encPass&action=get_live_streams")
                ?: throw IllegalStateException("Unable to fetch Xtream live streams.")

            val arr = JSONArray(streamsBody)
            val dao = db?.liveChannelDao()
            val batch = mutableListOf<LiveChannelEntity>()
            var total = 0

            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val streamId = obj.optInt("stream_id", 0)
                val name = obj.optString("name").trim()
                if (streamId == 0 || name.isBlank()) continue
                val catId = obj.optString("category_id")
                val category = categoryMap[catId] ?: "Live TV"
                val epgId = obj.optString("epg_channel_id").ifBlank { "$streamId.xtream" }
                val logo = obj.optString("stream_icon").takeIf { it.startsWith("http", ignoreCase = true) }
                val streamUrl = "$base/live/$encUser/$encPass/$streamId.m3u8"

                batch.add(
                    LiveChannelEntity(
                        id = "${profileId}_xtream_$streamId",
                        profileId = profileId,
                        channelName = name,
                        category = category,
                        epgId = epgId,
                        streamUrl = streamUrl,
                        logoUrl = logo,
                        qualityLabel = "Live",
                        isConnected = true,
                        isDemo = false
                    )
                )
                total++
                if (batch.size >= 250 && dao != null) {
                    dao.upsertAll(batch.toList())
                    batch.clear()
                }
            }

            if (dao != null && total > 0) {
                dao.deleteDemoChannels(profileId)
                if (batch.isNotEmpty()) dao.upsertAll(batch.toList())
            }
            total
        }
    }

    fun parseM3uLines(
        lines: Sequence<String>,
        profileId: String,
        batchSize: Int = 250,
        onBatch: (List<LiveChannelEntity>) -> Unit
    ): Int {
        var pendingName = "Live Channel"
        var pendingCategory = "IPTV"
        var pendingEpgId = ""
        var pendingLogo: String? = null
        val batch = mutableListOf<LiveChannelEntity>()
        var count = 0

        lines.forEach { rawLine ->
            val line = rawLine.trim()
            if (line.isEmpty()) return@forEach

            if (line.startsWith("#EXTINF:", ignoreCase = true)) {
                pendingName = line.substringAfterLast(",").trim().ifBlank { "Live Channel" }
                pendingCategory = Regex("""group-title="([^"]+)"""").find(line)?.groupValues?.getOrNull(1)
                    ?.ifBlank { "IPTV" } ?: "IPTV"
                pendingEpgId = Regex("""tvg-id="([^"]+)"""").find(line)?.groupValues?.getOrNull(1)
                    ?.ifBlank { pendingName.lowercase().replace(" ", ".") }
                    ?: pendingName.lowercase().replace(" ", ".")
                pendingLogo = Regex("""tvg-logo="([^"]+)"""").find(line)?.groupValues?.getOrNull(1)
                    ?.takeIf { it.startsWith("http", ignoreCase = true) }
            } else if (!line.startsWith("#") &&
                (line.startsWith("http://", ignoreCase = true) || line.startsWith("https://", ignoreCase = true))
            ) {
                batch.add(
                    LiveChannelEntity(
                        id = "${profileId}_m3u_${line.hashCode()}_$count",
                        profileId = profileId,
                        channelName = pendingName,
                        category = pendingCategory,
                        epgId = pendingEpgId,
                        streamUrl = line,
                        logoUrl = pendingLogo,
                        qualityLabel = "Live",
                        isConnected = true,
                        isDemo = false
                    )
                )
                count++
                if (batch.size >= batchSize) {
                    onBatch(batch.toList())
                    batch.clear()
                }
                pendingName = "Live Channel"
                pendingCategory = "IPTV"
                pendingEpgId = ""
                pendingLogo = null
            }
        }

        if (batch.isNotEmpty()) {
            onBatch(batch.toList())
        }
        return count
    }

    private fun fetchXtreamCategories(url: String): Map<String, String> {
        val body = fetchHttpText(url) ?: return emptyMap()
        return runCatching {
            val arr = JSONArray(body)
            buildMap {
                for (i in 0 until arr.length()) {
                    val obj = arr.optJSONObject(i) ?: continue
                    val id = obj.optString("category_id")
                    val name = obj.optString("category_name")
                    if (id.isNotBlank() && name.isNotBlank()) put(id, name)
                }
            }
        }.getOrDefault(emptyMap())
    }

    private fun fetchHttpText(rawUrl: String): String? {
        return runCatching {
            val conn = (URL(rawUrl).openConnection() as HttpURLConnection).apply {
                connectTimeout = 10_000
                readTimeout = 15_000
                instanceFollowRedirects = true
                requestMethod = "GET"
                setRequestProperty("User-Agent", "FluxHub-IPTV/1.0")
            }
            try {
                if (conn.responseCode in 200..299) {
                    conn.inputStream.bufferedReader().use { it.readText() }
                } else {
                    null
                }
            } finally {
                conn.disconnect()
            }
        }.getOrNull()
    }
}
