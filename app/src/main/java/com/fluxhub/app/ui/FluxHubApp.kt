package com.fluxhub.app.ui

import android.app.Activity
import android.graphics.Bitmap
import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.fluxhub.app.BuildConfig
import com.fluxhub.app.R
import com.fluxhub.app.data.CatalogMetadataClient
import com.fluxhub.app.data.ConfigStorage
import com.fluxhub.app.data.ConnectorRepository
import com.fluxhub.app.data.DiscoverFilterState
import com.fluxhub.app.data.FirebaseCloudSyncService
import com.fluxhub.app.data.FirebaseProfileSyncManager
import com.fluxhub.app.data.IptvRepository
import com.fluxhub.app.data.ProfileManager
import com.fluxhub.app.data.WebDavConfig
import com.fluxhub.app.data.WebDavSyncManager
import com.fluxhub.app.data.db.FluxHubDatabase
import com.fluxhub.app.data.db.LiveChannelEntity
import com.fluxhub.app.data.db.MyListEntity
import com.fluxhub.app.data.providers.*
import com.fluxhub.app.model.*
import com.fluxhub.app.player.SingletonPlayerManager
import com.fluxhub.app.security.CredentialVault
import com.fluxhub.app.setup.LocalQrSetupServer
import com.fluxhub.app.ui.theme.*
import com.fluxhub.app.update.OtaUpdateManager
import kotlinx.coroutines.launch

private data class ActivePlayback(
    val title: String,
    val url: String,
    val sourceLabel: String,
    val headers: Map<String, String> = emptyMap(),
    val failoverQueue: List<StreamCandidate> = emptyList()
)

@Composable
fun FluxHubApp() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val updater = remember { OtaUpdateManager(context) }

    var webViewRef by remember { mutableStateOf<android.webkit.WebView?>(null) }
    var lastBackPressMs by remember { mutableLongStateOf(0L) }
    var nativePlayback by remember { mutableStateOf<ActivePlayback?>(null) }

    var availableUpdate by remember { mutableStateOf<AppReleaseInfo?>(null) }
    var showUpdateDialog by remember { mutableStateOf(false) }
    var isDownloadingUpdate by remember { mutableStateOf(false) }
    var downloadProgress by remember { mutableFloatStateOf(0f) }
    var updateError by remember { mutableStateOf<String?>(null) }

    fun triggerUpdateCheck(showNoUpdateToast: Boolean) {
        scope.launch {
            val res = updater.checkLatestGitHubRelease()
            res.onSuccess { info ->
                if (info.isUpdateAvailable) {
                    availableUpdate = info
                    updateError = null
                    showUpdateDialog = true
                } else if (showNoUpdateToast) {
                    Toast.makeText(
                        context,
                        "FluxHub v${BuildConfig.VERSION_NAME} (Build ${BuildConfig.VERSION_CODE}) is up to date.",
                        Toast.LENGTH_SHORT
                    ).show()
                }
            }.onFailure { err ->
                if (showNoUpdateToast) {
                    Toast.makeText(
                        context,
                        err.message ?: "Unable to check for updates.",
                        Toast.LENGTH_SHORT
                    ).show()
                }
            }
        }
    }

    LaunchedEffect(Unit) {
        triggerUpdateCheck(showNoUpdateToast = false)
    }

    BackHandler(enabled = true) {
        if (showUpdateDialog) {
            if (!isDownloadingUpdate) showUpdateDialog = false
            return@BackHandler
        }
        val wv = webViewRef
        if (wv == null) {
            (context as? Activity)?.finish()
            return@BackHandler
        }
        wv.evaluateJavascript(
            "(function(){ return window.__fluxhubBackAction ? window.__fluxhubBackAction() : 'at_home'; })();"
        ) { result ->
            val cleaned = result?.trim('"') ?: "at_home"
            if (cleaned == "at_home") {
                val now = System.currentTimeMillis()
                if (now - lastBackPressMs < 2000L) {
                    (context as? Activity)?.finish()
                } else {
                    lastBackPressMs = now
                    Toast.makeText(context, "Press Back again to exit FluxHub", Toast.LENGTH_SHORT).show()
                }
            }
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF080C16))
    ) {
        FluxHubWebShell(
            modifier = Modifier.fillMaxSize(),
            onCheckUpdates = {
                scope.launch(kotlinx.coroutines.Dispatchers.Main) {
                    triggerUpdateCheck(showNoUpdateToast = true)
                }
            },
            onPlayNative = { url, title, sourceLabel ->
                scope.launch(kotlinx.coroutines.Dispatchers.Main) {
                    nativePlayback = ActivePlayback(
                        title = title,
                        url = url,
                        sourceLabel = sourceLabel
                    )
                }
            },
            onWebViewReady = { wv -> webViewRef = wv }
        )

        nativePlayback?.let { pb ->
            UnifiedPlayerOverlay(
                title = pb.title,
                streamUrl = pb.url,
                sourceLabel = pb.sourceLabel,
                headers = pb.headers,
                failoverQueue = pb.failoverQueue,
                onClose = {
                    nativePlayback = null
                    webViewRef?.requestFocus()
                }
            )
        }

        if (showUpdateDialog && availableUpdate != null) {
            val info = availableUpdate!!
            AlertDialog(
                onDismissRequest = {
                    if (!isDownloadingUpdate) showUpdateDialog = false
                },
                containerColor = Color(0xFF0D1628),
                titleContentColor = Color.White,
                textContentColor = Color(0xFFCBD5E1),
                title = {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(
                            imageVector = Icons.Rounded.SystemUpdate,
                            contentDescription = null,
                            tint = FluxAccentCyan
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = "New Update Available · v${info.latestVersion}",
                            fontWeight = FontWeight.ExtraBold,
                            fontSize = 18.sp
                        )
                    }
                },
                text = {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text(
                            text = "Installed: v${BuildConfig.VERSION_NAME} (Build ${BuildConfig.VERSION_CODE})",
                            color = FluxAccentCyan,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                        Text(
                            text = info.releaseNotes.ifBlank { "A newer OmiaHub release is ready to install." },
                            fontSize = 13.sp,
                            maxLines = 8,
                            overflow = TextOverflow.Ellipsis
                        )
                        if (isDownloadingUpdate) {
                            LinearProgressIndicator(
                                progress = { downloadProgress },
                                modifier = Modifier.fillMaxWidth(),
                                color = FluxAccentCyan
                            )
                            Text(
                                text = "Downloading fluxhub-release.apk (${(downloadProgress * 100).toInt()}%)...",
                                color = Color(0xFF94A3B8),
                                fontSize = 11.sp
                            )
                        }
                        if (!updateError.isNullOrBlank()) {
                            Text(
                                text = updateError!!,
                                color = Color(0xFFFCA5A5),
                                fontSize = 12.sp
                            )
                        }
                    }
                },
                confirmButton = {
                    Button(
                        enabled = !isDownloadingUpdate,
                        onClick = {
                            updateError = null
                            isDownloadingUpdate = true
                            downloadProgress = 0.05f
                            scope.launch {
                                val res = updater.downloadApk(info.apkDownloadUrl) { p ->
                                    downloadProgress = p
                                }
                                isDownloadingUpdate = false
                                res.onSuccess { apkFile ->
                                    showUpdateDialog = false
                                    updater.promptInstallApk(apkFile)
                                }.onFailure { err ->
                                    updater.downloadWithDownloadManager(
                                        apkUrl = info.apkDownloadUrl,
                                        onComplete = { file ->
                                            showUpdateDialog = false
                                            updater.promptInstallApk(file)
                                        },
                                        onError = { dmErr ->
                                            updateError = err.message ?: dmErr
                                        }
                                    )
                                }
                            }
                        },
                        colors = ButtonDefaults.buttonColors(
                            containerColor = FluxAccentCyan,
                            contentColor = Color(0xFF06101E)
                        )
                    ) {
                        Text(
                            text = if (isDownloadingUpdate) "Downloading..." else "Download & Install Update",
                            fontWeight = FontWeight.Bold
                        )
                    }
                },
                dismissButton = {
                    TextButton(
                        enabled = !isDownloadingUpdate,
                        onClick = { showUpdateDialog = false }
                    ) {
                        Text("Later", color = Color(0xFF94A3B8))
                    }
                }
            )
        }
    }
}

