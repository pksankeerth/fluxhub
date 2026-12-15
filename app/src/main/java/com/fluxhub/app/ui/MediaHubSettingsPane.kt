package com.fluxhub.app.ui

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.fluxhub.app.data.FirebaseProfileSyncManager
import com.fluxhub.app.data.providers.*
import com.fluxhub.app.model.ProviderProfile
import com.fluxhub.app.model.ServerType
import com.fluxhub.app.model.UserProfile
import com.fluxhub.app.security.CredentialVault
import com.fluxhub.app.setup.LocalQrSetupServer
import com.fluxhub.app.ui.theme.*
import kotlinx.coroutines.launch

enum class HubSettingsCategory(val label: String, val icon: ImageVector) {
    BUILT_IN_52("Built-In Engine (52)", Icons.Rounded.Bolt),
    PHONE_QR("Phone QR Setup", Icons.Rounded.QrCode2),
    PROFILES_CLOUD("Profiles & Cloud Sync", Icons.Rounded.AccountCircle),
    DEBRID_USENET("Debrid & Usenet", Icons.Rounded.Key),
    EXTERNAL_ADDONS("External Add-ons", Icons.Rounded.Extension),
    PLUGIN_REPOS("Plugin Repos & .cs3", Icons.Rounded.FolderZip),
    SERVERS_IPTV("Media Servers & IPTV", Icons.Rounded.Dns),
    PLAYBACK_BEST("Playback & Play Best", Icons.Rounded.Tune),
    ABOUT_UPDATES("About & Updates", Icons.Rounded.Info)
}

/**
 * Apple TV+ / tvOS Two-Pane Master-Detail Layout for MediaHub & Settings:
 * - Left Master Category Rail (32% width)
 * - Right Detail & 2-Column Glass Tile Grid (68% width)
 */
