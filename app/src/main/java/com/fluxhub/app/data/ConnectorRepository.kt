package com.fluxhub.app.data

import com.fluxhub.app.model.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.net.URL
import javax.net.ssl.HttpsURLConnection

class ConnectorRepository {

    fun validateHttpsUrl(rawUrl: String): Result<URL> {
        val trimmed = rawUrl.trim()
        if (!trimmed.startsWith("https://", ignoreCase = true)) {
            return Result.failure(IllegalArgumentException("HTTPS is required for all server and manifest URLs."))
        }
        return runCatching { URL(trimmed) }
    }

    suspend fun verifyServerReachability(baseUrl: String): Result<Int> = withContext(Dispatchers.IO) {
        val urlResult = validateHttpsUrl(baseUrl)
        if (urlResult.isFailure) return@withContext Result.failure(urlResult.exceptionOrNull()!!)

        runCatching {
            val conn = (urlResult.getOrThrow().openConnection() as HttpsURLConnection).apply {
                connectTimeout = 8_000
                readTimeout = 8_000
                requestMethod = "GET"
            }
            try {
                conn.responseCode
            } finally {
                conn.disconnect()
            }
        }
    }

    fun defaultProviderProfiles(): List<ProviderProfile> = listOf(
        ProviderProfile("jellyfin-1", "Home Jellyfin", ServerType.JELLYFIN, "https://jellyfin.example.internal", true, "Ready"),
        ProviderProfile("emby-1", "Emby Theater", ServerType.EMBY, "https://emby.example.internal", true, "Ready"),
        ProviderProfile("silo-1", "Silo Media Node", ServerType.SILO, "https://silo.example.internal", true, "Adapter Ready"),
        ProviderProfile("webdav-1", "Personal WebDAV", ServerType.WEBDAV, "https://dav.example.internal", true, "PROPFIND Ready"),
        ProviderProfile("rd-1", "Real-Debrid API", ServerType.REAL_DEBRID, "https://api.real-debrid.com", true, "Source Engine"),
        ProviderProfile("tb-1", "TorBox API", ServerType.TORBOX, "https://api.torbox.app", true, "Source Engine"),
        ProviderProfile("ad-1", "AllDebrid API", ServerType.ALL_DEBRID, "https://api.alldebrid.com", false, "Source Engine"),
        ProviderProfile("pm-1", "Premiumize API", ServerType.PREMIUMIZE, "https://www.premiumize.me", false, "Source Engine"),
        ProviderProfile("en-1", "Easynews / Usenet", ServerType.EASYNEWS, "https://members.easynews.com", false, "Usenet"),
        ProviderProfile("http-waterfall-1", "55-Source Direct HTTP", ServerType.DIRECT_HTTP, "https://waterfall.example.internal", true, "HTTP Waterfall")
    )

    fun getDiscoveryCatalog(): List<MediaItem> = listOf(
        MediaItem(
            id = "sample-dune-part-two",
            title = "Dune: Part Two (Sample)",
            year = 2024,
            genre = "Science Fiction",
            runtimeMinutes = 166,
            synopsis = "Paul Atreides unites with Chani and the Fremen while seeking revenge against the conspirators who destroyed his family.",
            qualityTier = QualityTier.BLURAY_REMUX,
            resolutionLabel = "4K UHD",
            editionLabel = "Blu-ray Remux",
            audioFormat = "Dolby TrueHD Atmos 7.1",
            fileSizeLabel = "38.4 GB",
            sourceName = "Connected Authorized Library",
            streamUrl = null,
            isSeries = false
        ),
        MediaItem(
            id = "sample-blade-runner-2049",
            title = "Blade Runner 2049 (Sample)",
            year = 2017,
            genre = "Sci-Fi · Noir",
            runtimeMinutes = 164,
            synopsis = "Young Blade Runner K's discovery of a long-buried secret leads him to track down former Blade Runner Rick Deckard.",
            qualityTier = QualityTier.UHD_4K,
            resolutionLabel = "4K UHD",
            editionLabel = "HDR10 WEB-DL",
            audioFormat = "EAC3 5.1 Atmos",
            fileSizeLabel = "21.8 GB",
            sourceName = "MediaHub · Jellyfin",
            streamUrl = null,
            isSeries = false
        ),
        MediaItem(
            id = "sample-cam-release",
            title = "Unreleased Theater Title (Sample)",
            year = 2026,
            genre = "Action",
            runtimeMinutes = 128,
            synopsis = "Low-quality CAM / TeleSync capture detected. Dimmed automatically by FluxHub Watchability Engine.",
            qualityTier = QualityTier.LOW_QUALITY_CAM,
            resolutionLabel = "CAM / TS",
            editionLabel = "Screener",
            audioFormat = "AAC 2.0",
            fileSizeLabel = "1.4 GB",
            sourceName = "Not Recommended",
            streamUrl = null,
            isSeries = false
        ),
        MediaItem(
            id = "sample-series-1",
            title = "Severance (Sample Series)",
            year = 2025,
            genre = "Sci-Fi Thriller",
            runtimeMinutes = 55,
            synopsis = "Mark leads a team of office workers whose memories have been surgically divided between their work and personal lives.",
            qualityTier = QualityTier.HD_1080P,
            resolutionLabel = "1080p",
            editionLabel = "WEB-DL",
            audioFormat = "EAC3 5.1",
            fileSizeLabel = "3.2 GB / ep",
            sourceName = "MediaHub · Emby",
            streamUrl = null,
            isSeries = true
        )
    )

