package com.fluxhub.app.data

import android.content.Context
import com.fluxhub.app.data.db.FluxHubDatabase
import com.fluxhub.app.data.db.VodCatalogEntity
import com.fluxhub.app.model.QualityTier
import com.fluxhub.app.security.CredentialVault
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.URL
import javax.net.ssl.HttpsURLConnection

/**
 * Fetches live movie and series catalogs (with 2:3 posterUrl, 16:9 backdropUrl,
 * synopsis, year, and IMDb IDs) over HTTPS from Stremio Cinemeta and optional TMDB,
 * then caches them into the indexed Room VodCatalogEntity table.
 */
class CatalogMetadataClient(
    private val context: Context,
    private val vault: CredentialVault = CredentialVault(context)
) {

    companion object {
        private val CINEMETA_FEEDS = listOf(
            "https://v3-cinemeta.strem.io/catalog/movie/top.json" to false,
            "https://v3-cinemeta.strem.io/catalog/movie/imdbRating.json" to false,
            "https://v3-cinemeta.strem.io/catalog/movie/year.json" to false,
            "https://v3-cinemeta.strem.io/catalog/series/top.json" to true,
            "https://v3-cinemeta.strem.io/catalog/series/imdbRating.json" to true,
            "https://v3-cinemeta.strem.io/catalog/series/year.json" to true
        )
        private const val TMDB_TRENDING_URL = "https://api.themoviedb.org/3/trending/all/week"
        private const val PREFS_NAME = "fluxhub_settings"
        private const val LAST_SYNC_KEY = "catalog_last_sync_ms"
        private const val SYNC_TTL_MS = 6 * 60 * 60 * 1000L // 6 hours
        const val TMDB_VAULT_KEY = "tmdb_api_key"

        fun normalizePosterUrl(
            rawUrl: String?,
            backdropUrl: String? = null,
            imdbId: String? = null
        ): String? {
            val normalizedPrimary = normalizeSingleUrl(rawUrl)
            if (!normalizedPrimary.isNullOrBlank()) return normalizedPrimary

            val normalizedBackdrop = normalizeSingleUrl(backdropUrl)
            if (!normalizedBackdrop.isNullOrBlank()) return normalizedBackdrop

            val cleanImdb = imdbId?.trim().orEmpty()
            if (cleanImdb.startsWith("tt", ignoreCase = true)) {
                return "https://images.metahub.space/poster/medium/$cleanImdb/img"
            }
            return null
        }

        private fun normalizeSingleUrl(raw: String?): String? {
            val trimmed = raw?.trim().orEmpty()
            if (trimmed.isBlank() || trimmed.equals("null", ignoreCase = true)) return null
            return when {
                trimmed.startsWith("/") -> "https://image.tmdb.org/t/p/w500$trimmed"
                trimmed.startsWith("https://", ignoreCase = true) -> trimmed
                trimmed.startsWith("http://", ignoreCase = true) -> "https://" + trimmed.removePrefix("http://")
                else -> null
            }
        }
    }

    suspend fun syncCatalog(db: FluxHubDatabase, force: Boolean = false): Result<Int> = withContext(Dispatchers.IO) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val now = System.currentTimeMillis()
        val lastSync = prefs.getLong(LAST_SYNC_KEY, 0L)
        val existingCount = db.vodCatalogDao().count()

        if (!force && existingCount > 10 && (now - lastSync) < SYNC_TTL_MS) {
            return@withContext Result.success(0)
        }

        val existingMyListIds = db.vodCatalogDao().searchByTitle("", limit = 500)
            .filter { it.inMyList }
            .map { it.id }
            .toSet()

        val fetched = mutableListOf<VodCatalogEntity>()

        // 1. Cinemeta public discovery feeds (top, imdbRating, year for movie & series)
        CINEMETA_FEEDS.forEach { (feedUrl, isSeries) ->
            fetchHttpsText(feedUrl)?.let { body ->
                fetched += parseCinemetaCatalogJson(body, isSeries = isSeries, limit = 30)
            }
        }

        // 2. Optional user-supplied TMDB API key from CredentialVault
        val tmdbKey = vault.readSecret(TMDB_VAULT_KEY)?.trim()
        if (!tmdbKey.isNullOrBlank()) {
            val tmdbUrl = "$TMDB_TRENDING_URL?api_key=$tmdbKey"
            fetchHttpsText(tmdbUrl)?.let { body ->
                fetched += parseTmdbTrendingJson(body, limit = 20)
            }
        }

        if (fetched.isEmpty()) {
            return@withContext Result.failure(IllegalStateException("Unable to fetch live catalog over HTTPS."))
        }

        val merged = fetched.distinctBy { it.id }.map { entity ->
            if (existingMyListIds.contains(entity.id)) entity.copy(inMyList = true) else entity
        }
        db.vodCatalogDao().upsertAll(merged)
        prefs.edit().putLong(LAST_SYNC_KEY, now).apply()
        Result.success(merged.size)
    }

    fun parseCinemetaCatalogJson(
        jsonBody: String,
        isSeries: Boolean,
        limit: Int = 25
    ): List<VodCatalogEntity> {
        val metas = runCatching { JSONObject(jsonBody).optJSONArray("metas") }.getOrNull()
            ?: return emptyList()

        val results = mutableListOf<VodCatalogEntity>()
        val count = minOf(metas.length(), limit)
        for (i in 0 until count) {
            val obj = metas.optJSONObject(i) ?: continue
            val imdbId = obj.optString("imdb_id").ifBlank { obj.optString("id") }
            val title = obj.optString("name").trim()
            if (imdbId.isBlank() || title.isBlank()) continue

            val releaseInfo = obj.optString("releaseInfo", obj.optString("year", "2024"))
            val year = Regex("""\d{4}""").find(releaseInfo)?.value?.toIntOrNull() ?: 2024

            val genresArr = obj.optJSONArray("genres")
            val genre = if (genresArr != null && genresArr.length() > 0) {
                (0 until minOf(2, genresArr.length())).joinToString(" · ") { genresArr.optString(it) }
            } else {
                if (isSeries) "Series" else "Feature Film"
            }

            val runtimeStr = obj.optString("runtime", "")
            val runtimeMinutes = Regex("""\d+""").find(runtimeStr)?.value?.toIntOrNull()
                ?: if (isSeries) 50 else 118

            val synopsis = obj.optString("description").ifBlank {
                "Synced from Cinemeta catalog. Select Resolve Sources to find playable streams."
            }

            val rawPoster = ensureHttps(obj.optString("poster"))
            val poster = when {
                imdbId.startsWith("tt") && (rawPoster.isNullOrBlank() || (rawPoster.contains("metahub.space") && !rawPoster.contains(imdbId))) ->
                    "https://images.metahub.space/poster/medium/$imdbId/img"
                else -> rawPoster
            }
            val rawBackdrop = ensureHttps(obj.optString("background"))
            val backdrop = when {
                imdbId.startsWith("tt") && (rawBackdrop.isNullOrBlank() || (rawBackdrop.contains("metahub.space") && !rawBackdrop.contains(imdbId))) ->
                    "https://images.metahub.space/background/medium/$imdbId/img"
                else -> rawBackdrop ?: poster
            }

            val tier = if (i < 6) QualityTier.UHD_4K else QualityTier.HD_1080P
            results.add(
                VodCatalogEntity(
                    id = "cinemeta-$imdbId",
                    title = title,
                    mediaType = if (isSeries) "series" else "movie",
                    year = year,
                    genre = genre,
                    runtimeMinutes = runtimeMinutes,
                    synopsis = synopsis,
                    qualityTier = tier.name,
                    resolutionLabel = if (tier == QualityTier.UHD_4K) "4K UHD" else "1080p",
                    editionLabel = "Cinemeta",
                    audioFormat = "Dolby Digital+",
                    fileSizeLabel = "Source Pending",
                    sourceName = "Cinemeta Catalog",
                    streamUrl = null,
                    inMyList = false,
                    posterUrl = poster,
                    backdropUrl = backdrop,
                    imdbId = imdbId
                )
            )
        }
        return results
    }

    fun parseTmdbTrendingJson(jsonBody: String, limit: Int = 20): List<VodCatalogEntity> {
        val items = runCatching { JSONObject(jsonBody).optJSONArray("results") }.getOrNull()
            ?: return emptyList()
        val results = mutableListOf<VodCatalogEntity>()
        val count = minOf(items.length(), limit)
        for (i in 0 until count) {
            val obj = items.optJSONObject(i) ?: continue
            val tmdbId = obj.optInt("id", 0)
            val mediaType = obj.optString("media_type", "movie")
            val isSeries = mediaType.equals("tv", ignoreCase = true)
            val title = obj.optString("title").ifBlank { obj.optString("name") }.trim()
            if (tmdbId == 0 || title.isBlank()) continue

            val dateStr = obj.optString("release_date").ifBlank { obj.optString("first_air_date") }
            val year = dateStr.take(4).toIntOrNull() ?: 2025
            val posterPath = obj.optString("poster_path")
            val backdropPath = obj.optString("backdrop_path")
            val posterUrl = if (posterPath.startsWith("/")) "https://image.tmdb.org/t/p/w500$posterPath" else null
            val backdropUrl = if (backdropPath.startsWith("/")) "https://image.tmdb.org/t/p/w1280$backdropPath" else posterUrl

            results.add(
                VodCatalogEntity(
                    id = "tmdb-$mediaType-$tmdbId",
                    title = title,
                    mediaType = if (isSeries) "series" else "movie",
                    year = year,
                    genre = if (isSeries) "TV Series" else "Movie",
                    runtimeMinutes = if (isSeries) 48 else 120,
                    synopsis = obj.optString("overview").ifBlank { "Trending on TMDB." },
                    qualityTier = QualityTier.UHD_4K.name,
                    resolutionLabel = "4K UHD",
                    editionLabel = "TMDB",
                    audioFormat = "Dolby Atmos",
                    fileSizeLabel = "Source Pending",
                    sourceName = "TMDB Trending",
                    streamUrl = null,
                    inMyList = false,
                    posterUrl = posterUrl,
                    backdropUrl = backdropUrl,
                    imdbId = null
                )
            )
        }
        return results
    }

    private fun ensureHttps(raw: String?): String? {
        return normalizePosterUrl(raw)
    }

    private fun fetchHttpsText(rawUrl: String): String? {
        return runCatching {
            val conn = (URL(rawUrl).openConnection() as HttpsURLConnection).apply {
                connectTimeout = 6_000
                readTimeout = 6_000
                requestMethod = "GET"
                setRequestProperty("Accept", "application/json")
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