@Suppress("unused")
@Composable
fun LegacyNativeFluxHubApp() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val repo = remember { ConnectorRepository() }
    val db = remember { FluxHubDatabase.getInstance(context) }
    val vault = remember { CredentialVault(context) }
    val cs3Runner = remember { SandboxedDexProviderRunner(context) }
    val aggregator = remember { UnifiedSourceAggregator() }
    val configStore = remember { ProviderConfigStore(context) }
    val metadataClient = remember { CatalogMetadataClient(context, vault) }
    val profileManager = remember { ProfileManager(context) }
    val iptvRepo = remember { IptvRepository(db) }
    val webDavSyncManager = remember { WebDavSyncManager() }
    val cloudSyncService = remember { FirebaseCloudSyncService(context) }
    val syncManager = remember { FirebaseProfileSyncManager(context, profileManager, cloudSyncService, webDavSyncManager) }

    val activeProfile by profileManager.activeProfile.collectAsState()
    val allProfiles by profileManager.profiles.collectAsState()
    val cloudSyncState by cloudSyncService.state.collectAsState()

    var selectedSection by remember { mutableStateOf(NavSection.HOME) }
    var isDrawerExpanded by remember { mutableStateOf(false) }
    var isRailFocused by remember { mutableStateOf(false) }
    val railFocusRequester = remember { FocusRequester() }
    var lastBackPressMs by remember { mutableLongStateOf(0L) }
    var searchQuery by remember { mutableStateOf("") }
    var selectedMedia by remember { mutableStateOf<MediaItem?>(null) }
    var activePlayback by remember { mutableStateOf<ActivePlayback?>(null) }
    var discoverFilterState by remember { mutableStateOf(DiscoverFilterState()) }

    // Room-backed indexed catalog & profile-scoped My List + IPTV channels
    val vodEntities by db.vodCatalogDao().observeAll(limit = 250).collectAsState(initial = emptyList())
    val myListIdList by db.vodCatalogDao().observeMyListIds(activeProfile.id).collectAsState(initial = emptyList())
    val liveChannels by db.liveChannelDao().observeByProfile(activeProfile.id, limit = 400).collectAsState(initial = emptyList())
    val iptvCategories by db.liveChannelDao().observeCategories(activeProfile.id).collectAsState(initial = emptyList())
    var selectedIptvCategory by remember(activeProfile.id) { mutableStateOf("All") }

    val catalog = remember(vodEntities) {
        if (vodEntities.isNotEmpty()) vodEntities.map { it.toMediaItem() } else repo.getDiscoveryCatalog()
    }
    val myListIds = remember(myListIdList) { myListIdList.toSet() }

    // Providers state scoped to active profile
    var providers by remember(activeProfile.id) {
        mutableStateOf(configStore.loadProfiles(activeProfile.id))
    }
    var sideloadedModules by remember { mutableStateOf(cs3Runner.listStagedModules()) }
    var mediaHubStatusMessage by remember { mutableStateOf<String?>(null) }

    // Interactive dialogs
    var editingProvider by remember { mutableStateOf<ProviderProfile?>(null) }
    var showAddStremioDialog by remember { mutableStateOf(false) }
    var showAddIptvDialog by remember { mutableStateOf(false) }
    var showTmdbDialog by remember { mutableStateOf(false) }
    var showQrSetupDialog by remember { mutableStateOf(false) }
    var showProfileDialog by remember { mutableStateOf(false) }
    var showWebDavSyncDialog by remember { mutableStateOf(false) }

    // Ensure Connections persist in Jetpack Preferences DataStore (filesDir/datastore/)
    LaunchedEffect(activeProfile.id) {
        val savedMaster = ConfigStorage.readMasterConfigJson(context)
        if (!savedMaster.isNullOrBlank()) {
            ConfigStorage.importMasterConfigJson(context, savedMaster, activeProfile.id)
            providers = configStore.loadProfiles(activeProfile.id)
        } else {
            ConfigStorage.exportMasterConfigJson(context, activeProfile.id)
        }
        if (cloudSyncState.isSignedIn) {
            runCatching { cloudSyncService.syncNow(activeProfile.id) }
            providers = configStore.loadProfiles(activeProfile.id)
        }
    }

    val cs3PickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri != null) {
            scope.launch {
                val res = cs3Runner.stageModuleFromUri(uri)
                res.onSuccess { mod ->
                    sideloadedModules = cs3Runner.listStagedModules()
                    mediaHubStatusMessage = "Staged read-only .cs3 module: ${mod.fileName}"
                }.onFailure { err ->
                    mediaHubStatusMessage = "Failed to stage .cs3: ${err.message}"
                }
            }
        }
    }

    // SportsHub 3-tier filtering state
    val fixtures = remember { repo.getSportsFixtures() }
    val sportTierOptions = listOf("All", "Cricket", "Football", "Tennis", "Basketball", "Motorsports")
    var selectedSport by remember { mutableStateOf("All") }
    var selectedCompetition by remember { mutableStateOf("All") }
    var selectedMatchStatus by remember { mutableStateOf("All Matches") }

    // Source resolution state for selected media dialog & Sources drawer
    var isResolvingSources by remember { mutableStateOf(false) }
    var resolvedCandidates by remember { mutableStateOf<List<StreamCandidate>>(emptyList()) }
    var resolvedStatusNote by remember { mutableStateOf<String?>(null) }
    var showSourcesDrawer by remember { mutableStateOf(false) }
    var playbackPrefs by remember { mutableStateOf(PlaybackPreferences()) }

    fun launchCandidate(candidate: StreamCandidate, queue: List<StreamCandidate>) {
        if (candidate.isMagnet) {
            if (playbackPrefs.allowLocalTorrentProxy && playbackPrefs.torrentProxyUrl.isNotBlank()) {
                val proxyUrl = "${playbackPrefs.torrentProxyUrl.trimEnd('/')}/stream?magnet=${java.net.URLEncoder.encode(candidate.url, "UTF-8")}"
                activePlayback = ActivePlayback(candidate.title, proxyUrl, "Torrent Proxy", candidate.headers, queue)
            } else {
                SingletonPlayerManager.openMagnetExternal(context, candidate.url)
            }
        } else {
            activePlayback = ActivePlayback(
                title = candidate.title,
                url = candidate.url,
                sourceLabel = candidate.sourceName,
                headers = candidate.headers,
                failoverQueue = queue
            )
        }
    }

    fun buildProEngines(): List<ProviderEngine> {
        return providers.map { ProfileProviderEngine(it, vault, repo, activeProfile.id) } +
            sideloadedModules.map { cs3Runner.createEngine(it) } +
            listOf(IptvVodProviderEngine(context, activeProfile.id))
    }

    fun buildAllEngines(): List<ProviderEngine> {
        return buildProEngines() + listOf(BuiltInWaterfallEngine(context))
    }

    fun resolveForMedia(item: MediaItem) {
        isResolvingSources = true
        resolvedStatusNote = null
        scope.launch {
            val engines = buildAllEngines()
            val result = aggregator.aggregate(
                query = MediaQuery(
                    title = item.title,
                    year = item.year,
                    imdbId = item.imdbId,
                    isSeries = item.isSeries
                ),
                providers = engines
            )
            isResolvingSources = false
            resolvedCandidates = result.candidates
            resolvedStatusNote = if (result.candidates.isEmpty()) {
                "No live streams returned from ${engines.count { it.isEnabled }} enabled providers."
            } else {
                "Found ${result.candidates.size} stream(s) across enabled ecosystems."
            }
        }
    }

    fun playBestForMedia(item: MediaItem) {
        if (!item.streamUrl.isNullOrBlank()) {
            selectedMedia = null
            activePlayback = ActivePlayback(item.title, item.streamUrl, item.sourceName)
            return
        }
        isResolvingSources = true
        resolvedStatusNote = null
        scope.launch {
            val proEngines = buildProEngines()
            val waterfallEngine = BuiltInWaterfallEngine(context)
            val queue = BestStreamSelector.hybridPlayBest(
                proProviders = proEngines,
                waterfallEngine = waterfallEngine,
                query = MediaQuery(title = item.title, year = item.year, imdbId = item.imdbId, isSeries = item.isSeries),
                prefs = playbackPrefs
            )
            isResolvingSources = false
            if (queue.isNotEmpty()) {
                selectedMedia = null
                launchCandidate(queue.first(), queue)
            } else {
                resolvedStatusNote = "No fast-race stream found in 2.5s. Open FluxHub Servers to browse all sources."
            }
        }
    }

    // Global 2-Step BackHandler: Modals/Drawers -> Left Rail -> Double-Back Exit
    BackHandler(enabled = true) {
        when {
            activePlayback != null -> activePlayback = null
            showSourcesDrawer -> showSourcesDrawer = false
            selectedMedia != null -> selectedMedia = null
            editingProvider != null -> editingProvider = null
            showAddStremioDialog -> showAddStremioDialog = false
            showAddIptvDialog -> showAddIptvDialog = false
            showTmdbDialog -> showTmdbDialog = false
            showQrSetupDialog -> showQrSetupDialog = false
            showWebDavSyncDialog -> showWebDavSyncDialog = false
            showProfileDialog -> showProfileDialog = false
            !isRailFocused -> {
                isDrawerExpanded = true
                runCatching { railFocusRequester.requestFocus() }
            }
            else -> {
                val now = System.currentTimeMillis()
                if (now - lastBackPressMs <= 2_000L) {
                    (context as? Activity)?.finish()
                } else {
                    lastBackPressMs = now
                    Toast.makeText(context, "Press Back again to exit FluxHub", Toast.LENGTH_SHORT).show()
                }
            }
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.radialGradient(
                    colors = listOf(Color(0xFF10182B), FluxDeepVoid),
                    radius = 1400f
                )
            )
            .statusBarsPadding()
            .navigationBarsPadding()
    ) {
        Row(modifier = Modifier.fillMaxSize()) {
            // Two-Step Translucent Glass Navigation Drawer with Profile Switcher
            TwoStepNavigationDrawer(
                selectedSection = selectedSection,
                activeProfile = activeProfile,
                expanded = isDrawerExpanded,
                railFocusRequester = railFocusRequester,
                onRailFocusChanged = { isRailFocused = it },
                onExpandChange = { isDrawerExpanded = it },
                onOpenProfileSwitcher = { showProfileDialog = true },
                onSelectSection = { section ->
                    selectedSection = section
                    isDrawerExpanded = false
                }
            )

            // Full-bleed Main Content Pane (no global top header box)
            Column(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxHeight()
                    .padding(top = 8.dp)
                    .onFocusChanged { focusState ->
                        if (focusState.hasFocus) {
                            isDrawerExpanded = false
                        }
                    }
            ) {

                if (selectedSection == NavSection.HOME) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(start = 6.dp, end = 14.dp)
                    ) {
                        HomePane(
                            catalog = catalog,
                            myListIds = myListIds,
                            onPlayBest = { item -> playBestForMedia(item) },
                            onToggleMyList = { item ->
                                scope.launch {
                                    if (myListIds.contains(item.id)) {
                                        db.vodCatalogDao().removeFromMyList(activeProfile.id, item.id)
                                    } else {
                                        db.vodCatalogDao().addToMyList(MyListEntity(activeProfile.id, item.id))
                                    }
                                }
                            },
                            onOpenDetails = { item ->
                                resolvedCandidates = emptyList()
                                resolvedStatusNote = null
                                selectedMedia = item
                            },
                            onOpenDiscoverPreset = { preset ->
                                discoverFilterState = preset
                                selectedSection = NavSection.DISCOVER
                            },
                            onRequestRailFocus = {
                                isDrawerExpanded = true
                                runCatching { railFocusRequester.requestFocus() }
                            }
                        )
                    }
                } else if (selectedSection == NavSection.DISCOVER) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(start = 6.dp, end = 14.dp)
                    ) {
                        DiscoverPane(
                            catalog = catalog,
                            myListIds = myListIds,
                            activeSourceNames = providers.filter { it.enabled }.map { it.name },
                            filterState = discoverFilterState,
                            onFilterStateChange = { discoverFilterState = it },
                            onSelectMedia = { item ->
                                resolvedCandidates = emptyList()
                                resolvedStatusNote = null
                                selectedMedia = item
                            }
                        )
                    }
                } else if (selectedSection == NavSection.SEARCH) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(start = 6.dp, end = 14.dp)
                    ) {
                        SearchPane(
                            catalog = catalog,
                            onSelectMedia = { media ->
                                resolvedCandidates = emptyList()
                                resolvedStatusNote = null
                                selectedMedia = media
                            }
                        )
                    }
                } else if (selectedSection == NavSection.MEDIA_HUB || selectedSection == NavSection.SETTINGS) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(start = 6.dp, end = 14.dp)
                    ) {
                        MediaHubSettingsPane(
                            initialCategory = if (selectedSection == NavSection.SETTINGS) {
                                HubSettingsCategory.ABOUT_UPDATES
                            } else {
                                HubSettingsCategory.BUILT_IN_52
                            },
                            activeProfile = activeProfile,
                            providers = providers,
                            sideloadedModules = sideloadedModules,
                            playbackPrefs = playbackPrefs,
                            syncManager = syncManager,
                            vault = vault,
                            statusMessage = mediaHubStatusMessage,
                            onEditProvider = { editingProvider = it },
                            onToggleProvider = { prof, enabled ->
                                configStore.setEnabled(prof.id, enabled, activeProfile.id)
                                providers = configStore.loadProfiles(activeProfile.id)
                            },
                            onAddStremioAddon = { showAddStremioDialog = true },
                            onAddIptv = { showAddIptvDialog = true },
                            onOpenQrSetup = { showQrSetupDialog = true },
                            onOpenWebDavSync = { showWebDavSyncDialog = true },
                            onSideloadCs3 = { cs3PickerLauncher.launch(arrayOf("*/*")) },
                            onToggleCs3 = { mod, enabled ->
                                cs3Runner.setModuleEnabled(mod.id, enabled)
                                sideloadedModules = cs3Runner.listStagedModules()
                            },
                            onRemoveCs3 = { mod ->
                                cs3Runner.removeModule(mod)
                                sideloadedModules = cs3Runner.listStagedModules()
                                mediaHubStatusMessage = "Removed ${mod.fileName}"
                            },
                            onUpdatePlaybackPrefs = { playbackPrefs = it },
                            onConnectionsChanged = {
                                providers = configStore.loadProfiles(activeProfile.id)
                                scope.launch { ConfigStorage.exportMasterConfigJson(context, activeProfile.id) }
                            }
                        )
                    }
                } else {
                    LazyColumn(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(start = 6.dp, end = 14.dp),
                        verticalArrangement = Arrangement.spacedBy(16.dp),
                        contentPadding = PaddingValues(bottom = 32.dp)
                    ) {
                        when (selectedSection) {
                        NavSection.MOVIES, NavSection.SERIES, NavSection.MY_LIST -> {
                            val filtered = catalog.filter { item ->
                                val matchesSearch = searchQuery.isBlank() ||
                                    item.title.contains(searchQuery, ignoreCase = true)
                                val matchesTab = when (selectedSection) {
                                    NavSection.MOVIES -> !item.isSeries
                                    NavSection.SERIES -> item.isSeries
                                    NavSection.MY_LIST -> myListIds.contains(item.id)
                                    else -> true
                                }
                                matchesSearch && matchesTab
                            }

                            if (selectedSection == NavSection.HOME) {
                                val trendingMovies = filtered.filter { !it.isSeries }
                                val popularSeries = filtered.filter { it.isSeries }
                                val readyToWatch = filtered.filter { it.qualityTier.isRecommended }
                                val myListItems = filtered.filter { myListIds.contains(it.id) }

                                if (trendingMovies.isNotEmpty()) {
                                    item(key = "rail-movies") {
                                        PosterRailSection(
                                            title = "Trending Movies",
                                            items = trendingMovies,
                                            onSelect = { media ->
                                                resolvedCandidates = emptyList()
                                                resolvedStatusNote = null
                                                selectedMedia = media
                                            }
                                        )
                                    }
                                }
                                if (popularSeries.isNotEmpty()) {
                                    item(key = "rail-series") {
                                        PosterRailSection(
                                            title = "Popular Series",
                                            items = popularSeries,
                                            onSelect = { media ->
                                                resolvedCandidates = emptyList()
                                                resolvedStatusNote = null
                                                selectedMedia = media
                                            }
                                        )
                                    }
                                }
                                if (readyToWatch.isNotEmpty()) {
                                    item(key = "rail-ready") {
                                        PosterRailSection(
                                            title = "Ready to Watch · 4K & 1080p",
                                            items = readyToWatch,
                                            onSelect = { media ->
                                                resolvedCandidates = emptyList()
                                                resolvedStatusNote = null
                                                selectedMedia = media
                                            }
                                        )
                                    }
                                }
                                if (myListItems.isNotEmpty()) {
                                    item(key = "rail-mylist") {
                                        PosterRailSection(
                                            title = "My List (${activeProfile.name})",
                                            items = myListItems,
                                            onSelect = { media ->
                                                resolvedCandidates = emptyList()
                                                resolvedStatusNote = null
                                                selectedMedia = media
                                            }
                                        )
                                    }
                                }
                            } else {
                                item(key = "rail-section-${selectedSection.name}") {
                                    PosterRailSection(
                                        title = "${selectedSection.label} (${filtered.size})",
                                        items = filtered,
                                        requestInitialFocus = true,
                                        onLeftAtStart = {
                                            isDrawerExpanded = true
                                            runCatching { railFocusRequester.requestFocus() }
                                        },
                                        onSelect = { media ->
                                            resolvedCandidates = emptyList()
                                            resolvedStatusNote = null
                                            selectedMedia = media
                                        }
                                    )
                                }
                            }
                        }

                        NavSection.HOME, NavSection.DISCOVER, NavSection.MEDIA_HUB, NavSection.SETTINGS -> Unit

                        NavSection.SEARCH -> {
                            item {
                                OutlinedTextField(
                                    value = searchQuery,
                                    onValueChange = { searchQuery = it },
                                    placeholder = { Text("Search movies, series, and connected libraries...", fontSize = 14.sp) },
                                    leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null) },
                                    singleLine = true,
                                    shape = RoundedCornerShape(16.dp),
                                    modifier = Modifier.fillMaxWidth()
                                )
                            }
                            val searchMatches = catalog.filter {
                                searchQuery.isBlank() ||
                                    it.title.contains(searchQuery, ignoreCase = true) ||
                                    it.genre.contains(searchQuery, ignoreCase = true)
                            }
                            item {
                                PosterRailSection(
                                    title = "Search Results (${searchMatches.size})",
                                    items = searchMatches,
                                    onSelect = { media ->
                                        resolvedCandidates = emptyList()
                                        resolvedStatusNote = null
                                        selectedMedia = media
                                    }
                                )
                            }
                        }

                        NavSection.IPTV_VOD -> {
                            item {
                                Box(modifier = Modifier.fillParentMaxSize()) {
                                    IptvVodPane(
                                        channels = liveChannels,
                                        catalog = catalog,
                                        onSelectMedia = { media ->
                                            resolvedCandidates = emptyList()
                                            resolvedStatusNote = null
                                            selectedMedia = media
                                        },
                                        onImportM3uOrXtream = { showAddIptvDialog = true }
                                    )
                                }
                            }
                        }

                        NavSection.SILO -> {
                            item {
                                Box(modifier = Modifier.fillParentMaxSize()) {
                                    SiloLibraryPane(
                                        providers = providers,
                                        catalog = catalog,
                                        activeProfileId = activeProfile.id,
                                        vault = vault,
                                        syncManager = syncManager,
                                        onSelectMedia = { media ->
                                            resolvedCandidates = emptyList()
                                            resolvedStatusNote = null
                                            selectedMedia = media
                                        },
                                        onConnectionsUpdated = {
                                            providers = configStore.loadProfiles(activeProfile.id)
                                            scope.launch { ConfigStorage.exportMasterConfigJson(context, activeProfile.id) }
                                        }
                                    )
                                }
                            }
                        }

                        NavSection.JELLYFIN -> {
                            item {
                                Box(modifier = Modifier.fillParentMaxSize()) {
                                    JellyfinLibraryPane(
                                        providers = providers,
                                        catalog = catalog,
                                        activeProfileId = activeProfile.id,
                                        vault = vault,
                                        syncManager = syncManager,
                                        onSelectMedia = { media ->
                                            resolvedCandidates = emptyList()
                                            resolvedStatusNote = null
                                            selectedMedia = media
                                        },
                                        onConnectionsUpdated = {
                                            providers = configStore.loadProfiles(activeProfile.id)
                                            scope.launch { ConfigStorage.exportMasterConfigJson(context, activeProfile.id) }
                                        }
                                    )
                                }
                            }
                        }

                        NavSection.EMBY -> {
                            item {
                                Box(modifier = Modifier.fillParentMaxSize()) {
                                    EmbyLibraryPane(
                                        providers = providers,
                                        catalog = catalog,
                                        activeProfileId = activeProfile.id,
                                        vault = vault,
                                        syncManager = syncManager,
                                        onSelectMedia = { media ->
                                            resolvedCandidates = emptyList()
                                            resolvedStatusNote = null
                                            selectedMedia = media
                                        },
                                        onConnectionsUpdated = {
                                            providers = configStore.loadProfiles(activeProfile.id)
                                            scope.launch { ConfigStorage.exportMasterConfigJson(context, activeProfile.id) }
                                        }
                                    )
                                }
                            }
                        }

                        NavSection.WEBDAV -> {
                            item {
                                Box(modifier = Modifier.fillParentMaxSize()) {
                                    WebDavLibraryPane(
                                        providers = providers,
                                        catalog = catalog,
                                        activeProfileId = activeProfile.id,
                                        vault = vault,
                                        syncManager = syncManager,
                                        onSelectMedia = { media ->
                                            resolvedCandidates = emptyList()
                                            resolvedStatusNote = null
                                            selectedMedia = media
                                        },
                                        onConnectionsUpdated = {
                                            providers = configStore.loadProfiles(activeProfile.id)
                                            scope.launch { ConfigStorage.exportMasterConfigJson(context, activeProfile.id) }
                                        }
                                    )
                                }
                            }
                        }

                    }
                }
                }
            }
        }

        // Media details + Dual-Action Stack (▶ Play best + FluxHub Servers)
        selectedMedia?.let { item ->
            val inList = myListIds.contains(item.id)
            val playBestFocus = remember(item.id) { FocusRequester() }
            val bestQueue = remember(resolvedCandidates, playbackPrefs) {
                BestStreamSelector.selectTopFailoverQueue(resolvedCandidates, playbackPrefs, limit = 5)
            }
            val bestBadge = bestQueue.firstOrNull()?.let { BestStreamSelector.formatBadgeSummary(it) }
                ?: "${item.resolutionLabel} • ${item.qualityTier.badge}"

            LaunchedEffect(item.id) {
                runCatching { playBestFocus.requestFocus() }
                if (resolvedCandidates.isEmpty() && !isResolvingSources) {
                    resolveForMedia(item)
                }
            }

            AlertDialog(
                onDismissRequest = { selectedMedia = null },
                confirmButton = {
                    Column(
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Button(
                            onClick = { playBestForMedia(item) },
                            enabled = item.qualityTier.isRecommended && !isResolvingSources,
                            colors = ButtonDefaults.buttonColors(containerColor = Color.White),
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .focusRequester(playBestFocus)
                        ) {
                            Icon(Icons.Rounded.PlayArrow, contentDescription = null, tint = Color.Black)
                            Spacer(modifier = Modifier.width(6.dp))
                            Column(horizontalAlignment = Alignment.Start) {
                                Text(
                                    text = if (isResolvingSources) "Resolving Best..." else "▶ Play best",
                                    color = Color.Black,
                                    fontWeight = FontWeight.ExtraBold,
                                    fontSize = 14.sp
                                )
                                Text(
                                    text = bestBadge,
                                    color = Color(0xFF334155),
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.SemiBold
                                )
                            }
                        }

                        FilledTonalButton(
                            onClick = {
                                showSourcesDrawer = true
                                if (resolvedCandidates.isEmpty() && !isResolvingSources) {
                                    resolveForMedia(item)
                                }
                            },
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Icon(Icons.Rounded.Dns, contentDescription = null, tint = FluxAccentCyan, modifier = Modifier.size(18.dp))
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = "OmiaHub Servers · ${resolvedCandidates.size}",
                                color = Color.White,
                                fontWeight = FontWeight.Bold
                            )
                        }

                        Row(
                            horizontalArrangement = Arrangement.SpaceBetween,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            TextButton(
                                onClick = {
                                    scope.launch {
                                        if (inList) {
                                            db.vodCatalogDao().removeFromMyList(activeProfile.id, item.id)
                                        } else {
                                            db.vodCatalogDao().addToMyList(MyListEntity(activeProfile.id, item.id))
                                        }
                                        if (syncManager.firebaseUiState.value.isSignedIn) {
                                            syncManager.saveToFirebasePush()
                                        }
                                    }
                                }
                            ) {
                                Text(
                                    text = if (inList) "✓ Remove from My List" else "+ My List",
                                    color = if (inList) FluxReadyEmerald else FluxAccentCyan,
                                    fontWeight = FontWeight.SemiBold
                                )
                            }
                            if (!item.streamUrl.isNullOrBlank()) {
                                TextButton(
                                    onClick = { SingletonPlayerManager.openInVlc(context, item.streamUrl, item.title) }
                                ) {
                                    Text("Open in VLC")
                                }
                            }
                            TextButton(onClick = { selectedMedia = null }) {
                                Text("Close")
                            }
                        }
                    }
                },
                title = {
                    Text("${item.title} (${item.year})", fontWeight = FontWeight.Bold)
                },
                text = {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(item.synopsis, fontSize = 13.sp, maxLines = 4, overflow = TextOverflow.Ellipsis)
                        HorizontalDivider()
                        Text("Status: ${item.qualityTier.badge} (${item.qualityTier.ratingLabel})", fontWeight = FontWeight.SemiBold)
                        Text("Quality: ${item.resolutionLabel} · ${item.editionLabel}")
                        Text("Source: ${item.sourceName}")
                        resolvedStatusNote?.let { note ->
                            Text(note, color = FluxAccentCyan, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            )
        }

        // Interactive Provider Edit / Test Connection Dialog
        editingProvider?.let { profile ->
            ProviderConfigDialog(
                profile = profile,
                initialSecret = vault.readSecret(activeProfile.id, profile.id).orEmpty(),
                onDismiss = { editingProvider = null },
                onSave = { updatedProfile, secret ->
                    if (secret.isNotBlank()) {
                        vault.saveSecret(activeProfile.id, updatedProfile.id, secret)
                    }
                    configStore.saveProfile(updatedProfile, activeProfile.id)
                    providers = configStore.loadProfiles(activeProfile.id)
                    editingProvider = null
                    scope.launch {
                        ConfigStorage.exportMasterConfigJson(context, activeProfile.id)
                        if (cloudSyncState.isSignedIn) {
                            cloudSyncService.pushLocalChanges(activeProfile.id)
                        }
                    }
                }
            )
        }

        // Add Stremio manifest.json Dialog
        if (showAddStremioDialog) {
            AddStremioAddonDialog(
                onDismiss = { showAddStremioDialog = false },
                onAdd = { name, manifestUrl ->
                    val newProfile = ProviderProfile(
                        id = "stremio-${System.currentTimeMillis()}",
                        name = name,
                        type = ServerType.STREMIO_ADDON,
                        baseUrl = manifestUrl,
                        enabled = true,
                        statusText = "Stremio Ready"
                    )
                    configStore.saveProfile(newProfile, activeProfile.id)
                    providers = configStore.loadProfiles(activeProfile.id)
                    showAddStremioDialog = false
                    scope.launch {
                        ConfigStorage.exportMasterConfigJson(context, activeProfile.id)
                        if (cloudSyncState.isSignedIn) {
                            cloudSyncService.pushLocalChanges(activeProfile.id)
                        }
                    }
                }
            )
        }

        // Add IPTV M3U or Xtream Codes Dialog
        if (showAddIptvDialog) {
            AddIptvPlaylistDialog(
                onDismiss = { showAddIptvDialog = false },
                onImportM3u = { m3uUrl ->
                    scope.launch {
                        val res = iptvRepo.syncM3uUrl(m3uUrl, activeProfile.id)
                        mediaHubStatusMessage = res.fold(
                            onSuccess = { count -> "Synced $count IPTV channels into profile '${activeProfile.name}'." },
                            onFailure = { err -> "IPTV import failed: ${err.message}" }
                        )
                        showAddIptvDialog = false
                    }
                },
                onImportXtream = { serverUrl, user, pass ->
                    scope.launch {
                        vault.saveSecret(activeProfile.id, "xtream_pass", pass)
                        val res = iptvRepo.syncXtreamCodes(serverUrl, user, pass, activeProfile.id)
                        mediaHubStatusMessage = res.fold(
                            onSuccess = { count -> "Synced $count Xtream channels into profile '${activeProfile.name}'." },
                            onFailure = { err -> "Xtream import failed: ${err.message}" }
                        )
                        showAddIptvDialog = false
                    }
                }
            )
        }

        // Optional TMDB API Key Dialog
        if (showTmdbDialog) {
            TmdbKeyDialog(
                initialKey = vault.readSecret(activeProfile.id, CatalogMetadataClient.TMDB_VAULT_KEY).orEmpty(),
                onDismiss = { showTmdbDialog = false },
                onSave = { apiKey ->
                    vault.saveSecret(activeProfile.id, CatalogMetadataClient.TMDB_VAULT_KEY, apiKey.trim())
                    showTmdbDialog = false
                    scope.launch {
                        val res = metadataClient.syncCatalog(db, force = true)
                        mediaHubStatusMessage = res.fold(
                            onSuccess = { count -> "Synced $count catalog items with TMDB/Cinemeta." },
                            onFailure = { err -> "Catalog sync note: ${err.message}" }
                        )
                    }
                }
            )
        }

        // QR Code "Scan on Phone & Push to TV" Dialog
        if (showQrSetupDialog) {
            QrLinkDialog(
                activeProfile = activeProfile,
                onConfigPushed = { summary ->
                    scope.launch {
                        providers = configStore.loadProfiles(activeProfile.id)
                        ConfigStorage.exportMasterConfigJson(context, activeProfile.id)
                        mediaHubStatusMessage = summary
                    }
                },
                onDismiss = { showQrSetupDialog = false }
            )
        }

        // WebDAV Config Sync Dialog (DataStore + OkHttp Pull/Push)
        if (showWebDavSyncDialog) {
            WebDavSyncDialog(
                activeProfileId = activeProfile.id,
                webDavSyncManager = webDavSyncManager,
                onPulled = { restoredCount ->
                    providers = configStore.loadProfiles(activeProfile.id)
                    mediaHubStatusMessage = "WebDAV Sync: restored $restoredCount provider(s) into DataStore."
                },
                onPushed = {
                    mediaHubStatusMessage = "WebDAV Backup: pushed master Connections JSON to cloud."
                },
                onDismiss = { showWebDavSyncDialog = false }
            )
        }

        // Multi-User Profile Switcher & Manager Dialog (with 4-digit PIN lock)
        if (showProfileDialog) {
            AlertDialog(
                onDismissRequest = { showProfileDialog = false },
                title = { Text("OmiaHub Profiles", fontWeight = FontWeight.Bold) },
                text = {
                    ProfilesPane(
                        profileManager = profileManager,
                        onProfileChanged = { showProfileDialog = false }
                    )
                },
                confirmButton = {
                    TextButton(onClick = { showProfileDialog = false }) { Text("Close") }
                }
            )
        }

        // Slide-Over Sources Drawer (6-Pill Filter Bar & Rich Release Cards)
        if (showSourcesDrawer && selectedMedia != null) {
            SlideOverSourcesDrawer(
                title = "${selectedMedia!!.title} (${selectedMedia!!.year})",
                allCandidates = resolvedCandidates,
                isLoading = isResolvingSources,
                playbackPrefs = playbackPrefs,
                onSelectCandidate = { cand, queue ->
                    showSourcesDrawer = false
                    selectedMedia = null
                    launchCandidate(cand, queue)
                },
                onOpenVlc = { cand ->
                    SingletonPlayerManager.openInVlc(context, cand.url, cand.title)
                },
                onClose = { showSourcesDrawer = false }
            )
        }

        // Fullscreen Singleton Media3 Player Overlay
        activePlayback?.let { playback ->
            UnifiedPlayerOverlay(
                title = playback.title,
                streamUrl = playback.url,
                sourceLabel = playback.sourceLabel,
                headers = playback.headers,
                failoverQueue = playback.failoverQueue,
                onClose = { activePlayback = null }
            )
        }
    }
}

