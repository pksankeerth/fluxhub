package com.fluxhub.app.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.fluxhub.app.data.FirebaseProfileSyncManager
import com.fluxhub.app.model.MediaItem
import com.fluxhub.app.model.ProviderProfile
import com.fluxhub.app.model.QualityTier
import com.fluxhub.app.model.ServerType
import com.fluxhub.app.security.CredentialVault
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

@Composable
fun JellyfinLibraryPane(
    providers: List<ProviderProfile>,
    catalog: List<MediaItem>,
    activeProfileId: String,
    vault: CredentialVault,
    syncManager: FirebaseProfileSyncManager,
    onSelectMedia: (MediaItem) -> Unit,
    onConnectionsUpdated: () -> Unit
) {
    var modalTarget by remember { mutableStateOf<ServerType?>(null) }
    val jfProfile = providers.firstOrNull { it.type == ServerType.JELLYFIN }
    val isConnected = jfProfile != null && !jfProfile.baseUrl.contains(".example.internal", true)
    var remoteItems by remember { mutableStateOf<List<MediaItem>>(emptyList()) }
    var isLoading by remember { mutableStateOf(false) }

    LaunchedEffect(jfProfile?.baseUrl, isConnected, activeProfileId) {
        if (isConnected && jfProfile != null) {
            isLoading = true
            val token = vault.readSecret(activeProfileId, jfProfile.id).orEmpty()
            remoteItems = fetchEmbyOrJellyfinLibrary(jfProfile.baseUrl, token, "Jellyfin")
            isLoading = false
        }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(top = 12.dp, bottom = 28.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp)
    ) {
        if (!isConnected) {
            item {
                BringYourOwnLibraryHero(
                    providers = providers,
                    highlightedType = ServerType.JELLYFIN,
                    onSelectServerType = { modalTarget = it }
                )
            }
        } else {
            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        JellyfinEmblem(Modifier.size(32.dp))
                        Column {
                            Text("Jellyfin Library", color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.ExtraBold)
                            Text(jfProfile?.baseUrl.orEmpty(), color = Color(0xFF94A3B8), fontSize = 12.sp)
                        }
                    }
                    OutlinedButton(onClick = { modalTarget = ServerType.JELLYFIN }) {
                        Text("Configure / Quick Connect")
                    }
                }
            }

            if (isLoading) {
                item {
                    LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                }
            }

            val sourceItems = if (remoteItems.isNotEmpty()) remoteItems else catalog
            val continueWatching = sourceItems.take(10)
            val movies = sourceItems.filter { !it.isSeries }.take(18)
            val series = sourceItems.filter { it.isSeries }.take(18)

            if (continueWatching.isNotEmpty()) {
                item { LibraryMediaShelf("Continue Watching", continueWatching, onSelectMedia) }
            }
            if (movies.isNotEmpty()) {
                item { LibraryMediaShelf("Jellyfin · Movies", movies, onSelectMedia) }
            }
            if (series.isNotEmpty()) {
                item { LibraryMediaShelf("Jellyfin · Series", series, onSelectMedia) }
            }
        }
    }

    modalTarget?.let { target ->
        ServerLoginModal(
            serverType = target,
            existingProfile = providers.firstOrNull { it.type == target },
            activeProfileId = activeProfileId,
            vault = vault,
            syncManager = syncManager,
            onDismiss = { modalTarget = null },
            onConnected = {
                modalTarget = null
                onConnectionsUpdated()
            }
        )
    }
}

internal suspend fun fetchEmbyOrJellyfinLibrary(
    baseUrl: String,
    token: String,
    serverLabel: String
): List<MediaItem> = withContext(Dispatchers.IO) {
    if (token.isBlank()) return@withContext emptyList()
    val base = baseUrl.trimEnd('/')
    val url = "$base/Items?IncludeItemTypes=Movie,Series&Recursive=true&Fields=Overview&Limit=40"
    runCatching {
        val conn = (URL(url).openConnection() as HttpURLConnection).apply {
            connectTimeout = 4_000
            readTimeout = 4_000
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
                    val obj = items.optJSONObject(i) ?: continue
                    val id = obj.optString("Id")
                    val name = obj.optString("Name")
                    val type = obj.optString("Type")
                    if (id.isBlank() || name.isBlank()) continue
                    val isSeries = type.equals("Series", ignoreCase = true)
                    val year = obj.optInt("ProductionYear", 2024)
                    val overview = obj.optString("Overview", "$serverLabel library title")
                    add(
                        MediaItem(
                            id = "${serverLabel.lowercase()}-$id",
                            title = name,
                            year = year,
                            genre = if (isSeries) "Series" else "Movie",
                            runtimeMinutes = if (isSeries) 45 else 110,
                            synopsis = overview,
                            sourceName = serverLabel,
                            qualityTier = QualityTier.HD_1080P,
                            resolutionLabel = "1080p",
                            editionLabel = serverLabel,
                            audioFormat = "Direct Play",
                            fileSizeLabel = "Direct Play",
                            isSeries = isSeries,
                            posterUrl = "$base/Items/$id/Images/Primary?maxWidth=400&api_key=$token",
                            backdropUrl = "$base/Items/$id/Images/Backdrop?maxWidth=1280&api_key=$token",
                            streamUrl = if (!isSeries) "$base/Videos/$id/stream?static=true&api_key=$token" else null
                        )
                    )
                }
            }
        } finally {
            conn.disconnect()
        }
    }.getOrDefault(emptyList())
}