@Composable
fun MediaHubSettingsPane(
    initialCategory: HubSettingsCategory = HubSettingsCategory.BUILT_IN_52,
    activeProfile: UserProfile,
    providers: List<ProviderProfile>,
    sideloadedModules: List<SideloadedModuleInfo>,
    playbackPrefs: PlaybackPreferences,
    syncManager: FirebaseProfileSyncManager,
    vault: CredentialVault,
    statusMessage: String?,
    onEditProvider: (ProviderProfile) -> Unit,
    onToggleProvider: (ProviderProfile, Boolean) -> Unit,
    onAddStremioAddon: () -> Unit,
    onAddIptv: () -> Unit,
    onOpenQrSetup: () -> Unit,
    onOpenWebDavSync: () -> Unit,
    onSideloadCs3: () -> Unit,
    onToggleCs3: (SideloadedModuleInfo, Boolean) -> Unit,
    onRemoveCs3: (SideloadedModuleInfo) -> Unit,
    onUpdatePlaybackPrefs: (PlaybackPreferences) -> Unit,
    onConnectionsChanged: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var selectedCategory by remember(initialCategory) { mutableStateOf(initialCategory) }

    var builtInEnabled by remember { mutableStateOf(BuiltInWaterfallCatalog.isEnabled(context)) }
    var remoteManifestUrl by remember { mutableStateOf(BuiltInWaterfallCatalog.getRemoteManifestUrl(context)) }
    val pluginRepoManager = remember { PluginRepoManager(context) }
    var pluginRepos by remember { mutableStateOf(pluginRepoManager.listRepos()) }
    var newRepoUrl by remember { mutableStateOf("https://") }
    var repoStatusMsg by remember { mutableStateOf<String?>(null) }

    // Token-only editor for Debrid & Usenet (never asks for a server URL)
    var tokenEditTarget by remember { mutableStateOf<ProviderProfile?>(null) }

    val miniQrBitmap = remember(activeProfile.id) {
        runCatching { LocalQrSetupServer.generateQrBitmap("fluxhub://setup?profile=${activeProfile.id}", 140) }.getOrNull()
    }

    Row(
        modifier = Modifier
            .fillMaxSize()
            .padding(bottom = 12.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        // Left Master Category Rail (32% width)
        GlassSurface(
            modifier = Modifier
                .weight(0.32f)
                .fillMaxHeight(),
            cornerRadius = 20.dp,
            elevated = true
        ) {
            LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(10.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                items(HubSettingsCategory.entries.size) { idx ->
                    val cat = HubSettingsCategory.entries[idx]
                    val selected = cat == selectedCategory
                    var focused by remember { mutableStateOf(false) }

                    val badge = when (cat) {
                        HubSettingsCategory.BUILT_IN_52 -> if (builtInEnabled) "52 ON" else "OFF"
                        HubSettingsCategory.DEBRID_USENET -> {
                            val activeCount = providers.count {
                                it.type in setOf(ServerType.REAL_DEBRID, ServerType.ALL_DEBRID, ServerType.TORBOX, ServerType.PREMIUMIZE, ServerType.EASYNEWS) &&
                                    !vault.readSecret(activeProfile.id, it.id).isNullOrBlank()
                            }
                            if (activeCount > 0) "$activeCount" else "Opt"
                        }
                        HubSettingsCategory.PLUGIN_REPOS -> "${sideloadedModules.size + pluginRepos.size}"
                        else -> null
                    }

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(
                                when {
                                    selected -> FluxAccentCyan.copy(alpha = 0.22f)
                                    focused -> Color(0x26FFFFFF)
                                    else -> Color.Transparent
                                }
                            )
                            .border(
                                width = if (focused) 1.5.dp else 0.dp,
                                color = if (focused) FluxAccentCyan else Color.Transparent,
                                shape = RoundedCornerShape(14.dp)
                            )
                            .onFocusChanged { focused = it.isFocused }
                            .focusable()
                            .clickable { selectedCategory = cat }
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            imageVector = cat.icon,
                            contentDescription = null,
                            tint = if (selected || focused) FluxAccentCyan else Color(0xFFCBD5E1),
                            modifier = Modifier.size(19.dp)
                        )
                        Spacer(modifier = Modifier.width(10.dp))
                        Text(
                            text = cat.label,
                            color = if (selected) Color.White else Color(0xFFCBD5E1),
                            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                            fontSize = 12.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f)
                        )
                        if (badge != null) {
                            Surface(
                                color = if (badge == "52 ON" || badge.toIntOrNull()?.let { it > 0 } == true) {
                                    FluxReadyEmerald.copy(alpha = 0.2f)
                                } else {
                                    Color(0x22FFFFFF)
                                },
                                shape = CircleShape
                            ) {
                                Text(
                                    text = badge,
                                    color = if (badge == "52 ON") FluxReadyEmerald else Color(0xFFCBD5E1),
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp)
                                )
                            }
                        }
                    }
                }
            }
        }

        // Right Detail & 2-Column Glass Tile Grid (68% width)
        Column(
            modifier = Modifier
                .weight(0.68f)
                .fillMaxHeight(),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            // Top Quick-Link Hero Banner
            GlassSurface(modifier = Modifier.fillMaxWidth(), cornerRadius = 20.dp, elevated = true) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    miniQrBitmap?.let { bmp ->
                        Image(
                            bitmap = bmp.asImageBitmap(),
                            contentDescription = "Quick QR Preview",
                            modifier = Modifier
                                .size(54.dp)
                                .clip(RoundedCornerShape(10.dp))
                        )
                        Spacer(modifier = Modifier.width(12.dp))
                    }
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Optional Pro Setup via Phone QR",
                            color = Color.White,
                            fontWeight = FontWeight.Bold,
                            fontSize = 15.sp
                        )
                        Text(
                            text = statusMessage ?: "52 Built-In Sources are active out-of-the-box. Scan to add optional Debrid, Stremio, or IPTV.",
                            color = if (statusMessage != null) FluxReadyEmerald else Color(0xFF94A3B8),
                            fontSize = 12.sp,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    Spacer(modifier = Modifier.width(10.dp))
                    Button(
                        onClick = onOpenQrSetup,
                        colors = ButtonDefaults.buttonColors(containerColor = FluxAccentCyan)
                    ) {
                        Text("Open QR Setup", color = Color.Black, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                    }
                }
            }

            // Category Detail Content
            when (selectedCategory) {
                HubSettingsCategory.BUILT_IN_52 -> {
                    GlassSurface(modifier = Modifier.fillMaxWidth(), cornerRadius = 18.dp) {
                        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = "FluxHub Built-In Engine (52 Sources Active)",
                                        color = Color.White,
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 16.sp
                                    )
                                    Text(
                                        text = "Zero setup required. Runs 52 pre-configured direct HTTP resolvers in parallel 8-source waves (2.0s timeout) whenever Pro sources return 0 streams.",
                                        color = Color(0xFF94A3B8),
                                        fontSize = 12.sp
                                    )
                                }
                                Switch(
                                    checked = builtInEnabled,
                                    onCheckedChange = {
                                        builtInEnabled = it
                                        BuiltInWaterfallCatalog.setEnabled(context, it)
                                    }
                                )
                            }
                            OutlinedTextField(
                                value = remoteManifestUrl,
                                onValueChange = {
                                    remoteManifestUrl = it
                                    BuiltInWaterfallCatalog.setRemoteManifestUrl(context, it)
                                },
                                label = { Text("Optional Remote Manifest Override URL (HTTPS)", fontSize = 12.sp) },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )
                        }
                    }
                }

                HubSettingsCategory.PHONE_QR -> {
                    GlassSurface(modifier = Modifier.fillMaxWidth(), cornerRadius = 18.dp) {
                        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text("Phone QR & WebDAV Sync", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 16.sp)
                            Text("Push optional API keys or playlists from your phone browser, or backup/restore via WebDAV.", color = Color(0xFF94A3B8), fontSize = 12.sp)
                            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                Button(onClick = onOpenQrSetup, colors = ButtonDefaults.buttonColors(containerColor = FluxAccentCyan)) {
                                    Text("Launch QR Server", color = Color.Black, fontWeight = FontWeight.Bold)
                                }
                                FilledTonalButton(onClick = onOpenWebDavSync) {
                                    Text("WebDAV Backup / Restore")
                                }
                            }
                        }
                    }
                }

                HubSettingsCategory.PROFILES_CLOUD -> {
                    val fbState by syncManager.firebaseUiState.collectAsState()
                    var fbEmail by remember { mutableStateOf(fbState.email) }
                    var fbPassword by remember { mutableStateOf("") }
                    var fbBusy by remember { mutableStateOf(false) }
                    var fbMsg by remember { mutableStateOf<String?>(null) }
                    var fbIsErr by remember { mutableStateOf(false) }
                    var showAdvancedBackup by remember { mutableStateOf(false) }

                    LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        item {
                            GlassSurface(modifier = Modifier.fillMaxWidth(), cornerRadius = 18.dp, elevated = true) {
                                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Icon(Icons.Rounded.CloudDone, contentDescription = null, tint = FluxAccentCyan)
                                        Spacer(modifier = Modifier.width(8.dp))
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text("Firebase Cloud Sync", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 16.sp)
                                            Text("Primary cloud sync · ${fbState.lastSyncLabel}", color = Color(0xFF94A3B8), fontSize = 11.sp)
                                        }
                                    }

                                    if (fbState.isSignedIn) {
                                        Text("Signed in: ${fbState.email}", color = FluxReadyEmerald, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            Button(
                                                onClick = {
                                                    fbBusy = true
                                                    scope.launch {
                                                        val res = syncManager.syncNowPull()
                                                        fbBusy = false
                                                        res.onSuccess {
                                                            fbMsg = it
                                                            fbIsErr = false
                                                            onConnectionsChanged()
                                                        }.onFailure {
                                                            fbMsg = it.message ?: "Pull failed"
                                                            fbIsErr = true
                                                        }
                                                    }
                                                },
                                                enabled = !fbBusy,
                                                colors = ButtonDefaults.buttonColors(containerColor = FluxAccentCyan)
                                            ) {
                                                Text("Sync Now (Pull)", color = Color.Black, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                                            }
                                            FilledTonalButton(
                                                onClick = {
                                                    fbBusy = true
                                                    scope.launch {
                                                        val res = syncManager.saveToFirebasePush()
                                                        fbBusy = false
                                                        res.onSuccess {
                                                            fbMsg = it
                                                            fbIsErr = false
                                                        }.onFailure {
                                                            fbMsg = it.message ?: "Push failed"
                                                            fbIsErr = true
                                                        }
                                                    }
                                                },
                                                enabled = !fbBusy
                                            ) {
                                                Text("Save to Firebase (Push)", fontSize = 12.sp)
                                            }
                                            OutlinedButton(
                                                onClick = {
                                                    syncManager.signOutFirebase()
                                                    fbMsg = "Signed out."
                                                    fbIsErr = false
                                                },
                                                enabled = !fbBusy
                                            ) {
                                                Text("Sign Out", fontSize = 12.sp)
                                            }
                                        }
                                    } else {
                                        OutlinedTextField(
                                            value = fbEmail,
                                            onValueChange = { fbEmail = it },
                                            label = { Text("Email", fontSize = 12.sp) },
                                            singleLine = true,
                                            modifier = Modifier.fillMaxWidth()
                                        )
                                        OutlinedTextField(
                                            value = fbPassword,
                                            onValueChange = { fbPassword = it },
                                            label = { Text("Password", fontSize = 12.sp) },
                                            visualTransformation = PasswordVisualTransformation(),
                                            singleLine = true,
                                            modifier = Modifier.fillMaxWidth()
                                        )
                                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            Button(
                                                onClick = {
                                                    fbBusy = true
                                                    scope.launch {
                                                        val res = syncManager.signInWithFirebase(fbEmail, fbPassword)
                                                        fbBusy = false
                                                        res.onSuccess {
                                                            fbPassword = ""
                                                            fbMsg = it
                                                            fbIsErr = false
                                                        }.onFailure {
                                                            fbMsg = it.message ?: "Sign in failed"
                                                            fbIsErr = true
                                                        }
                                                    }
                                                },
                                                enabled = !fbBusy,
                                                colors = ButtonDefaults.buttonColors(containerColor = FluxAccentCyan)
                                            ) {
                                                Text("Sign In", color = Color.Black, fontWeight = FontWeight.Bold)
                                            }
                                            FilledTonalButton(
                                                onClick = {
                                                    fbBusy = true
                                                    scope.launch {
                                                        val res = syncManager.createAccountWithFirebase(fbEmail, fbPassword)
                                                        fbBusy = false
                                                        res.onSuccess {
                                                            fbPassword = ""
                                                            fbMsg = it
                                                            fbIsErr = false
                                                        }.onFailure {
                                                            fbMsg = it.message ?: "Sign up failed"
                                                            fbIsErr = true
                                                        }
                                                    }
                                                },
                                                enabled = !fbBusy
                                            ) {
                                                Text("Create Account")
                                            }
                                        }
                                    }

                                    fbMsg?.let { msg ->
                                        Text(msg, color = if (fbIsErr) FluxLowCoral else FluxReadyEmerald, fontSize = 12.sp)
                                    }
                                }
                            }
                        }

                        item {
                            ProfilesPane(
                                profileManager = syncManager.profileManager,
                                onProfileChanged = onConnectionsChanged
                            )
                        }

                        item {
                            GlassSurface(modifier = Modifier.fillMaxWidth(), cornerRadius = 18.dp) {
                                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clickable { showAdvancedBackup = !showAdvancedBackup },
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Text(
                                            text = "Advanced / Self-Hosted Backup (WebDAV)",
                                            color = Color(0xFFCBD5E1),
                                            fontWeight = FontWeight.SemiBold,
                                            fontSize = 13.sp,
                                            modifier = Modifier.weight(1f)
                                        )
                                        Icon(
                                            imageVector = if (showAdvancedBackup) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                                            contentDescription = null,
                                            tint = FluxAccentCyan
                                        )
                                    }
                                    if (showAdvancedBackup) {
                                        Text(
                                            text = "Optional self-hosted fluxhub_config.json backup via WebDAV.",
                                            color = Color(0xFF94A3B8),
                                            fontSize = 12.sp
                                        )
                                        OutlinedButton(onClick = onOpenWebDavSync) {
                                            Text("Configure WebDAV Sync")
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                HubSettingsCategory.DEBRID_USENET -> {
                    val debridList = providers.filter {
                        it.type in setOf(
                            ServerType.REAL_DEBRID,
                            ServerType.ALL_DEBRID,
                            ServerType.TORBOX,
                            ServerType.PREMIUMIZE,
                            ServerType.EASYNEWS
                        )
                    }
                    LazyVerticalGrid(
                        columns = GridCells.Fixed(2),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        items(debridList, key = { it.id }) { prof ->
                            val hasToken = !vault.readSecret(activeProfile.id, prof.id).isNullOrBlank()
                            GlassServiceTile(
                                title = prof.name,
                                subtitle = if (hasToken) "Token: ••••••••" else "API Token Only",
                                isActive = hasToken && prof.enabled,
                                onClick = { tokenEditTarget = prof }
                            )
                        }
                    }
                }

                HubSettingsCategory.EXTERNAL_ADDONS -> {
                    val addons = providers.filter { it.type == ServerType.STREMIO_ADDON }
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Button(onClick = onAddStremioAddon, colors = ButtonDefaults.buttonColors(containerColor = FluxAccentCyan)) {
                            Icon(Icons.Rounded.Add, contentDescription = null, tint = Color.Black)
                            Spacer(modifier = Modifier.width(6.dp))
                            Text("+ Add manifest.json Add-on", color = Color.Black, fontWeight = FontWeight.Bold)
                        }
                        LazyVerticalGrid(
                            columns = GridCells.Fixed(2),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            items(addons, key = { it.id }) { prof ->
                                GlassServiceTile(
                                    title = prof.name,
                                    subtitle = prof.baseUrl,
                                    isActive = prof.enabled,
                                    onClick = { onEditProvider(prof) }
                                )
                            }
                        }
                    }
                }

                HubSettingsCategory.PLUGIN_REPOS -> {
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        item {
                            GlassSurface(modifier = Modifier.fillMaxWidth(), cornerRadius = 18.dp) {
                                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Text("Plugin Repositories & .cs3 Modules", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        OutlinedTextField(
                                            value = newRepoUrl,
                                            onValueChange = { newRepoUrl = it },
                                            label = { Text("Repository JSON URL (HTTPS)", fontSize = 12.sp) },
                                            singleLine = true,
                                            modifier = Modifier.weight(1f)
                                        )
                                        Button(
                                            onClick = {
                                                scope.launch {
                                                    val res = pluginRepoManager.addAndSyncRepo(newRepoUrl)
                                                    pluginRepos = pluginRepoManager.listRepos()
                                                    repoStatusMsg = res.fold(
                                                        onSuccess = { "Synced ${it.name} (${it.discoveredPlugins.size} plugins)" },
                                                        onFailure = { "Repo error: ${it.message}" }
                                                    )
                                                }
                                            }
                                        ) { Text("Sync Repo") }
                                        OutlinedButton(onClick = onSideloadCs3) {
                                            Text("Sideload .cs3")
                                        }
                                    }
                                    repoStatusMsg?.let { Text(it, color = FluxAccentCyan, fontSize = 12.sp) }
                                }
                            }
                        }
                        items(pluginRepos.size) { idx ->
                            val repoEntry = pluginRepos[idx]
                            GlassSurface(modifier = Modifier.fillMaxWidth(), cornerRadius = 16.dp) {
                                Row(modifier = Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(repoEntry.name, color = Color.White, fontWeight = FontWeight.Bold)
                                        Text("${repoEntry.discoveredPlugins.size} plugins · ${repoEntry.url}", color = Color(0xFF94A3B8), fontSize = 11.sp)
                                    }
                                    IconButton(onClick = {
                                        pluginRepoManager.removeRepo(repoEntry.url)
                                        pluginRepos = pluginRepoManager.listRepos()
                                    }) {
                                        Icon(Icons.Rounded.DeleteOutline, contentDescription = "Remove Repo", tint = FluxLowCoral)
                                    }
                                }
                            }
                        }
                        items(sideloadedModules.size) { idx ->
                            val mod = sideloadedModules[idx]
                            GlassSurface(modifier = Modifier.fillMaxWidth(), cornerRadius = 16.dp) {
                                Row(modifier = Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(mod.displayName, color = Color.White, fontWeight = FontWeight.Bold)
                                        Text("${mod.fileName} · Sandboxed Read-Only", color = Color(0xFF94A3B8), fontSize = 11.sp)
                                    }
                                    Switch(checked = mod.enabled, onCheckedChange = { onToggleCs3(mod, it) })
                                    IconButton(onClick = { onRemoveCs3(mod) }) {
                                        Icon(Icons.Rounded.DeleteOutline, contentDescription = "Remove", tint = FluxLowCoral)
                                    }
                                }
                            }
                        }
                    }
                }

                HubSettingsCategory.SERVERS_IPTV -> {
                    var serverModalTarget by remember { mutableStateOf<ServerType?>(null) }
                    val webDavProf = providers.firstOrNull { it.type == ServerType.WEBDAV }

                    LazyColumn(
                        verticalArrangement = Arrangement.spacedBy(14.dp),
                        contentPadding = PaddingValues(bottom = 16.dp)
                    ) {
                        item {
                            BringYourOwnLibraryHero(
                                providers = providers,
                                onSelectServerType = { serverModalTarget = it }
                            )
                        }
                        item {
                            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                                if (webDavProf != null) {
                                    val isConfigured = !webDavProf.baseUrl.contains(".example.internal", true)
                                    Box(modifier = Modifier.weight(1f)) {
                                        GlassServiceTile(
                                            title = webDavProf.name,
                                            subtitle = if (isConfigured) webDavProf.baseUrl else "WebDAV Media Share",
                                            isActive = isConfigured && webDavProf.enabled,
                                            onClick = { onEditProvider(webDavProf) }
                                        )
                                    }
                                }
                                Box(modifier = Modifier.weight(1f)) {
                                    GlassServiceTile(
                                        title = "IPTV M3U / Xtream",
                                        subtitle = "Import Live & VOD Playlists",
                                        isActive = false,
                                        onClick = onAddIptv
                                    )
                                }
                            }
                        }
                    }

                    serverModalTarget?.let { target ->
                        ServerLoginModal(
                            serverType = target,
                            existingProfile = providers.firstOrNull { it.type == target },
                            activeProfileId = activeProfile.id,
                            vault = vault,
                            syncManager = syncManager,
                            onDismiss = { serverModalTarget = null },
                            onConnected = {
                                serverModalTarget = null
                                onConnectionsChanged()
                            }
                        )
                    }
                }

                HubSettingsCategory.PLAYBACK_BEST -> {
                    GlassSurface(modifier = Modifier.fillMaxWidth(), cornerRadius = 18.dp) {
                        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Text("Playback & Play Best Preferences", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 16.sp)
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                listOf("4K", "1080p", "720p").forEach { cap ->
                                    FilterChip(
                                        selected = playbackPrefs.maxQualityCap == cap,
                                        onClick = { onUpdatePlaybackPrefs(playbackPrefs.copy(maxQualityCap = cap)) },
                                        label = { Text("Max: $cap") }
                                    )
                                }
                            }
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text("Allow Remux files > 30 GB", color = Color.White, modifier = Modifier.weight(1f))
                                Switch(
                                    checked = playbackPrefs.allowRemuxOver30Gb,
                                    onCheckedChange = { onUpdatePlaybackPrefs(playbackPrefs.copy(allowRemuxOver30Gb = it)) }
                                )
                            }
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text("Use Local HTTP Torrent Proxy (No Debrid)", color = Color.White, modifier = Modifier.weight(1f))
                                Switch(
                                    checked = playbackPrefs.allowLocalTorrentProxy,
                                    onCheckedChange = { onUpdatePlaybackPrefs(playbackPrefs.copy(allowLocalTorrentProxy = it)) }
                                )
                            }
                            if (playbackPrefs.allowLocalTorrentProxy) {
                                OutlinedTextField(
                                    value = playbackPrefs.torrentProxyUrl,
                                    onValueChange = { onUpdatePlaybackPrefs(playbackPrefs.copy(torrentProxyUrl = it)) },
                                    label = { Text("Torrent Proxy URL (e.g. http://192.168.1.50:8090)") },
                                    singleLine = true,
                                    modifier = Modifier.fillMaxWidth()
                                )
                            }
                        }
                    }
                }

                HubSettingsCategory.ABOUT_UPDATES -> {
                    LazyColumn {
                        item {
                            SettingsAboutPane(
                                profileManager = syncManager.profileManager,
                                cloudSyncService = syncManager.cloudSync,
                                activeProfileId = activeProfile.id,
                                onConnectionsSynced = onConnectionsChanged
                            )
                        }
                    }
                }
            }
        }
    }

    // Single-field API Token Dialog for Debrid & Usenet (never asks for a server URL)
    tokenEditTarget?.let { target ->
        var tokenText by remember(target.id) { mutableStateOf(vault.readSecret(activeProfile.id, target.id).orEmpty()) }
        var testMsg by remember { mutableStateOf<String?>(null) }
        var testing by remember { mutableStateOf(false) }

        AlertDialog(
            onDismissRequest = { tokenEditTarget = null },
            title = { Text("${target.name} · API Token", fontWeight = FontWeight.Bold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Endpoint: ${target.baseUrl} (automatic HTTPS)", fontSize = 11.sp, color = Color(0xFF94A3B8))
                    OutlinedTextField(
                        value = tokenText,
                        onValueChange = { tokenText = it },
                        label = { Text("API Token / Key") },
                        visualTransformation = PasswordVisualTransformation(),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(
                            onClick = {
                                testing = true
                                scope.launch {
                                    val res = ProfileProviderEngine.testConnection(target, tokenText.trim())
                                    testing = false
                                    testMsg = res.fold(onSuccess = { it }, onFailure = { "Error: ${it.message}" })
                                }
                            },
                            enabled = !testing
                        ) {
                            Text(if (testing) "Checking..." else "Verify Key")
                        }
                        OutlinedButton(onClick = {
                            tokenEditTarget = null
                            onOpenQrSetup()
                        }) {
                            Text("Paste via Phone QR")
                        }
                    }
                    testMsg?.let { Text(it, color = if (it.startsWith("Connected")) FluxReadyEmerald else FluxLowCoral, fontSize = 12.sp) }
                }
            },
            confirmButton = {
                Button(onClick = {
                    if (tokenText.isNotBlank()) {
                        vault.saveSecret(activeProfile.id, target.id, tokenText.trim())
                        onToggleProvider(target, true)
                    } else {
                        vault.deleteSecret(activeProfile.id, target.id)
                        onToggleProvider(target, false)
                    }
                    tokenEditTarget = null
                    onConnectionsChanged()
                }) { Text("Save") }
            },
            dismissButton = {
                TextButton(onClick = { tokenEditTarget = null }) { Text("Cancel") }
            }
        )
    }
}