@Composable
private fun QrSetupDialog(
    activeProfile: UserProfile,
    onConfigPushed: (String) -> Unit,
    onDismiss: () -> Unit
) {
    val context = LocalContext.current
    var setupUrl by remember { mutableStateOf<String?>(null) }
    var qrBitmap by remember { mutableStateOf<Bitmap?>(null) }
    var serverError by remember { mutableStateOf<String?>(null) }
    var pushResult by remember { mutableStateOf<String?>(null) }

    val server = remember(activeProfile.id) {
        LocalQrSetupServer(context, activeProfile) { summary ->
            pushResult = summary
            onConfigPushed(summary)
        }
    }

    DisposableEffect(server) {
        val res = server.start()
        res.onSuccess { url ->
            setupUrl = url
            qrBitmap = LocalQrSetupServer.generateQrBitmap(url, 420)
        }.onFailure { err ->
            serverError = err.message ?: "Unable to start local QR setup server."
        }
        onDispose {
            server.stop()
        }
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Scan on Phone · Push to ${activeProfile.name}", fontWeight = FontWeight.Bold) },
        text = {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                qrBitmap?.let { bmp ->
                    Image(
                        bitmap = bmp.asImageBitmap(),
                        contentDescription = "FluxHub Setup QR Code",
                        modifier = Modifier
                            .size(210.dp)
                            .clip(RoundedCornerShape(14.dp))
                    )
                }
                setupUrl?.let { url ->
                    Text(url, color = FluxAccentCyan, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    Text("One-Time PIN: ${server.token}", color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                }
                Text(
                    text = "Connect your phone to the same Wi-Fi, scan the QR code, and paste your IPTV, Stremio, Debrid, or Media Server credentials.",
                    color = Color(0xFF94A3B8),
                    fontSize = 12.sp
                )
                pushResult?.let { summary ->
                    Text(summary, color = FluxReadyEmerald, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                }
                serverError?.let { err ->
                    Text(err, color = FluxLowCoral, fontSize = 12.sp)
                }
            }
        },
        confirmButton = {
            Button(onClick = onDismiss) { Text("Done") }
        }
    )
}

@Composable
private fun ProfileSwitcherDialog(
    profiles: List<UserProfile>,
    activeProfile: UserProfile,
    onSwitch: (String) -> Unit,
    onCreate: (String, Boolean) -> Unit,
    onRename: (String, String) -> Unit,
    onDelete: (String) -> Unit,
    onDismiss: () -> Unit
) {
    var newProfileName by remember { mutableStateOf("") }
    var newKidsMode by remember { mutableStateOf(false) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("FluxHub Profiles", fontWeight = FontWeight.Bold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                profiles.forEach { prof ->
                    val isCurrent = prof.id == activeProfile.id
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(if (isCurrent) FluxAccentCyan.copy(alpha = 0.2f) else Color(0x14FFFFFF))
                            .clickable { onSwitch(prof.id) }
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.AccountCircle,
                            contentDescription = null,
                            tint = Color(prof.avatarColor),
                            modifier = Modifier.size(26.dp)
                        )
                        Spacer(modifier = Modifier.width(10.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = if (isCurrent) "${prof.name} (Active)" else prof.name,
                                color = Color.White,
                                fontWeight = if (isCurrent) FontWeight.Bold else FontWeight.Medium,
                                fontSize = 14.sp
                            )
                            if (prof.isKidsMode) {
                                Text("Kids Mode", color = FluxReadyEmerald, fontSize = 11.sp)
                            }
                        }
                        if (prof.id != ProfileManager.DEFAULT_PROFILE_ID) {
                            IconButton(onClick = { onDelete(prof.id) }) {
                                Icon(Icons.Rounded.DeleteOutline, contentDescription = "Delete Profile", tint = FluxLowCoral)
                            }
                        }
                    }
                }

                HorizontalDivider(modifier = Modifier.padding(vertical = 4.dp))

                OutlinedTextField(
                    value = newProfileName,
                    onValueChange = { newProfileName = it },
                    label = { Text("New Profile Name") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(checked = newKidsMode, onCheckedChange = { newKidsMode = it })
                    Text("Kids Mode", fontSize = 13.sp)
                    Spacer(modifier = Modifier.weight(1f))
                    Button(
                        onClick = {
                            if (newProfileName.isNotBlank()) {
                                onCreate(newProfileName, newKidsMode)
                                newProfileName = ""
                                newKidsMode = false
                            }
                        }
                    ) {
                        Text("+ Add")
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) { Text("Close") }
        }
    )
}

@Composable
private fun FeaturedHeroBanner(
    item: MediaItem,
    onWatchNow: () -> Unit,
    onDetails: () -> Unit
) {
    GlassSurface(
        modifier = Modifier
            .fillMaxWidth()
            .height(270.dp),
        cornerRadius = 24.dp,
        elevated = true
    ) {
        Box(modifier = Modifier.fillMaxSize()) {
            if (!item.backdropUrl.isNullOrBlank()) {
                AsyncImage(
                    model = item.backdropUrl,
                    contentDescription = item.title,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize()
                )
            } else {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(
                            Brush.linearGradient(
                                colors = listOf(Color(0xFF1E293B), Color(0xFF090D16))
                            )
                        )
                )
            }

            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(
                        Brush.verticalGradient(
                            colors = listOf(
                                Color(0x22070A12),
                                Color(0x99070A12),
                                Color(0xEE070A12)
                            )
                        )
                    )
            )

            Column(
                modifier = Modifier
                    .align(Alignment.BottomStart)
                    .fillMaxWidth()
                    .padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Surface(
                    color = FluxReadyEmerald.copy(alpha = 0.22f),
                    shape = RoundedCornerShape(8.dp)
                ) {
                    Text(
                        text = "${item.qualityTier.badge} · ${item.resolutionLabel}",
                        color = FluxReadyEmerald,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
                    )
                }

                Text(
                    text = item.title,
                    color = Color.White,
                    fontSize = 24.sp,
                    fontWeight = FontWeight.ExtraBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )

                Text(
                    text = "${item.year} · ${item.genre} · ${item.runtimeMinutes}m",
                    color = Color(0xFFCBD5E1),
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Medium
                )

                Text(
                    text = item.synopsis,
                    color = Color(0xFFE2E8F0),
                    fontSize = 13.sp,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )

                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Button(
                        onClick = onWatchNow,
                        colors = ButtonDefaults.buttonColors(containerColor = Color.White)
                    ) {
                        Icon(Icons.Rounded.PlayArrow, contentDescription = null, tint = Color.Black)
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Watch Now", color = Color.Black, fontWeight = FontWeight.Bold)
                    }
                    OutlinedButton(onClick = onDetails) {
                        Icon(Icons.Rounded.Info, contentDescription = null, tint = Color.White, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Details", color = Color.White)
                    }
                }
            }
        }
    }
}

