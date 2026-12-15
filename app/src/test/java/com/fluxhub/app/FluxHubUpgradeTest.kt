package com.fluxhub.app

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.fluxhub.app.data.CatalogMetadataClient
import com.fluxhub.app.data.ConfigStorage
import com.fluxhub.app.data.DiscoverFilterEngine
import com.fluxhub.app.data.DiscoverFilterState
import com.fluxhub.app.data.FirebaseCloudSyncService
import com.fluxhub.app.data.GenreFilterMode
import com.fluxhub.app.data.IptvRepository
import com.fluxhub.app.data.ProfileManager
import com.fluxhub.app.data.db.FluxHubDatabase
import com.fluxhub.app.data.db.LiveChannelEntity
import com.fluxhub.app.data.db.VodCatalogEntity
import com.fluxhub.app.data.migration.LegacyCloudStreamCleanupMigration
import com.fluxhub.app.data.providers.BestStreamSelector
import com.fluxhub.app.data.providers.BuiltInWaterfallCatalog
import com.fluxhub.app.data.providers.BuiltInWaterfallEngine
import com.fluxhub.app.data.providers.MediaQuery
import com.fluxhub.app.data.providers.PlaybackPreferences
import com.fluxhub.app.data.providers.ProfileProviderEngine
import com.fluxhub.app.data.providers.ProviderConfigStore
import com.fluxhub.app.data.providers.ProviderEngine
import com.fluxhub.app.data.providers.ProviderKind
import com.fluxhub.app.data.providers.ReleaseMetadataParser
import com.fluxhub.app.data.providers.SandboxedDexProviderRunner
import com.fluxhub.app.data.providers.SourcesFilterEngine
import com.fluxhub.app.data.providers.SourcesFilterState
import com.fluxhub.app.data.providers.StreamCandidate
import com.fluxhub.app.data.providers.UnifiedSourceAggregator
import com.fluxhub.app.model.MediaItem
import com.fluxhub.app.model.ProviderProfile
import com.fluxhub.app.model.QualityTier
import com.fluxhub.app.model.ServerType
import com.fluxhub.app.update.OtaUpdateManager
import kotlinx.coroutines.delay
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import java.io.File

@RunWith(RobolectricTestRunner::class)
class FluxHubUpgradeTest {

    @Test
    fun supervisorScopeIsolatesThrowingAndSlowProviders() = runTest {
        val healthyProvider = object : ProviderEngine {
            override val id = "healthy-1"
            override val name = "Healthy Jellyfin"
            override val kind = ProviderKind.BUILT_IN_SERVER
            override val isEnabled = true
            override suspend fun searchStreams(query: MediaQuery): List<StreamCandidate> = listOf(
                StreamCandidate(
                    id = "cand-1",
                    title = query.title,
                    url = "https://jellyfin.example.com/stream.mkv",
                    sourceName = name,
                    qualityTier = QualityTier.UHD_4K,
                    resolutionLabel = "4K UHD",
                    editionLabel = "Remux",
                    audioFormat = "Atmos",
                    fileSizeLabel = "30 GB"
                )
            )
        }

        val throwingProvider = object : ProviderEngine {
            override val id = "broken-1"
            override val name = "Broken Addon"
            override val kind = ProviderKind.STREMIO_ADDON
            override val isEnabled = true
            override suspend fun searchStreams(query: MediaQuery): List<StreamCandidate> {
                throw IllegalStateException("Simulated scraper crash")
            }
        }

        val slowProvider = object : ProviderEngine {
            override val id = "slow-1"
            override val name = "Slow CS3"
            override val kind = ProviderKind.SIDELOADED_CS3
            override val isEnabled = true
            override suspend fun searchStreams(query: MediaQuery): List<StreamCandidate> {
                delay(10_000L) // Exceeds 4.5s scraper timeout
                return emptyList()
            }
        }

        val aggregator = UnifiedSourceAggregator()
        val result = aggregator.aggregate(
            query = MediaQuery(title = "Dune: Part Two", year = 2024),
            providers = listOf(healthyProvider, throwingProvider, slowProvider)
        )

        assertEquals(1, result.candidates.size)
        assertEquals("cand-1", result.candidates.first().id)
        assertTrue(result.timedOutOrFailedProviders.contains("Broken Addon"))
        assertTrue(result.timedOutOrFailedProviders.contains("Slow CS3"))
    }

