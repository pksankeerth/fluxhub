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
import com.fluxhub.app.model.ServerType
import com.fluxhub.app.security.CredentialVault

@Composable
fun EmbyLibraryPane(
    providers: List<ProviderProfile>,
    catalog: List<MediaItem>,
    activeProfileId: String,
    vault: CredentialVault,
    syncManager: FirebaseProfileSyncManager,
    onSelectMedia: (MediaItem) -> Unit,
    onConnectionsUpdated: () -> Unit
) {
    var modalTarget by remember { mutableStateOf<ServerType?>(null) }
    val embyProfile = providers.firstOrNull { it.type == ServerType.EMBY }
    val isConnected = embyProfile != null && !embyProfile.baseUrl.contains(".example.internal", true)
    var remoteItems by remember { mutableStateOf<List<MediaItem>>(emptyList()) }
    var isLoading by remember { mutableStateOf(false) }

    LaunchedEffect(embyProfile?.baseUrl, isConnected, activeProfileId) {
        if (isConnected && embyProfile != null) {
            isLoading = true
            val token = vault.readSecret(activeProfileId, embyProfile.id).orEmpty()
            remoteItems = fetchEmbyOrJellyfinLibrary(embyProfile.baseUrl, token, "Emby")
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
                    highlightedType = ServerType.EMBY,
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
                        EmbyEmblem(Modifier.size(32.dp))
                        Column {
                            Text("Emby Library", color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.ExtraBold)
                            Text(embyProfile?.baseUrl.orEmpty(), color = Color(0xFF94A3B8), fontSize = 12.sp)
                        }
                    }
                    OutlinedButton(onClick = { modalTarget = ServerType.EMBY }) {
                        Text("Configure Server")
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
                item { LibraryMediaShelf("Emby · Movies", movies, onSelectMedia) }
            }
            if (series.isNotEmpty()) {
                item { LibraryMediaShelf("Emby · Series", series, onSelectMedia) }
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
