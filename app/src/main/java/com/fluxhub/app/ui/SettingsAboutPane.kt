package com.fluxhub.app.ui

import android.content.Context
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.fluxhub.app.BuildConfig
import com.fluxhub.app.R
import com.fluxhub.app.data.FirebaseCloudSyncService
import com.fluxhub.app.data.ProfileManager
import com.fluxhub.app.model.AppReleaseInfo
import com.fluxhub.app.ui.theme.*
import com.fluxhub.app.update.OtaUpdateManager
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
fun SettingsAboutPane(
    profileManager: ProfileManager? = null,
    onOpenProfileSwitcher: (() -> Unit)? = null,
    cloudSyncService: FirebaseCloudSyncService? = null,
    activeProfileId: String = "default",
    onConnectionsSynced: (() -> Unit)? = null
) {
    val context = LocalContext.current
    val resolvedProfileManager = profileManager ?: remember { ProfileManager(context) }
    val resolvedCloudSync = cloudSyncService ?: remember { FirebaseCloudSyncService(context) }
    val activeProfile by resolvedProfileManager.activeProfile.collectAsState()
    val cloudState by resolvedCloudSync.state.collectAsState()
    val prefs = remember { context.getSharedPreferences("fluxhub_settings", Context.MODE_PRIVATE) }
    val updater = remember { OtaUpdateManager(context) }
    val scope = rememberCoroutineScope()

    var repoSlug by remember {
        mutableStateOf(
            prefs.getString("github_repo_slug", OtaUpdateManager.DEFAULT_REPO_SLUG)
                ?: OtaUpdateManager.DEFAULT_REPO_SLUG
        )
    }
    var isChecking by remember { mutableStateOf(false) }
    var isDownloading by remember { mutableStateOf(false) }
    var downloadProgress by remember { mutableFloatStateOf(0f) }
    var releaseInfo by remember { mutableStateOf<AppReleaseInfo?>(null) }
    var statusMessage by remember { mutableStateOf<String?>(null) }
    var errorMessage by remember { mutableStateOf<String?>(null) }

    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        // 1. About FluxHub Header Card
        GlassSurface(modifier = Modifier.fillMaxWidth(), cornerRadius = 20.dp, elevated = true) {
            Column(modifier = Modifier.padding(16.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Image(
                        painter = painterResource(id = R.drawable.ic_launcher_concept5),
                        contentDescription = "FluxHub Concept 5 Logo",
                        modifier = Modifier
                            .size(48.dp)
                            .clip(RoundedCornerShape(14.dp))
                    )
                    Spacer(modifier = Modifier.width(12.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "About FluxHub",
                            color = Color.White,
                            fontSize = 18.sp,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = "Version ${BuildConfig.VERSION_NAME} (Build ${BuildConfig.VERSION_CODE})",
                            color = FluxAccentCyan,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                    Surface(
                        color = FluxReadyEmerald.copy(alpha = 0.18f),
                        shape = CircleShape
                    ) {
                        Text(
                            text = "100% AD-FREE",
                            color = FluxReadyEmerald,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
                        )
                    }
                }

                Spacer(modifier = Modifier.height(12.dp))

                Text(
                    text = "What is FluxHub?",
                    color = Color.White,
                    fontWeight = FontWeight.Bold,
                    fontSize = 14.sp
                )
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = "FluxHub is a unified, single-pane entertainment and media discovery hub that brings your personal media servers (Jellyfin, Emby, Silo, WebDAV), authorized debrid/add-on sources, live IPTV, SportsHub, and official YouTube together inside one Apple TV+ inspired translucent glass interface.",
                    color = Color(0xFFCBD5E1),
                    fontSize = 13.sp,
                    lineHeight = 18.sp
                )
            }
        }

        // 1.5 Active Profile Card
        GlassSurface(modifier = Modifier.fillMaxWidth(), cornerRadius = 20.dp) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(16.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(Icons.Rounded.AccountCircle, contentDescription = null, tint = Color(activeProfile.avatarColor), modifier = Modifier.size(32.dp))
                Spacer(modifier = Modifier.width(12.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text("Active Profile: ${activeProfile.name}", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    Text(
                        text = if (activeProfile.isKidsMode) "Kids Mode · Filtered" else "Standard Profile · Scoped Vault & IPTV",
                        color = Color(0xFF94A3B8),
                        fontSize = 12.sp
                    )
                }
                if (onOpenProfileSwitcher != null) {
                    FilledTonalButton(onClick = onOpenProfileSwitcher) {
                        Text("Switch / Manage")
                    }
                }
            }
        }

        // 1.6 Cloud Sync (Firebase: my-streaming-apps-cloud)
        CloudSyncSettingsCard(
            cloudSyncService = resolvedCloudSync,
            cloudState = cloudState,
            activeProfileId = activeProfileId,
            onConnectionsSynced = onConnectionsSynced
        )

        // 2. Core USPs Card
        GlassSurface(modifier = Modifier.fillMaxWidth(), cornerRadius = 20.dp) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "Why FluxHub · Core USPs",
                    color = Color.White,
                    fontWeight = FontWeight.Bold,
                    fontSize = 15.sp
                )

                UspRow(
                    icon = Icons.Rounded.Verified,
                    title = "Watchability & Quality Engine",
                    description = "Tells you whether a title is truly ready to watch before you click—highlighting 4K UHD & Blu-ray Remux releases with file sizes and dimming low-quality CAM/TS captures."
                )
                UspRow(
                    icon = Icons.Rounded.Hub,
                    title = "Search Once · Source Engine Auto-Discovery",
                    description = "Checks Jellyfin, Emby, Silo, WebDAV, and your connected API providers simultaneously, automatically finding playable streams even when a collection item is missing locally."
                )
                UspRow(
                    icon = Icons.Rounded.AutoAwesome,
                    title = "One Pane · Specular Glass Experience",
                    description = "No fragmented apps or cluttered menus—Movies, Series, Live SportsHub, IPTV, and My List live in one cohesive, hardware-friendly glass UI."
                )
                UspRow(
                    icon = Icons.Rounded.Lock,
                    title = "Ad-Free & Encrypted by Design",
                    description = "Zero in-app ads across every screen, HTTPS-only connections, and local Android Keystore AES-GCM encryption for all server tokens and credentials."
                )
            }
        }

        // 3. In-App Software Update & One-Tap Installer Card
        GlassSurface(modifier = Modifier.fillMaxWidth(), cornerRadius = 20.dp, elevated = true) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Rounded.SystemUpdate, contentDescription = null, tint = FluxAccentCyan)
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = "App Updates & Direct Installer",
                        color = Color.White,
                        fontWeight = FontWeight.Bold,
                        fontSize = 15.sp
                    )
                }

                Text(
                    text = "Check GitHub Releases for the latest FluxHub build and download + install the updated APK directly on your phone, tablet, or TV.",
                    color = Color(0xFF94A3B8),
                    fontSize = 12.sp
                )

                OutlinedTextField(
                    value = repoSlug,
                    onValueChange = {
                        repoSlug = it
                        prefs.edit().putString("github_repo_slug", it.trim()).apply()
                    },
                    label = { Text("GitHub Release Repository (owner/repo)", fontSize = 12.sp) },
                    singleLine = true,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                )

                Button(
                    onClick = {
                        errorMessage = null
                        statusMessage = null
                        isChecking = true
                        scope.launch {
                            val res = updater.checkLatestGitHubRelease(repoSlug)
                            isChecking = false
                            res.onSuccess { info ->
                                releaseInfo = info
                                statusMessage = if (info.isUpdateAvailable) {
                                    "New version available: v${info.latestVersion} (Current: v${BuildConfig.VERSION_NAME})"
                                } else {
                                    "You are up to date (Latest release: v${info.latestVersion})."
                                }
                            }.onFailure { err ->
                                errorMessage = err.message ?: "Unable to check for updates."
                            }
                        }
                    },
                    enabled = !isChecking && !isDownloading,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(Icons.Rounded.Refresh, contentDescription = null)
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(if (isChecking) "Checking GitHub Releases..." else "Check for Updates")
                }

                releaseInfo?.let { info ->
                    Surface(
                        color = if (info.isUpdateAvailable) FluxReadyEmerald.copy(alpha = 0.14f) else Color(0x1AFFFFFF),
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(
                                text = if (info.isUpdateAvailable) {
                                    "Update Ready · FluxHub v${info.latestVersion}"
                                } else {
                                    "Latest Release · FluxHub v${info.latestVersion}"
                                },
                                color = if (info.isUpdateAvailable) FluxReadyEmerald else Color.White,
                                fontWeight = FontWeight.Bold,
                                fontSize = 14.sp
                            )

                            if (isDownloading) {
                                LinearProgressIndicator(
                                    progress = { downloadProgress },
                                    modifier = Modifier.fillMaxWidth()
                                )
                                Text(
                                    text = "Downloading APK... ${(downloadProgress * 100).toInt()}%",
                                    color = FluxAccentCyan,
                                    fontSize = 12.sp
                                )
                            }

                            Button(
                                onClick = {
                                    errorMessage = null
                                    isDownloading = true
                                    downloadProgress = 0f
                                    scope.launch {
                                        val dlResult = updater.downloadApk(info.apkDownloadUrl) { prog ->
                                            downloadProgress = prog
                                        }
                                        isDownloading = false
                                        dlResult.onSuccess { apkFile ->
                                            statusMessage = "Download complete. Launching Android installer..."
                                            updater.promptInstallApk(apkFile)
                                        }.onFailure { err ->
                                            errorMessage = "Download failed: ${err.message}"
                                        }
                                    }
                                },
                                enabled = !isDownloading,
                                colors = ButtonDefaults.buttonColors(containerColor = FluxReadyEmerald),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Icon(Icons.Rounded.Download, contentDescription = null, tint = Color.Black)
                                Spacer(modifier = Modifier.width(8.dp))
                                Text(
                                    text = if (info.isUpdateAvailable) {
                                        "Download & Install v${info.latestVersion}"
                                    } else {
                                        "Reinstall / Download v${info.latestVersion} APK"
                                    },
                                    color = Color.Black,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                        }
                    }
                }

                statusMessage?.let {
                    Text(text = it, color = FluxReadyEmerald, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                }
                errorMessage?.let {
                    Text(text = it, color = FluxLowCoral, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                }
            }
        }
    }
}