    @Test
    fun roomIndexedCatalogAndChannelsQueryCorrectly() = runTest {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val db = Room.inMemoryDatabaseBuilder(context, FluxHubDatabase::class.java)
            .allowMainThreadQueries()
            .build()

        try {
            db.vodCatalogDao().upsertAll(
                listOf(
                    VodCatalogEntity(
                        id = "m1",
                        title = "Dune: Part Two",
                        mediaType = "movie",
                        year = 2024,
                        genre = "Sci-Fi",
                        runtimeMinutes = 166,
                        synopsis = "Synopsis",
                        qualityTier = QualityTier.BLURAY_REMUX.name,
                        resolutionLabel = "4K UHD",
                        editionLabel = "Blu-ray Remux",
                        audioFormat = "Atmos",
                        fileSizeLabel = "38 GB",
                        sourceName = "Jellyfin",
                        streamUrl = null
                    ),
                    VodCatalogEntity(
                        id = "s1",
                        title = "Severance",
                        mediaType = "series",
                        year = 2025,
                        genre = "Thriller",
                        runtimeMinutes = 55,
                        synopsis = "Synopsis",
                        qualityTier = QualityTier.HD_1080P.name,
                        resolutionLabel = "1080p",
                        editionLabel = "WEB-DL",
                        audioFormat = "EAC3",
                        fileSizeLabel = "3 GB",
                        sourceName = "Emby",
                        streamUrl = null
                    )
                )
            )

            db.liveChannelDao().upsertAll(
                listOf(
                    LiveChannelEntity(
                        id = "ch1",
                        channelName = "Star Sports 1 HD",
                        category = "Sports",
                        epgId = "star.sports.1",
                        streamUrl = "https://example.invalid/live.m3u8"
                    )
                )
            )

            val vodMatches = db.vodCatalogDao().searchByTitle("Dune")
            assertEquals(1, vodMatches.size)
            assertEquals("m1", vodMatches.first().id)

            val remuxMatches = db.vodCatalogDao().findByQualityTier(QualityTier.BLURAY_REMUX.name)
            assertEquals(1, remuxMatches.size)

            val sportsChannels = db.liveChannelDao().findByCategory("Sports")
            assertEquals(1, sportsChannels.size)
            assertNotNull(db.liveChannelDao().findByEpgId("star.sports.1"))
        } finally {
            db.close()
        }
    }

    @Test
    fun legacyCleanupRemovesCloudStreamOnlyAndPreservesStremioDebridIptv() = runTest {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val settingsPrefs = context.getSharedPreferences("fluxhub_settings", Context.MODE_PRIVATE)
        settingsPrefs.edit()
            .clear()
            .putString("cloudstream_repo_url", "https://legacy.example.com")
            .putString("cs_repo_cache", "old")
            .putString("stremio_manifest_url", "https://stremio.example.com/manifest.json")
            .putString("iptv_m3u_url", "https://iptv.example.com/playlist.m3u")
            .apply()

        val vaultPrefs = context.getSharedPreferences("fluxhub_secure_vault", Context.MODE_PRIVATE)
        vaultPrefs.edit().putString("secret_rd-1", "encrypted-token").apply()

        val legacyDir = File(context.cacheDir, "cloudstream_repos").apply { mkdirs() }
        File(legacyDir, "repo.json").writeText("{}")

        val report = LegacyCloudStreamCleanupMigration.runIfNeeded(context, workManagerProvider = null)

        assertEquals(1, report.directoriesRemoved)
        assertEquals(2, report.legacyKeysRemoved)
        assertFalse(legacyDir.exists())
        assertFalse(settingsPrefs.contains("cloudstream_repo_url"))
        assertFalse(settingsPrefs.contains("cs_repo_cache"))
        assertEquals("https://stremio.example.com/manifest.json", settingsPrefs.getString("stremio_manifest_url", null))
        assertEquals("https://iptv.example.com/playlist.m3u", settingsPrefs.getString("iptv_m3u_url", null))
        assertEquals("encrypted-token", vaultPrefs.getString("secret_rd-1", null))
    }