@Composable
private fun PosterRailSection(
    title: String,
    items: List<MediaItem>,
    requestInitialFocus: Boolean = false,
    onLeftAtStart: () -> Unit = {},
    onSelect: (MediaItem) -> Unit
) {
    val distinctItems = remember(items) { items.distinctBy { it.id } }
    val listState = androidx.compose.foundation.lazy.rememberLazyListState()
    val firstFocus = remember { FocusRequester() }

    LaunchedEffect(requestInitialFocus, distinctItems.firstOrNull()?.id) {
        if (requestInitialFocus && distinctItems.isNotEmpty()) {
            listState.scrollToItem(0)
            runCatching { firstFocus.requestFocus() }
        }
    }

    Column(
        verticalArrangement = Arrangement.spacedBy(10.dp),
        modifier = Modifier.padding(start = 16.dp, top = 12.dp)
    ) {
        Text(
            text = title,
            color = Color.White,
            fontWeight = FontWeight.Bold,
            fontSize = 16.sp,
            modifier = Modifier.padding(start = 4.dp)
        )
        LazyRow(
            state = listState,
            horizontalArrangement = Arrangement.spacedBy(14.dp),
            contentPadding = PaddingValues(horizontal = 4.dp)
        ) {
            items(distinctItems.size, key = { idx -> "${title}_${distinctItems[idx].id}" }) { idx ->
                val media = distinctItems[idx]
                BoundedPosterCard(
                    item = media,
                    modifier = if (idx == 0) {
                        Modifier
                            .then(if (requestInitialFocus) Modifier.focusRequester(firstFocus) else Modifier)
                            .onPreviewKeyEvent { ev ->
                                if (ev.type == KeyEventType.KeyDown && ev.key == Key.DirectionLeft) {
                                    onLeftAtStart()
                                    true
                                } else {
                                    false
                                }
                            }
                    } else {
                        Modifier
                    },
                    onClick = { onSelect(media) }
                )
            }
        }
    }
}