@Composable
private fun UspRow(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    title: String,
    description: String
) {
    Row(verticalAlignment = Alignment.Top) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = FluxAccentCyan,
            modifier = Modifier
                .size(20.dp)
                .padding(top = 2.dp)
        )
        Spacer(modifier = Modifier.width(10.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(text = title, color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
            Text(text = description, color = Color(0xFF94A3B8), fontSize = 12.sp, lineHeight = 16.sp)
        }
    }
}

@Composable
private fun CloudSyncSettingsCard(
    cloudSyncService: FirebaseCloudSyncService,
    cloudState: com.fluxhub.app.data.CloudSyncState,
    activeProfileId: String,
    onConnectionsSynced: (() -> Unit)?
) {
    val scope = rememberCoroutineScope()
    var email by remember { mutableStateOf(cloudState.email) }
    var password by remember { mutableStateOf("") }
    var webApiKey by remember { mutableStateOf(cloudState.apiKey) }
    var isWorking by remember { mutableStateOf(false) }
    var statusMessage by remember { mutableStateOf<String?>(null) }
    var errorMessage by remember { mutableStateOf<String?>(null) }

    GlassSurface(modifier = Modifier.fillMaxWidth(), cornerRadius = 20.dp, elevated = true) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Rounded.CloudDone, contentDescription = null, tint = FluxAccentCyan)
                Spacer(modifier = Modifier.width(8.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "Cloud Sync (Firebase)",
                        color = Color.White,
                        fontWeight = FontWeight.Bold,
                        fontSize = 15.sp
                    )
                    Text(
                        text = "Shared Vault: ${FirebaseCloudSyncService.FIREBASE_PROJECT_ID}",
                        color = Color(0xFF94A3B8),
                        fontSize = 11.sp
                    )
                }
            }

            if (cloudState.isSignedIn) {
                val formattedSync = if (cloudState.lastSyncedAtMs > 0L) {
                    SimpleDateFormat("MMM dd, HH:mm", Locale.getDefault()).format(Date(cloudState.lastSyncedAtMs))
                } else {
                    "Not synced yet"
                }

                Text(
                    text = "Signed in: ${cloudState.email}" +
                        if (cloudState.displayName.isNotBlank()) " (${cloudState.displayName})" else "",
                    color = FluxReadyEmerald,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold
                )
                Text(
                    text = "Last synced: $formattedSync",
                    color = Color(0xFFCBD5E1),
                    fontSize = 12.sp
                )

                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Button(
                        onClick = {
                            isWorking = true
                            errorMessage = null
                            statusMessage = null
                            scope.launch {
                                val res = cloudSyncService.syncNow(activeProfileId)
                                isWorking = false
                                res.onSuccess { msg ->
                                    statusMessage = msg
                                    onConnectionsSynced?.invoke()
                                }.onFailure { err ->
                                    errorMessage = err.message ?: "Sync failed."
                                }
                            }
                        },
                        enabled = !isWorking,
                        colors = ButtonDefaults.buttonColors(containerColor = FluxAccentCyan),
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(Icons.Rounded.Sync, contentDescription = null, tint = Color.Black, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(if (isWorking) "Syncing..." else "Sync Now", color = Color.Black, fontWeight = FontWeight.Bold)
                    }

                    OutlinedButton(
                        onClick = {
                            cloudSyncService.signOut()
                            statusMessage = "Signed out. Cached local connections preserved."
                            errorMessage = null
                        },
                        enabled = !isWorking,
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("Sign Out")
                    }
                }
            } else {
                OutlinedTextField(
                    value = webApiKey,
                    onValueChange = { webApiKey = it },
                    label = { Text("Firebase Web API Key (my-streaming-apps-cloud)", fontSize = 12.sp) },
                    singleLine = true,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = email,
                    onValueChange = { email = it },
                    label = { Text("Email", fontSize = 12.sp) },
                    singleLine = true,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = password,
                    onValueChange = { password = it },
                    label = { Text("Password", fontSize = 12.sp) },
                    visualTransformation = PasswordVisualTransformation(),
                    singleLine = true,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                )

                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Button(
                        onClick = {
                            isWorking = true
                            errorMessage = null
                            statusMessage = null
                            scope.launch {
                                val res = cloudSyncService.signInWithEmailAndPassword(
                                    email = email,
                                    password = password,
                                    webApiKey = webApiKey,
                                    activeProfileId = activeProfileId
                                )
                                isWorking = false
                                res.onSuccess {
                                    password = ""
                                    statusMessage = "Signed in & synced with shared vault."
                                    onConnectionsSynced?.invoke()
                                }.onFailure { err ->
                                    errorMessage = err.message ?: "Sign in failed."
                                }
                            }
                        },
                        enabled = !isWorking,
                        colors = ButtonDefaults.buttonColors(containerColor = FluxAccentCyan),
                        modifier = Modifier.weight(1f)
                    ) {
                        Text(if (isWorking) "Signing In..." else "Sign In", color = Color.Black, fontWeight = FontWeight.Bold)
                    }

                    FilledTonalButton(
                        onClick = {
                            isWorking = true
                            errorMessage = null
                            statusMessage = null
                            scope.launch {
                                val res = cloudSyncService.createUserWithEmailAndPassword(
                                    email = email,
                                    password = password,
                                    webApiKey = webApiKey,
                                    activeProfileId = activeProfileId
                                )
                                isWorking = false
                                res.onSuccess {
                                    password = ""
                                    statusMessage = "Account created & synced."
                                    onConnectionsSynced?.invoke()
                                }.onFailure { err ->
                                    errorMessage = err.message ?: "Account creation failed."
                                }
                            }
                        },
                        enabled = !isWorking,
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("Create Account")
                    }
                }
            }

            statusMessage?.let {
                Text(text = it, color = FluxReadyEmerald, fontSize = 12.sp, fontWeight = FontWeight.Medium)
            }
            errorMessage?.let {
                Text(text = it, color = FluxLowCoral, fontSize = 12.sp, fontWeight = FontWeight.Medium)
            }
        }
    }
}