@Composable
private fun GlassServiceTile(
    title: String,
    subtitle: String,
    isActive: Boolean,
    onClick: () -> Unit
) {
    var focused by remember { mutableStateOf(false) }
    val scale by animateFloatAsState(targetValue = if (focused) 1.04f else 1f, label = "TileScale")

    GlassSurface(
        modifier = Modifier
            .fillMaxWidth()
            .height(96.dp)
            .scale(scale)
            .border(
                width = if (focused) 1.5.dp else 0.dp,
                color = if (focused) FluxAccentCyan else Color.Transparent,
                shape = RoundedCornerShape(16.dp)
            )
            .onFocusChanged { focused = it.isFocused }
            .focusable()
            .clickable { onClick() },
        cornerRadius = 16.dp
    ) {
        Row(
            modifier = Modifier
                .fillMaxSize()
                .padding(14.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(
                modifier = Modifier
                    .size(40.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(if (isActive) FluxReadyEmerald.copy(alpha = 0.18f) else Color(0x1EFFFFFF)),
                contentAlignment = Alignment.Center
            ) {
                Text(
                    text = title.take(2).uppercase(),
                    color = if (isActive) FluxReadyEmerald else FluxAccentCyan,
                    fontWeight = FontWeight.ExtraBold,
                    fontSize = 13.sp
                )
            }
            Spacer(modifier = Modifier.width(12.dp))
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(title, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(subtitle, color = Color(0xFF94A3B8), fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(
                    text = if (isActive) "● Active" else "○ Optional",
                    color = if (isActive) FluxReadyEmerald else Color(0xFF64748B),
                    fontSize = 10.sp,
                    fontWeight = FontWeight.Bold
                )
            }
        }
    }
}