@Composable
private fun PosterCard(
    item: MediaItem,
    onClick: () -> Unit
) {
    var isFocused by remember { mutableStateOf(false) }
    val scale by animateFloatAsState(targetValue = if (isFocused) 1.06f else 1f, label = "PosterScale")
    val cardAlpha = if (item.qualityTier == QualityTier.LOW_QUALITY_CAM) 0.45f else 1f
    val badgeColor = when (item.qualityTier) {
        QualityTier.UHD_4K, QualityTier.BLURAY_REMUX, QualityTier.HD_1080P -> FluxReadyEmerald
        QualityTier.WEBRIP -> FluxWarnAmber
        QualityTier.LOW_QUALITY_CAM -> FluxLowCoral
        QualityTier.UNKNOWN -> FluxAccentCyan
    }

    Column(
        modifier = Modifier
            .width(138.dp)
            .scale(scale)
            .alpha(cardAlpha)
            .onFocusChanged { isFocused = it.isFocused }
            .focusable()
            .clickable { onClick() }
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(2f / 3f)
                .clip(RoundedCornerShape(16.dp))
                .background(
                    Brush.verticalGradient(
                        colors = listOf(Color(0xFF1E293B), Color(0xFF0F172A))
                    )
                )
                .border(
                    width = if (isFocused) 2.dp else 1.dp,
                    color = if (isFocused) FluxAccentCyan else Color(0x33FFFFFF),
                    shape = RoundedCornerShape(16.dp)
                ),
            contentAlignment = Alignment.Center
        ) {
            if (!item.posterUrl.isNullOrBlank()) {
                AsyncImage(
                    model = item.posterUrl,
                    contentDescription = item.title,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize()
                )
            } else {
                Icon(
                    imageVector = Icons.Rounded.Movie,
                    contentDescription = null,
                    tint = badgeColor,
                    modifier = Modifier.size(36.dp)
                )
            }
        }

        Spacer(modifier = Modifier.height(6.dp))

        Text(
            text = item.title,
            color = Color.White,
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )

        Text(
            text = "${item.year} · ${item.qualityTier.badge}",
            color = badgeColor,
            fontSize = 10.sp,
            fontWeight = FontWeight.Bold,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
    }
}