    fun getSportsFixtures(): List<SportFixture> = listOf(
        SportFixture(
            id = "cricket-ind-aus",
            sport = "Cricket",
            competition = "International Test Series",
            homeTeam = "India",
            awayTeam = "Australia",
            scoreSummary = "IND 312/4 (84.2 ov)",
            status = "LIVE · Day 1",
            channels = listOf(
                SportChannelSource(
                    channelName = "Star Sports 1 HD",
                    language = "English",
                    quality = "1080p 50fps",
                    isConnected = true,
                    streamUrl = "https://example.invalid/live/starsports1.m3u8"
                ),
                SportChannelSource("Fox Cricket 4K", "English", "4K UHD", isConnected = false)
            )
        ),
        SportFixture(
            id = "cricket-ipl-mi-csk",
            sport = "Cricket",
            competition = "T20 Premier League",
            homeTeam = "Mumbai Indians",
            awayTeam = "Chennai Super Kings",
            scoreSummary = "Starts 19:30 IST",
            status = "UPCOMING · Today",
            channels = listOf(
                SportChannelSource(
                    channelName = "Star Sports 1 HD",
                    language = "English",
                    quality = "1080p 50fps",
                    isConnected = true,
                    streamUrl = "https://example.invalid/live/starsports1.m3u8"
                )
            )
        ),
        SportFixture(
            id = "football-ucl",
            sport = "Football",
            competition = "UEFA Champions League",
            homeTeam = "Real Madrid",
            awayTeam = "Arsenal",
            scoreSummary = "2 - 1 (74')",
            status = "LIVE · 2nd Half",
            channels = listOf(
                SportChannelSource(
                    channelName = "TNT Sports 1",
                    language = "English",
                    quality = "1080p",
                    isConnected = true,
                    streamUrl = "https://example.invalid/live/tntsports1.m3u8"
                ),
                SportChannelSource("Sony Sports Ten 2", "English", "1080p", isConnected = false)
            )
        ),
        SportFixture(
            id = "tennis-atp-finals",
            sport = "Tennis",
            competition = "ATP Masters 1000",
            homeTeam = "Alcaraz",
            awayTeam = "Sinner",
            scoreSummary = "6-4, 4-6, 3-2",
            status = "LIVE · Set 3",
            channels = listOf(
                SportChannelSource(
                    channelName = "Sky Sports Tennis",
                    language = "English",
                    quality = "1080p",
                    isConnected = true,
                    streamUrl = "https://example.invalid/live/skysportstennis.m3u8"
                )
            )
        ),
        SportFixture(
            id = "basketball-nba",
            sport = "Basketball",
            competition = "NBA Regular Season",
            homeTeam = "Celtics",
            awayTeam = "Lakers",
            scoreSummary = "Tip-off 22:00 EST",
            status = "UPCOMING · Tonight",
            channels = listOf(
                SportChannelSource("ESPN HD", "English", "1080p", isConnected = false)
            )
        ),
        SportFixture(
            id = "motorsports-f1",
            sport = "Motorsports",
            competition = "Formula 1 Grand Prix",
            homeTeam = "Qualifying",
            awayTeam = "Q3 Session",
            scoreSummary = "04:12 remaining",
            status = "LIVE · Qualifying",
            channels = listOf(
                SportChannelSource(
                    channelName = "Sky Sports F1 UHD",
                    language = "English",
                    quality = "4K UHD",
                    isConnected = true,
                    streamUrl = "https://example.invalid/live/skyf1.m3u8"
                )
            )
        )
    )
}