    @Test
    fun sideloadedCs3IsStagedReadOnlyInCodeCacheDir() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val runner = SandboxedDexProviderRunner(context)

        val result = runner.stageModuleFromBytes("sample_provider.cs3", byteArrayOf(1, 2, 3, 4))
        assertTrue(result.isSuccess)

        val info = result.getOrThrow()
        val stagedFile = File(info.stagedPath)
        assertTrue(stagedFile.exists())
        assertTrue(stagedFile.absolutePath.contains("sideloaded_providers"))
        assertFalse("Staged .cs3 file must be read-only for API 34+ DEX security", stagedFile.canWrite())

        runner.removeModule(info)
    }

    @Test
    fun cinemetaAndStremioParsersExtractPostersAndQuality() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val client = CatalogMetadataClient(context)
        val cinemetaSample = """
            {
              "metas": [
                {
                  "id": "tt15239678",
                  "name": "Dune: Part Two",
                  "releaseInfo": "2024",
                  "genres": ["Sci-Fi", "Adventure"],
                  "runtime": "166 min",
                  "description": "Paul Atreides unites with Chani.",
                  "poster": "http://images.metahub.space/poster/small/tt15239678/img",
                  "background": "https://images.metahub.space/background/medium/tt15239678/img"
                }
              ]
            }
        """.trimIndent()

        val parsed = client.parseCinemetaCatalogJson(cinemetaSample, isSeries = false)
        assertEquals(1, parsed.size)
        assertEquals("tt15239678", parsed.first().imdbId)
        assertEquals("https://images.metahub.space/poster/small/tt15239678/img", parsed.first().posterUrl)
        assertEquals("https://images.metahub.space/background/medium/tt15239678/img", parsed.first().backdropUrl)

        val engine = ProfileProviderEngine(
            ProviderProfile("stremio-1", "Torrentio", ServerType.STREMIO_ADDON, "https://addon.example.com/manifest.json"),
            vault = null
        )
        val streamJson = """
            {
              "streams": [
                {
                  "name": "4K",
                  "title": "Dune.2024.2160p.BluRay.REMUX.TrueHD\n💾 38.4 GB",
                  "url": "https://cdn.example.com/dune.mkv",
                  "behaviorHints": {
                    "proxyHeaders": {
                      "request": { "User-Agent": "FluxHub/0.5.3" }
                    }
                  }
                }
              ]
            }
        """.trimIndent()
        val streams = engine.parseStremioStreamsJson(streamJson, "Dune: Part Two")
        assertEquals(1, streams.size)
        assertEquals(QualityTier.BLURAY_REMUX, streams.first().qualityTier)
        assertEquals("38.4 GB", streams.first().fileSizeLabel)
        assertEquals("FluxHub/0.5.3", streams.first().headers["User-Agent"])
    }

    @Test
    fun profileManagerAndConfigStoreIsolateProfiles() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val manager = ProfileManager(context)
        assertEquals("default", manager.activeProfile.value.id)
        assertEquals("Default", manager.activeProfile.value.name)

        val kids = manager.createProfile("Kids", isKidsMode = true)
        assertEquals(kids.id, manager.activeProfile.value.id)

        val store = ProviderConfigStore(context)
        store.saveProfile(
            ProviderProfile("stremio-kids", "Kids Addon", ServerType.STREMIO_ADDON, "https://kids.example.com/manifest.json"),
            userProfileId = kids.id
        )

        val defaultIds = store.loadProfiles("default").map { it.id }
        val kidsIds = store.loadProfiles(kids.id).map { it.id }
        assertFalse(defaultIds.contains("stremio-kids"))
        assertTrue(kidsIds.contains("stremio-kids"))
    }

    @Test
    fun streamingM3uParserParsesCleartextAndHttpsChannels() {
        val repo = IptvRepository()
        val m3u = """
            #EXTM3U
            #EXTINF:-1 tvg-id="bbc.one" tvg-logo="https://img.example.com/bbc.png" group-title="UK News",BBC One HD
            http://iptv.example.com:8080/live/bbc1.ts
            #EXTINF:-1 tvg-id="sports.1" group-title="Sports",Sports HD
            https://iptv.example.com/live/sports1.m3u8
        """.trimIndent()

        val parsed = mutableListOf<LiveChannelEntity>()
        val count = repo.parseM3uLines(m3u.lineSequence(), profileId = "default") { batch ->
            parsed.addAll(batch)
        }

        assertEquals(2, count)
        assertEquals("BBC One HD", parsed[0].channelName)
        assertEquals("UK News", parsed[0].category)
        assertEquals("bbc.one", parsed[0].epgId)
        assertEquals("https://img.example.com/bbc.png", parsed[0].logoUrl)
        assertEquals("http://iptv.example.com:8080/live/bbc1.ts", parsed[0].streamUrl)
        assertEquals("Sports", parsed[1].category)
        assertEquals("https://iptv.example.com/live/sports1.m3u8", parsed[1].streamUrl)
    }

    @Test
    fun configStoragePersistsWebDavAndMasterJson() = runTest {
        val context = ApplicationProvider.getApplicationContext<Context>()
        ConfigStorage.saveWebDavConfig(
            context = context,
            url = "https://dav.example.com/fluxhub_config.json",
            username = "fluxuser",
            appPassword = "app-secret-password"
        )
        val loaded = ConfigStorage.readWebDavConfig(context)
        assertEquals("https://dav.example.com/fluxhub_config.json", loaded.url)
        assertEquals("fluxuser", loaded.username)
        assertEquals("app-secret-password", loaded.appPassword)

        val masterJson = ConfigStorage.exportMasterConfigJson(context, "default")
        assertTrue(masterJson.contains("providers"))
        val readBack = ConfigStorage.readMasterConfigJson(context)
        assertNotNull(readBack)
    }

    @Test
    fun firebaseFirestoreSchemaRoundTripsSharedConnections() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val service = FirebaseCloudSyncService(context)
        val input = org.json.JSONObject(
            """
            {
              "debrid": {
                "realDebridApiKey": "rd-test",
                "torboxApiKey": "tb-test",
                "allDebridApiKey": "",
                "premiumizeApiKey": ""
              },
              "mediaServers": [
                { "name": "Home Jellyfin", "type": "jellyfin", "hostUrl": "https://jf.example.com", "apiKey": "jf-key" }
              ],
              "profile": {
                "displayName": "Kam",
                "avatarUrl": "",
                "updatedAt": 1733900000
              }
            }
            """.trimIndent()
        )

        val firestoreFields = service.plainJsonToFirestoreFields(input)
        val decoded = service.firestoreFieldsToPlainJson(firestoreFields)

        assertEquals("Kam", decoded.getJSONObject("profile").getString("displayName"))
        assertEquals("rd-test", decoded.getJSONObject("debrid").getString("realDebridApiKey"))
        assertEquals("jellyfin", decoded.getJSONArray("mediaServers").getJSONObject(0).getString("type"))
    }

    @Test
    fun releaseMetadataParserAnd6PillFiltersAndBestSelectorWork() {
        val rawTitle = "Movie.Title.2026.2160p.WEB-DL.DV.HDR10.10Bit.DDP5.1.Atmos.x265.Hindi.English 💾 8.4 GB 👥 2493 ⚡"
        val meta = ReleaseMetadataParser.parse(rawTitle)

        assertEquals("4K", meta.qualityLabel)
        assertEquals("WEB-DL", meta.sourceRip)
        assertTrue(meta.hdrBadges.contains("DOLBY VISION"))
        assertTrue(meta.hdrBadges.contains("HDR10"))
        assertEquals("10bit", meta.bitDepth)
        assertTrue(meta.audioBadges.contains("ATMOS"))
        assertTrue(meta.audioBadges.contains("5.1"))
        assertEquals("H.265 HEVC", meta.videoCodec)
        assertTrue(meta.languages.contains("Hindi"))
        assertTrue(meta.languages.contains("English"))
        assertEquals("2–10 GB", meta.sizeBucket)
        assertEquals(2493, meta.seeders)
        assertTrue(meta.isCached)

        val cand4kCached = StreamCandidate(
            id = "c1",
            title = rawTitle,
            url = "https://cdn.example.com/4k.mkv",
            sourceName = "Debrid",
            qualityTier = QualityTier.UHD_4K,
            resolutionLabel = "4K",
            editionLabel = "WEB-DL",
            audioFormat = "ATMOS",
            fileSizeLabel = "8.4 GB",
            providerCategory = "Debrid Indexers",
            sourceType = "Cached Debrid",
            seeders = 2493,
            isCached = true,
            sizeBytes = meta.sizeBytes,
            parsed = meta
        )
        val camTitle = "Movie.2026.CAM.HDTS.x264 💾 1.2 GB 👥 50"
        val camMeta = ReleaseMetadataParser.parse(camTitle)
        val candCam = StreamCandidate(
            id = "c2",
            title = camTitle,
            url = "https://cdn.example.com/cam.mp4",
            sourceName = "HTTP",
            qualityTier = QualityTier.LOW_QUALITY_CAM,
            resolutionLabel = "SD",
            editionLabel = "Cam",
            audioFormat = "AAC",
            fileSizeLabel = "1.2 GB",
            providerCategory = "Direct HTTP",
            sourceType = "Direct HTTP",
            seeders = 50,
            isCached = false,
            sizeBytes = camMeta.sizeBytes,
            parsed = camMeta
        )

        val all = listOf(candCam, cand4kCached)
        val mostSeeded = SourcesFilterEngine.applyFiltersAndSort(all, SourcesFilterState(sortMode = "Most seeded"))
        assertEquals("c1", mostSeeded.first().id)

        val smallest = SourcesFilterEngine.applyFiltersAndSort(all, SourcesFilterState(sortMode = "Smallest first"))
        assertEquals("c2", smallest.first().id)

        val filtered4kHindi = SourcesFilterEngine.applyFiltersAndSort(
            all,
            SourcesFilterState(qualityFilter = "4K", languageFilter = "Hindi")
        )
        assertEquals(1, filtered4kHindi.size)
        assertEquals("c1", filtered4kHindi.first().id)

        val bestQueue = BestStreamSelector.selectTopFailoverQueue(all, PlaybackPreferences(maxQualityCap = "4K"))
        assertEquals("c1", bestQueue.first().id)
    }

    @Test
    fun builtIn52SourceWaterfallWorksWithZeroUserCredentials() = runTest {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val defs = BuiltInWaterfallCatalog.bundledDefinitions()
        assertEquals(52, defs.size)

        val waterfall = BuiltInWaterfallEngine(context, isEnabled = true, allowNetwork = false)
        val queue = BestStreamSelector.hybridPlayBest(
            proProviders = emptyList(),
            waterfallEngine = waterfall,
            query = MediaQuery(title = "Dune: Part Two", year = 2024, imdbId = "tt15239678"),
            prefs = PlaybackPreferences(maxQualityCap = "4K")
        )

        assertTrue(queue.isNotEmpty())
        assertEquals("Direct HTTP", queue.first().sourceType)
        assertTrue(queue.first().url.startsWith("https://"))
    }

    @Test
    fun pinProtectedProfileEnforcesPinAndIsolatesConnections() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val manager = ProfileManager(context)
        val vip = manager.createProfile(name = "VIP", isKidsMode = false, pin = "4321")
        assertTrue(vip.hasPin)

        // Switch back to default, then verify wrong PIN is rejected and right PIN unlocks
        assertTrue(manager.switchProfile("default"))
        assertFalse(manager.switchProfile(vip.id, enteredPin = "0000"))
        assertEquals("default", manager.activeProfile.value.id)

        assertTrue(manager.switchProfile(vip.id, enteredPin = "4321"))
        assertEquals(vip.id, manager.activeProfile.value.id)
    }

    @Test
    fun discoverBooleanFiltersTypeDecadeAndSortWork() {
        val sampleCatalog = listOf(
            MediaItem(
                id = "a", title = "Alpha Sci-Fi", year = 2026, genre = "Sci-Fi · Action",
                runtimeMinutes = 130, synopsis = "", qualityTier = QualityTier.UHD_4K,
                resolutionLabel = "4K", editionLabel = "WEB-DL", audioFormat = "Atmos",
                fileSizeLabel = "10 GB", sourceName = "TMDB", streamUrl = null,
                isSeries = false, rating = 8.9
            ),
            MediaItem(
                id = "b", title = "Beta Comedy", year = 2015, genre = "Comedy · Drama",
                runtimeMinutes = 25, synopsis = "", qualityTier = QualityTier.HD_1080P,
                resolutionLabel = "1080p", editionLabel = "WEB-DL", audioFormat = "AAC",
                fileSizeLabel = "1 GB", sourceName = "Cinemeta", streamUrl = null,
                isSeries = true, rating = 7.2
            ),
            MediaItem(
                id = "c", title = "Classic Noir", year = 1985, genre = "Crime · Drama",
                runtimeMinutes = 110, synopsis = "", qualityTier = QualityTier.HD_1080P,
                resolutionLabel = "1080p", editionLabel = "BluRay", audioFormat = "DTS",
                fileSizeLabel = "8 GB", sourceName = "TMDB", streamUrl = null,
                isSeries = false, rating = 9.1
            )
        )

        // MUST HAVE (AND): Sci-Fi AND Action -> only "a"
        val andRes = DiscoverFilterEngine.applyFiltersAndSort(
            sampleCatalog,
            DiscoverFilterState(genreMode = GenreFilterMode.MUST_HAVE_AND, includedGenres = setOf("Sci-Fi", "Action"))
        )
        assertEquals(listOf("a"), andRes.map { it.id })

        // ANY (OR) with Exclude (NOT): Drama excluding Comedy -> only "c"
        val orExcludeRes = DiscoverFilterEngine.applyFiltersAndSort(
            sampleCatalog,
            DiscoverFilterState(
                genreMode = GenreFilterMode.ANY_OR,
                includedGenres = setOf("Drama"),
                excludedGenres = setOf("Comedy")
            )
        )
        assertEquals(listOf("c"), orExcludeRes.map { it.id })

        // Type = Shorts & Year = 2010s -> only "b"
        val shorts2010s = DiscoverFilterEngine.applyFiltersAndSort(
            sampleCatalog,
            DiscoverFilterState(typeFilter = "Shorts", yearFilter = "2010s")
        )
        assertEquals(listOf("b"), shorts2010s.map { it.id })

        // Sort = Top rated -> c (9.1), a (8.9), b (7.2)
        val topRated = DiscoverFilterEngine.applyFiltersAndSort(
            sampleCatalog,
            DiscoverFilterState(sortMode = "Top rated")
        )
        assertEquals(listOf("c", "a", "b"), topRated.map { it.id })

        // Sort = Oldest -> c (1985), b (2015), a (2026)
        val oldest = DiscoverFilterEngine.applyFiltersAndSort(
            sampleCatalog,
            DiscoverFilterState(sortMode = "Oldest")
        )
        assertEquals(listOf("c", "b", "a"), oldest.map { it.id })
    }

    @Test
    fun otaUpdateManagerComparesSemverProperly() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val ota = OtaUpdateManager(context)
        assertTrue(ota.isNewerVersion("v0.5.12", "0.5.11"))
        assertTrue(ota.isNewerVersion("0.6.0", "0.5.11"))
        assertFalse(ota.isNewerVersion("0.5.11", "0.5.11"))
        assertFalse(ota.isNewerVersion("0.5.10", "0.5.11"))
    }

    @Test
    fun all52BuiltInResolversEnabledAndRankedByQualityAndLatency() = runTest {
        val defs = BuiltInWaterfallCatalog.bundledDefinitions()
        assertEquals(52, defs.size)
        assertTrue(defs.all { it.enabled })
        assertTrue(defs.any { it.tier == 1 } && defs.any { it.tier == 2 } && defs.any { it.tier == 3 })

        val slow4k = StreamCandidate(
            id = "s-slow",
            title = "Movie.2026.2160p.WEB-DL.H265.HEVC",
            url = "https://cdn1.example.com/slow.m3u8",
            sourceName = "FluxCloud-T1-1",
            qualityTier = QualityTier.UHD_4K,
            resolutionLabel = "4K",
            editionLabel = "WEB-DL",
            audioFormat = "AAC",
            fileSizeLabel = "4 GB",
            isCached = true,
            latencyMs = 3_500L
        )
        val fast4k = StreamCandidate(
            id = "s-fast",
            title = "Movie.2026.2160p.WEB-DL.H265.HEVC",
            url = "https://cdn2.example.com/fast.m3u8",
            sourceName = "FluxCloud-T1-2",
            qualityTier = QualityTier.UHD_4K,
            resolutionLabel = "4K",
            editionLabel = "WEB-DL",
            audioFormat = "AAC",
            fileSizeLabel = "4 GB",
            isCached = true,
            latencyMs = 240L
        )

        val ranked = BestStreamSelector.selectTopFailoverQueue(listOf(slow4k, fast4k))
        assertEquals("s-fast", ranked.first().id)
    }

    @Test
    fun aggregatorEmptyStatusAndSingletonPlayerFailoverQueue() = runTest {
        assertEquals(
            "No streams indexed yet for this title",
            UnifiedSourceAggregator.statusMessage(emptyList(), 52)
        )

        val c1 = StreamCandidate(
            id = "q1",
            title = "Test.1080p.WEB-DL",
            url = "https://cdn.example.com/1.mp4",
            sourceName = "FluxCloud-T1-1",
            qualityTier = QualityTier.HD_1080P,
            resolutionLabel = "1080p",
            editionLabel = "WEB-DL",
            audioFormat = "AAC",
            fileSizeLabel = "1.5 GB",
            isCached = true,
            latencyMs = 150L
        )
        val c2 = c1.copy(id = "q2", url = "https://cdn.example.com/2.mp4", latencyMs = 300L)

        com.fluxhub.app.player.SingletonPlayerManager.setFailoverQueue(listOf(c1, c2))
        assertEquals(0, com.fluxhub.app.player.SingletonPlayerManager.currentFailoverIndex())
        val next = com.fluxhub.app.player.SingletonPlayerManager.advanceFailover()
        assertNotNull(next)
        assertEquals("q2", next?.id)
        assertEquals(null, com.fluxhub.app.player.SingletonPlayerManager.advanceFailover())
    }
}