@Composable
private fun ProviderConfigDialog(
    profile: ProviderProfile,
    initialSecret: String,
    onDismiss: () -> Unit,
    onSave: (ProviderProfile, String) -> Unit
) {
    val scope = rememberCoroutineScope()
    var baseUrl by remember { mutableStateOf(profile.baseUrl) }
    var secret by remember { mutableStateOf(initialSecret) }
    var testStatus by remember { mutableStateOf<String?>(null) }
    var isTesting by remember { mutableStateOf(false) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Configure ${profile.name}", fontWeight = FontWeight.Bold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "Type: ${profile.type.displayName} (HTTPS-only; token encrypted in Android Keystore).",
                    fontSize = 12.sp,
                    color = Color(0xFF94A3B8)
                )
                OutlinedTextField(
                    value = baseUrl,
                    onValueChange = { baseUrl = it },
                    label = { Text("HTTPS Server / API URL") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                if (profile.type != ServerType.STREMIO_ADDON) {
                    OutlinedTextField(
                        value = secret,
                        onValueChange = { secret = it },
                        label = { Text("API Token / Key (or user:pass)") },
                        visualTransformation = PasswordVisualTransformation(),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
                Button(
                    onClick = {
                        isTesting = true
                        testStatus = null
                        scope.launch {
                            val res = ProfileProviderEngine.testConnection(
                                profile.copy(baseUrl = baseUrl.trim()),
                                secret.trim()
                            )
                            isTesting = false
                            testStatus = res.fold(
                                onSuccess = { it },
                                onFailure = { "Error: ${it.message}" }
                            )
                        }
                    },
                    enabled = !isTesting
                ) {
                    Text(if (isTesting) "Testing..." else "Test Connection")
                }
                testStatus?.let { status ->
                    Text(
                        text = status,
                        fontSize = 12.sp,
                        color = if (status.startsWith("Connected")) FluxReadyEmerald else FluxLowCoral
                    )
                }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    val cleanUrl = baseUrl.trim()
                    if (cleanUrl.startsWith("https://", ignoreCase = true)) {
                        onSave(profile.copy(baseUrl = cleanUrl, enabled = true, statusText = "Configured"), secret.trim())
                    } else {
                        testStatus = "HTTPS URL required."
                    }
                }
            ) {
                Text("Save")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}

@Composable
private fun AddStremioAddonDialog(
    onDismiss: () -> Unit,
    onAdd: (String, String) -> Unit
) {
    var name by remember { mutableStateOf("Stremio Add-on") }
    var manifestUrl by remember { mutableStateOf("https://") }
    var errorText by remember { mutableStateOf<String?>(null) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Add Stremio Add-on (manifest.json)", fontWeight = FontWeight.Bold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text("Add-on Name") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = manifestUrl,
                    onValueChange = { manifestUrl = it },
                    label = { Text("HTTPS manifest.json URL") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                errorText?.let { Text(it, color = FluxLowCoral, fontSize = 12.sp) }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    val trimmed = manifestUrl.trim()
                    if (!trimmed.startsWith("https://", ignoreCase = true)) {
                        errorText = "HTTPS URL is required."
                    } else {
                        onAdd(name.trim().ifBlank { "Stremio Add-on" }, trimmed)
                    }
                }
            ) {
                Text("Add Add-on")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}

@Composable
private fun AddIptvPlaylistDialog(
    onDismiss: () -> Unit,
    onImportM3u: (String) -> Unit,
    onImportXtream: (String, String, String) -> Unit
) {
    var useXtream by remember { mutableStateOf(false) }
    var m3uUrl by remember { mutableStateOf("http://") }
    var xtreamUrl by remember { mutableStateOf("http://") }
    var xtreamUser by remember { mutableStateOf("") }
    var xtreamPass by remember { mutableStateOf("") }
    var errorText by remember { mutableStateOf<String?>(null) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Import IPTV (M3U or Xtream Codes)", fontWeight = FontWeight.Bold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(selected = !useXtream, onClick = { useXtream = false }, label = { Text("M3U URL") })
                    FilterChip(selected = useXtream, onClick = { useXtream = true }, label = { Text("Xtream Codes") })
                }
                if (!useXtream) {
                    OutlinedTextField(
                        value = m3uUrl,
                        onValueChange = { m3uUrl = it },
                        label = { Text("M3U / M3U8 URL (http:// or https://)") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                } else {
                    OutlinedTextField(
                        value = xtreamUrl,
                        onValueChange = { xtreamUrl = it },
                        label = { Text("Xtream Server URL (http:// or https://)") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = xtreamUser,
                        onValueChange = { xtreamUser = it },
                        label = { Text("Username") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = xtreamPass,
                        onValueChange = { xtreamPass = it },
                        label = { Text("Password") },
                        visualTransformation = PasswordVisualTransformation(),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
                errorText?.let { Text(it, color = FluxLowCoral, fontSize = 12.sp) }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    if (!useXtream) {
                        val trimmed = m3uUrl.trim()
                        if (!trimmed.startsWith("http://", true) && !trimmed.startsWith("https://", true)) {
                            errorText = "Enter a valid http:// or https:// URL."
                        } else {
                            onImportM3u(trimmed)
                        }
                    } else {
                        val srv = xtreamUrl.trim()
                        if ((!srv.startsWith("http://", true) && !srv.startsWith("https://", true)) || xtreamUser.isBlank() || xtreamPass.isBlank()) {
                            errorText = "Enter server URL, username, and password."
                        } else {
                            onImportXtream(srv, xtreamUser.trim(), xtreamPass.trim())
                        }
                    }
                }
            ) {
                Text("Sync Channels")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}

@Composable
private fun TmdbKeyDialog(
    initialKey: String,
    onDismiss: () -> Unit,
    onSave: (String) -> Unit
) {
    var apiKey by remember { mutableStateOf(initialKey) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Optional TMDB API Key", fontWeight = FontWeight.Bold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Stored encrypted in CredentialVault for trending poster/backdrop enrichment.", fontSize = 12.sp, color = Color(0xFF94A3B8))
                OutlinedTextField(
                    value = apiKey,
                    onValueChange = { apiKey = it },
                    label = { Text("TMDB v3 API Key") },
                    visualTransformation = PasswordVisualTransformation(),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
            }
        },
        confirmButton = {
            Button(onClick = { onSave(apiKey) }) { Text("Save & Sync") }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}

@Composable
private fun TwoStepNavigationDrawer(
    selectedSection: NavSection,
    activeProfile: UserProfile,
    expanded: Boolean,
    railFocusRequester: FocusRequester,
    onRailFocusChanged: (Boolean) -> Unit,
    onExpandChange: (Boolean) -> Unit,
    onOpenProfileSwitcher: () -> Unit,
    onSelectSection: (NavSection) -> Unit
) {
    val drawerWidth by animateDpAsState(
        targetValue = if (expanded) 216.dp else 68.dp,
        label = "DrawerWidth"
    )

    GlassSurface(
        modifier = Modifier
            .width(drawerWidth)
            .fillMaxHeight()
            .padding(start = 8.dp, top = 8.dp, bottom = 8.dp, end = 4.dp)
            .onFocusChanged { focus -> onRailFocusChanged(focus.hasFocus) },
        cornerRadius = 20.dp,
        elevated = true
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(vertical = 10.dp, horizontal = 8.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            // Profile Switcher button at top-left of drawer
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(Color(0x1CFFFFFF))
                    .onFocusChanged { if (it.isFocused) onExpandChange(true) }
                    .focusable()
                    .clickable { onOpenProfileSwitcher() }
                    .padding(horizontal = 10.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = if (expanded) Arrangement.Start else Arrangement.Center
            ) {
                Icon(
                    imageVector = Icons.Rounded.AccountCircle,
                    contentDescription = "Switch Profile",
                    tint = Color(activeProfile.avatarColor),
                    modifier = Modifier.size(22.dp)
                )
                if (expanded) {
                    Spacer(modifier = Modifier.width(10.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = activeProfile.name,
                            color = Color.White,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            text = "Switch Profile",
                            color = FluxAccentCyan,
                            fontSize = 10.sp
                        )
                    }
                }
            }

            IconButton(
                onClick = { onExpandChange(!expanded) },
                modifier = Modifier
                    .align(if (expanded) Alignment.End else Alignment.CenterHorizontally)
                    .onFocusChanged { if (it.isFocused) onExpandChange(true) }
            ) {
                Icon(
                    imageVector = if (expanded) Icons.Rounded.ChevronLeft else Icons.Rounded.Menu,
                    contentDescription = if (expanded) "Collapse Navigation" else "Expand Navigation",
                    tint = FluxAccentCyan
                )
            }

            NavSection.entries.forEach { section ->
                val isSelected = section == selectedSection
                var isFocused by remember { mutableStateOf(false) }
                val focusModifier = if (isSelected) Modifier.focusRequester(railFocusRequester) else Modifier

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .then(focusModifier)
                        .clip(RoundedCornerShape(12.dp))
                        .background(
                            when {
                                isSelected -> FluxAccentCyan.copy(alpha = 0.22f)
                                isFocused -> Color(0x28FFFFFF)
                                else -> Color.Transparent
                            }
                        )
                        .border(
                            width = if (isFocused) 1.dp else 0.dp,
                            color = if (isFocused) FluxAccentCyan else Color.Transparent,
                            shape = RoundedCornerShape(12.dp)
                        )
                        .onFocusChanged { focus ->
                            isFocused = focus.isFocused
                            if (focus.isFocused) onExpandChange(true)
                        }
                        .focusable()
                        .clickable { onSelectSection(section) }
                        .padding(horizontal = 10.dp, vertical = 7.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = if (expanded) Arrangement.Start else Arrangement.Center
                ) {
                    NavSectionIcon(
                        section = section,
                        isActive = isSelected || isFocused
                    )
                    if (expanded) {
                        Spacer(modifier = Modifier.width(12.dp))
                        Text(
                            text = section.label,
                            color = if (isSelected) Color.White else Color(0xFFCBD5E1),
                            fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Medium,
                            fontSize = 13.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun NavSectionIcon(section: NavSection, isActive: Boolean) {
    when (section) {
        NavSection.EMBY -> {
            // Teal/green diamond-play icon
            Canvas(modifier = Modifier.size(20.dp)) {
                val w = size.width
                val h = size.height
                val diamond = Path().apply {
                    moveTo(w * 0.5f, 0f)
                    lineTo(w, h * 0.5f)
                    lineTo(w * 0.5f, h)
                    lineTo(0f, h * 0.5f)
                    close()
                }
                drawPath(diamond, color = Color(0xFF52B54B))
                val play = Path().apply {
                    moveTo(w * 0.40f, h * 0.30f)
                    lineTo(w * 0.70f, h * 0.50f)
                    lineTo(w * 0.40f, h * 0.70f)
                    close()
                }
                drawPath(play, color = Color.White)
            }
        }
        NavSection.JELLYFIN -> {
            // Purple/blue triangle prism icon
            Canvas(modifier = Modifier.size(20.dp)) {
                val w = size.width
                val h = size.height
                val outer = Path().apply {
                    moveTo(w * 0.5f, h * 0.06f)
                    lineTo(w * 0.94f, h * 0.88f)
                    lineTo(w * 0.06f, h * 0.88f)
                    close()
                }
                drawPath(
                    outer,
                    brush = Brush.linearGradient(listOf(Color(0xFFAA5CC3), Color(0xFF00A4DC)))
                )
                val inner = Path().apply {
                    moveTo(w * 0.5f, h * 0.38f)
                    lineTo(w * 0.68f, h * 0.72f)
                    lineTo(w * 0.32f, h * 0.72f)
                    close()
                }
                drawPath(inner, color = Color(0xFF070A12))
            }
        }
        NavSection.SILO -> {
            // Gold/amber chevron '>' icon
            Canvas(modifier = Modifier.size(20.dp)) {
                val w = size.width
                val h = size.height
                val chevron = Path().apply {
                    moveTo(w * 0.28f, h * 0.18f)
                    lineTo(w * 0.74f, h * 0.50f)
                    lineTo(w * 0.28f, h * 0.82f)
                }
                drawPath(
                    chevron,
                    color = Color(0xFFF59E0B),
                    style = Stroke(width = 5f, cap = StrokeCap.Round, join = StrokeJoin.Round)
                )
            }
        }
        else -> {
            val iconVector = when (section) {
                NavSection.HOME -> Icons.Rounded.Home
                NavSection.DISCOVER -> Icons.Rounded.Explore
                NavSection.SEARCH -> Icons.Rounded.Search
                NavSection.MOVIES -> Icons.Rounded.Movie
                NavSection.SERIES -> Icons.Rounded.Tv
                NavSection.IPTV_VOD -> Icons.Rounded.LiveTv
                NavSection.WEBDAV -> Icons.Rounded.CloudQueue
                NavSection.MY_LIST -> Icons.Rounded.Bookmark
                NavSection.MEDIA_HUB -> Icons.Rounded.Hub
                NavSection.SETTINGS -> Icons.Rounded.Settings
                else -> Icons.Rounded.Circle
            }
            Icon(
                imageVector = iconVector,
                contentDescription = section.label,
                tint = if (isActive) FluxAccentCyan else Color(0xFFCBD5E1),
                modifier = Modifier.size(20.dp)
            )
        }
    }
}

@Composable
private fun SideloadedModuleRow(
    module: SideloadedModuleInfo,
    onToggle: (Boolean) -> Unit,
    onRemove: () -> Unit
) {
    GlassSurface(modifier = Modifier.fillMaxWidth(), cornerRadius = 18.dp) {
        Row(
            modifier = Modifier.padding(14.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                imageVector = Icons.Rounded.Extension,
                contentDescription = null,
                tint = if (module.enabled) FluxReadyEmerald else Color(0xFF64748B)
            )
            Spacer(modifier = Modifier.width(12.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(module.displayName, color = Color.White, fontWeight = FontWeight.Bold)
                Text(
                    text = "${module.fileName} · Read-Only Sandboxed",
                    color = Color(0xFF94A3B8),
                    fontSize = 11.sp
                )
            }
            Switch(checked = module.enabled, onCheckedChange = onToggle)
            IconButton(onClick = onRemove) {
                Icon(Icons.Rounded.DeleteOutline, contentDescription = "Remove", tint = FluxLowCoral)
            }
        }
    }
}

@Composable
private fun IptvChannelRow(
    channel: LiveChannelEntity,
    onWatch: () -> Unit,
    onOpenVlc: () -> Unit
) {
    GlassSurface(modifier = Modifier.fillMaxWidth(), cornerRadius = 18.dp) {
        Row(
            modifier = Modifier.padding(14.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            if (!channel.logoUrl.isNullOrBlank()) {
                AsyncImage(
                    model = channel.logoUrl,
                    contentDescription = channel.channelName,
                    contentScale = ContentScale.Fit,
                    modifier = Modifier
                        .size(38.dp)
                        .clip(RoundedCornerShape(8.dp))
                )
            } else {
                Icon(
                    imageVector = Icons.Rounded.LiveTv,
                    contentDescription = null,
                    tint = if (channel.isDemo) FluxWarnAmber else FluxAccentCyan,
                    modifier = Modifier.size(32.dp)
                )
            }
            Spacer(modifier = Modifier.width(12.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(channel.channelName, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                Text(
                    "${channel.category} · ${channel.qualityLabel} · EPG: ${channel.epgId}",
                    color = Color(0xFF94A3B8),
                    fontSize = 11.sp
                )
            }
            if (channel.isDemo || channel.streamUrl.isBlank()) {
                FilledTonalButton(onClick = onWatch, contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)) {
                    Text("Configure", color = FluxWarnAmber, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                }
            } else {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    FilledTonalButton(onClick = onWatch, contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)) {
                        Text("Watch", color = FluxReadyEmerald, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                    }
                    OutlinedButton(onClick = onOpenVlc, contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)) {
                        Text("VLC", fontSize = 11.sp)
                    }
                }
            }
        }
    }
}

@Composable
private fun WebDavSyncDialog(
    activeProfileId: String,
    webDavSyncManager: WebDavSyncManager,
    onPulled: (Int) -> Unit,
    onPushed: () -> Unit,
    onDismiss: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var fileUrl by remember { mutableStateOf("") }
    var username by remember { mutableStateOf("") }
    var appPassword by remember { mutableStateOf("") }
    var isWorking by remember { mutableStateOf(false) }
    var statusMessage by remember { mutableStateOf<String?>(null) }
    var isError by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        val saved: WebDavConfig = ConfigStorage.readWebDavConfig(context)
        fileUrl = saved.url
        username = saved.username
        appPassword = saved.appPassword
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("WebDAV Config Sync", fontWeight = FontWeight.Bold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    text = "Persisted in Jetpack Preferences DataStore (survives Force Stop & Clear Cache).",
                    fontSize = 12.sp,
                    color = Color(0xFF94A3B8)
                )
                OutlinedTextField(
                    value = fileUrl,
                    onValueChange = { fileUrl = it },
                    label = { Text("WebDAV File URL (https://.../fluxhub_config.json)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = username,
                    onValueChange = { username = it },
                    label = { Text("Username") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = appPassword,
                    onValueChange = { appPassword = it },
                    label = { Text("App Password") },
                    visualTransformation = PasswordVisualTransformation(),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        onClick = {
                            isWorking = true
                            statusMessage = null
                            isError = false
                            scope.launch {
                                val res = webDavSyncManager.pullConfig(
                                    context = context,
                                    fileUrl = fileUrl,
                                    username = username,
                                    appPassword = appPassword,
                                    activeProfileId = activeProfileId
                                )
                                isWorking = false
                                res.onSuccess { count ->
                                    statusMessage = "Pulled & restored $count provider(s)."
                                    isError = false
                                    onPulled(count)
                                }.onFailure { err ->
                                    statusMessage = err.message ?: "WebDAV Pull failed."
                                    isError = true
                                }
                            }
                        },
                        enabled = !isWorking,
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("Sync Now (Pull)", fontSize = 12.sp)
                    }

                    FilledTonalButton(
                        onClick = {
                            isWorking = true
                            statusMessage = null
                            isError = false
                            scope.launch {
                                val res = webDavSyncManager.pushConfig(
                                    context = context,
                                    fileUrl = fileUrl,
                                    username = username,
                                    appPassword = appPassword,
                                    activeProfileId = activeProfileId
                                )
                                isWorking = false
                                res.onSuccess {
                                    statusMessage = "Backup pushed to WebDAV."
                                    isError = false
                                    onPushed()
                                }.onFailure { err ->
                                    statusMessage = err.message ?: "WebDAV Push failed."
                                    isError = true
                                }
                            }
                        },
                        enabled = !isWorking,
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("Backup to Cloud (Push)", fontSize = 12.sp)
                    }
                }

                statusMessage?.let { msg ->
                    Text(
                        text = msg,
                        color = if (isError) FluxLowCoral else FluxReadyEmerald,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) { Text("Close") }
        }
    )
}
