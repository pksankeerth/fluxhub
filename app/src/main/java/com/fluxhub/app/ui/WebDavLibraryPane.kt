package com.fluxhub.app.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.fluxhub.app.data.FirebaseProfileSyncManager
import com.fluxhub.app.data.providers.ProviderConfigStore
import com.fluxhub.app.model.MediaItem
import com.fluxhub.app.model.ProviderProfile
import com.fluxhub.app.model.ServerType
import com.fluxhub.app.security.CredentialVault
import com.fluxhub.app.ui.theme.*
import kotlinx.coroutines.launch

@Composable
fun WebDavLibraryPane(
    providers: List<ProviderProfile>,
    catalog: List<MediaItem>,
    activeProfileId: String,
    vault: CredentialVault,
    syncManager: FirebaseProfileSyncManager,
    onSelectMedia: (MediaItem) -> Unit,
    onConnectionsUpdated: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val configStore = remember { ProviderConfigStore(context) }

    val webDavProfile = providers.firstOrNull { it.type == ServerType.WEBDAV }
    val isConnected = webDavProfile != null && !webDavProfile.baseUrl.contains(".example.internal", true)

    var serverUrl by remember(webDavProfile?.baseUrl) {
        mutableStateOf(webDavProfile?.baseUrl?.takeUnless { it.contains(".example.internal", true) } ?: "https://")
    }
    var username by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var passwordVisible by remember { mutableStateOf(false) }
    var selectedFolder by remember { mutableStateOf("Movies") }
    var statusMessage by remember { mutableStateOf<String?>(null) }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(top = 12.dp, bottom = 28.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Icon(Icons.Rounded.CloudQueue, contentDescription = null, tint = FluxAccentCyan, modifier = Modifier.size(30.dp))
                    Column {
                        Text("WebDAV Library", color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.ExtraBold)
                        Text(
                            text = if (isConnected) "Connected · ${webDavProfile?.baseUrl}" else "Connect your WebDAV media share",
                            color = Color(0xFF94A3B8),
                            fontSize = 12.sp
                        )
                    }
                }
            }
        }

        if (!isConnected) {
            item {
                GlassSurface(modifier = Modifier.fillMaxWidth(), cornerRadius = 20.dp, elevated = true) {
                    Column(
                        modifier = Modifier.padding(18.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Text("Connect WebDAV Server", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 17.sp)
                        OutlinedTextField(
                            value = serverUrl,
                            onValueChange = { serverUrl = it },
                            label = { Text("WebDAV Server URL (https://...)") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth()
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                            OutlinedTextField(
                                value = username,
                                onValueChange = { username = it },
                                label = { Text("Username") },
                                singleLine = true,
                                modifier = Modifier.weight(1f)
                            )
                            OutlinedTextField(
                                value = password,
                                onValueChange = { password = it },
                                label = { Text("Password") },
                                singleLine = true,
                                visualTransformation = if (passwordVisible) VisualTransformation.None else PasswordVisualTransformation(),
                                trailingIcon = {
                                    IconButton(onClick = { passwordVisible = !passwordVisible }) {
                                        Icon(
                                            if (passwordVisible) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility,
                                            contentDescription = "Toggle password"
                                        )
                                    }
                                },
                                modifier = Modifier.weight(1f)
                            )
                        }
                        statusMessage?.let {
                            Text(it, color = FluxAccentCyan, fontSize = 12.sp)
                        }
                        Button(
                            onClick = {
                                scope.launch {
                                    val cleanUrl = serverUrl.trim().trimEnd('/')
                                    if (!cleanUrl.startsWith("http://", true) && !cleanUrl.startsWith("https://", true)) {
                                        statusMessage = "Enter a valid http:// or https:// WebDAV URL."
                                        return@launch
                                    }
                                    val id = webDavProfile?.id ?: "webdav-1"
                                    configStore.saveProfile(
                                        ProviderProfile(
                                            id = id,
                                            name = webDavProfile?.name ?: "Personal WebDAV",
                                            type = ServerType.WEBDAV,
                                            baseUrl = cleanUrl,
                                            enabled = true,
                                            statusText = "Connected"
                                        ),
                                        activeProfileId
                                    )
                                    val secret = "${username.trim()}:$password"
                                    if (secret != ":") {
                                        vault.saveSecret(activeProfileId, id, secret)
                                    }
                                    if (syncManager.firebaseUiState.value.isSignedIn) {
                                        syncManager.saveToFirebasePush()
                                    }
                                    statusMessage = "WebDAV connected."
                                    onConnectionsUpdated()
                                }
                            }
                        ) {
                            Text("Connect WebDAV")
                        }
                    }
                }
            }
        } else {
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    FilterChip(
                        selected = selectedFolder == "Movies",
                        onClick = { selectedFolder = "Movies" },
                        leadingIcon = { Icon(Icons.Rounded.Folder, contentDescription = null, modifier = Modifier.size(16.dp)) },
                        label = { Text("/Movies") }
                    )
                    FilterChip(
                        selected = selectedFolder == "Series",
                        onClick = { selectedFolder = "Series" },
                        leadingIcon = { Icon(Icons.Rounded.Folder, contentDescription = null, modifier = Modifier.size(16.dp)) },
                        label = { Text("/Series") }
                    )
                }
            }

            val folderItems = catalog.filter {
                if (selectedFolder == "Movies") !it.isSeries else it.isSeries
            }.take(24)

            item {
                LibraryMediaShelf("WebDAV · /$selectedFolder (${folderItems.size})", folderItems, onSelectMedia)
            }
        }
    }
}
