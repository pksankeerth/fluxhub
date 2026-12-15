package com.fluxhub.app.ui

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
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
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import coil.request.ImageRequest
import coil.size.Size
import com.fluxhub.app.data.FirebaseProfileSyncManager
import com.fluxhub.app.data.providers.ProviderConfigStore
import com.fluxhub.app.model.MediaItem
import com.fluxhub.app.model.ProviderProfile
import com.fluxhub.app.model.QualityTier
import com.fluxhub.app.model.ServerType
import com.fluxhub.app.security.CredentialVault
import com.fluxhub.app.ui.theme.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

@Composable
fun SiloEmblem(modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val w = size.width
        val h = size.height
        val path = Path().apply {
            moveTo(w * 0.25f, h * 0.18f)
            lineTo(w * 0.78f, h * 0.50f)
            lineTo(w * 0.25f, h * 0.82f)
            lineTo(w * 0.42f, h * 0.50f)
            close()
        }
        drawPath(path, color = Color(0xFFFBBF24))
    }
}

@Composable
fun JellyfinEmblem(modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val w = size.width
        val h = size.height
        val outer = Path().apply {
            moveTo(w * 0.50f, h * 0.12f)
            lineTo(w * 0.88f, h * 0.84f)
            lineTo(w * 0.12f, h * 0.84f)
            close()
        }
        drawPath(outer, color = Color(0xFFA78BFA))
        val inner = Path().apply {
            moveTo(w * 0.50f, h * 0.36f)
            lineTo(w * 0.68f, h * 0.72f)
            lineTo(w * 0.32f, h * 0.72f)
            close()
        }
        drawPath(inner, color = Color(0xFF1E1B4B))
    }
}

@Composable
fun EmbyEmblem(modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val w = size.width
        val h = size.height
        val diamond = Path().apply {
            moveTo(w * 0.50f, h * 0.10f)
            lineTo(w * 0.90f, h * 0.50f)
            lineTo(w * 0.50f, h * 0.90f)
            lineTo(w * 0.10f, h * 0.50f)
            close()
        }
        drawPath(diamond, color = Color(0xFF34D399))
        val play = Path().apply {
            moveTo(w * 0.42f, h * 0.34f)
            lineTo(w * 0.68f, h * 0.50f)
            lineTo(w * 0.42f, h * 0.66f)
            close()
        }
        drawPath(play, color = Color(0xFF022C22))
    }
}

/**
 * "Bring your own library" 3-card hero for Silo, Jellyfin, and Emby.
 */
@Composable
fun BringYourOwnLibraryHero(
    providers: List<ProviderProfile>,
    highlightedType: ServerType? = null,
    onSelectServerType: (ServerType) -> Unit
) {
    val firstFocus = remember { FocusRequester() }
    LaunchedEffect(Unit) {
        runCatching { firstFocus.requestFocus() }
    }

    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(
                text = "Bring your own library",
                color = Color.White,
                fontSize = 24.sp,
                fontWeight = FontWeight.ExtraBold
            )
            Text(
                text = "Connect your personal media server to stream Movies, Series, and Continue Watching in 4K.",
                color = Color(0xFF94A3B8),
                fontSize = 13.sp
            )
        }

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            LibraryHeroCard(
                title = "Silo",
                subtitle = "Address and login",
                status = providers.firstOrNull { it.type == ServerType.SILO }
                    ?.takeIf { !it.baseUrl.contains(".example.internal", true) }
                    ?.let { "Connected" } ?: "Not Connected",
                gradient = Brush.linearGradient(listOf(Color(0x66F59E0B), Color(0x33D97706), Color(0xAA0F172A))),
                borderAccent = Color(0xFFFBBF24),
                isHighlighted = highlightedType == ServerType.SILO,
                modifier = Modifier
                    .weight(1f)
                    .then(if (highlightedType == null || highlightedType == ServerType.SILO) Modifier.focusRequester(firstFocus) else Modifier),
                emblem = { SiloEmblem(Modifier.size(36.dp)) },
                onClick = { onSelectServerType(ServerType.SILO) }
            )

            LibraryHeroCard(
                title = "Jellyfin",
                subtitle = "Address, login or Quick Connect",
                status = providers.firstOrNull { it.type == ServerType.JELLYFIN }
                    ?.takeIf { !it.baseUrl.contains(".example.internal", true) }
                    ?.let { "Connected" } ?: "Not Connected",
                gradient = Brush.linearGradient(listOf(Color(0x667C3AED), Color(0x334F46E5), Color(0xAA0F172A))),
                borderAccent = Color(0xFFA78BFA),
                isHighlighted = highlightedType == ServerType.JELLYFIN,
                modifier = Modifier
                    .weight(1f)
                    .then(if (highlightedType == ServerType.JELLYFIN) Modifier.focusRequester(firstFocus) else Modifier),
                emblem = { JellyfinEmblem(Modifier.size(36.dp)) },
                onClick = { onSelectServerType(ServerType.JELLYFIN) }
            )

            LibraryHeroCard(
                title = "Emby",
                subtitle = "Address and login",
                status = providers.firstOrNull { it.type == ServerType.EMBY }
                    ?.takeIf { !it.baseUrl.contains(".example.internal", true) }
                    ?.let { "Connected" } ?: "Not Connected",
                gradient = Brush.linearGradient(listOf(Color(0x6610B981), Color(0x33059669), Color(0xAA0F172A))),
                borderAccent = Color(0xFF34D399),
                isHighlighted = highlightedType == ServerType.EMBY,
                modifier = Modifier
                    .weight(1f)
                    .then(if (highlightedType == ServerType.EMBY) Modifier.focusRequester(firstFocus) else Modifier),
                emblem = { EmbyEmblem(Modifier.size(36.dp)) },
                onClick = { onSelectServerType(ServerType.EMBY) }
            )
        }
    }
}

@Composable
private fun LibraryHeroCard(
    title: String,
    subtitle: String,
    status: String,
    gradient: Brush,
    borderAccent: Color,
    isHighlighted: Boolean,
    modifier: Modifier = Modifier,
    emblem: @Composable () -> Unit,
    onClick: () -> Unit
) {
    var focused by remember { mutableStateOf(false) }
    val scale by animateFloatAsState(if (focused) 1.04f else 1.0f, label = "libCardScale")
    val isConnected = status == "Connected"

    Box(
        modifier = modifier
            .height(152.dp)
            .scale(scale)
            .clip(RoundedCornerShape(20.dp))
            .background(gradient)
            .border(
                width = if (focused || isHighlighted) 2.dp else 1.dp,
                color = if (focused) borderAccent else if (isHighlighted) borderAccent.copy(alpha = 0.65f) else Color(0x33FFFFFF),
                shape = RoundedCornerShape(20.dp)
            )
            .onFocusChanged { focused = it.isFocused }
            .focusable()
            .clickable { onClick() }
            .padding(16.dp)
    ) {
        Column(
            modifier = Modifier.fillMaxSize(),
            verticalArrangement = Arrangement.SpaceBetween
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                emblem()
                Surface(
                    color = if (isConnected) FluxReadyEmerald.copy(alpha = 0.22f) else Color(0x22FFFFFF),
                    shape = CircleShape
                ) {
                    Text(
                        text = status,
                        color = if (isConnected) FluxReadyEmerald else Color(0xFFCBD5E1),
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
                    )
                }
            }
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(title, color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.ExtraBold)
                Text(subtitle, color = Color(0xFFCBD5E1), fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

/**
 * Glass connection modal: "Find your [Silo / Jellyfin / Emby] server"
 */
@Composable
fun ServerLoginModal(
    serverType: ServerType,
    existingProfile: ProviderProfile?,
    activeProfileId: String,
    vault: CredentialVault,
    syncManager: FirebaseProfileSyncManager,
    onDismiss: () -> Unit,
    onConnected: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val configStore = remember { ProviderConfigStore(context) }

    val defaultPortHint = when (serverType) {
        ServerType.JELLYFIN -> "http://192.168.1.20:8096"
        ServerType.EMBY -> "http://192.168.1.20:8096"
        ServerType.SILO -> "https://silo.local:8443"
        else -> "https://"
    }
    var serverAddress by remember {
        mutableStateOf(
            existingProfile?.baseUrl?.takeUnless { it.contains(".example.internal", true) } ?: defaultPortHint
        )
    }
    var username by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var passwordVisible by remember { mutableStateOf(false) }
    var quickConnectCode by remember { mutableStateOf("") }
    var useQuickConnect by remember { mutableStateOf(false) }
    var isWorking by remember { mutableStateOf(false) }
    var statusText by remember { mutableStateOf<String?>(null) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                when (serverType) {
                    ServerType.SILO -> SiloEmblem(Modifier.size(28.dp))
                    ServerType.JELLYFIN -> JellyfinEmblem(Modifier.size(28.dp))
                    ServerType.EMBY -> EmbyEmblem(Modifier.size(28.dp))
                    else -> Icon(Icons.Rounded.Dns, contentDescription = null, tint = FluxAccentCyan)
                }
                Text("Find your ${serverType.displayName} server", fontWeight = FontWeight.Bold)
            }
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(
                    value = serverAddress,
                    onValueChange = { serverAddress = it },
                    label = { Text("Server Address (e.g. 192.168.1.20:8096)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )

                if (serverType == ServerType.JELLYFIN) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilterChip(
                            selected = !useQuickConnect,
                            onClick = { useQuickConnect = false },
                            label = { Text("Username & Password") }
                        )
                        FilterChip(
                            selected = useQuickConnect,
                            onClick = { useQuickConnect = true },
                            label = { Text("Quick Connect") }
                        )
                    }
                }

                if (useQuickConnect && serverType == ServerType.JELLYFIN) {
                    OutlinedTextField(
                        value = quickConnectCode,
                        onValueChange = { quickConnectCode = it },
                        label = { Text("Quick Connect Code") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                } else {
                    OutlinedTextField(
                        value = username,
                        onValueChange = { username = it },
                        label = { Text("Username") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = password,
                        onValueChange = { password = it },
                        label = { Text("Password / API Key") },
                        singleLine = true,
                        visualTransformation = if (passwordVisible) VisualTransformation.None else PasswordVisualTransformation(),
                        trailingIcon = {
                            IconButton(onClick = { passwordVisible = !passwordVisible }) {
                                Icon(
                                    imageVector = if (passwordVisible) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility,
                                    contentDescription = if (passwordVisible) "Hide password" else "Show password"
                                )
                            }
                        },
                        modifier = Modifier.fillMaxWidth()
                    )
                }

                statusText?.let {
                    Text(it, color = FluxAccentCyan, fontSize = 12.sp)
                }
            }
        },
        confirmButton = {
            Button(
                enabled = !isWorking,
                onClick = {
                    scope.launch {
                        isWorking = true
                        statusText = "Connecting to ${serverType.displayName}..."
                        val rawUrl = serverAddress.trim().trimEnd('/')
                        val normalizedUrl = if (rawUrl.startsWith("http://", true) || rawUrl.startsWith("https://", true)) {
                            rawUrl
                        } else {
                            "http://$rawUrl"
                        }

                        val authToken = authenticateServer(
                            serverType = serverType,
                            baseUrl = normalizedUrl,
                            username = username.trim(),
                            password = password,
                            quickConnectCode = quickConnectCode.trim()
                        )

                        val profileId = existingProfile?.id ?: when (serverType) {
                            ServerType.JELLYFIN -> "jellyfin-1"
                            ServerType.EMBY -> "emby-1"
                            ServerType.SILO -> "silo-1"
                            else -> "server-${serverType.name.lowercase()}"
                        }

                        val updated = ProviderProfile(
                            id = profileId,
                            name = existingProfile?.name ?: "${serverType.displayName} Server",
                            type = serverType,
                            baseUrl = normalizedUrl,
                            enabled = true,
                            statusText = if (authToken != null) "Authenticated" else "Saved"
                        )
                        configStore.saveProfile(updated, activeProfileId)
                        val secretToStore = authToken ?: "${username.trim()}:$password"
                        if (secretToStore.isNotBlank()) {
                            vault.saveSecret(activeProfileId, profileId, secretToStore)
                        }
                        if (syncManager.firebaseUiState.value.isSignedIn) {
                            syncManager.saveToFirebasePush()
                        }
                        isWorking = false
                        onConnected()
                    }
                }
            ) {
                Text(if (isWorking) "Signing In..." else "Continue / Sign In")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Cancel")
            }
        }
    )
}

private suspend fun authenticateServer(
    serverType: ServerType,
    baseUrl: String,
    username: String,
    password: String,
    quickConnectCode: String
): String? = withContext(Dispatchers.IO) {
    if (serverType != ServerType.JELLYFIN && serverType != ServerType.EMBY) {
        return@withContext password.takeIf { it.isNotBlank() }
    }
    if (username.isBlank() && quickConnectCode.isBlank()) {
        return@withContext password.takeIf { it.isNotBlank() }
    }
    runCatching {
        val endpoint = if (quickConnectCode.isNotBlank() && serverType == ServerType.JELLYFIN) {
            "$baseUrl/Users/AuthenticateWithQuickConnect"
        } else {
            "$baseUrl/Users/AuthenticateByName"
        }
        val payload = JSONObject().apply {
            if (quickConnectCode.isNotBlank() && serverType == ServerType.JELLYFIN) {
                put("Secret", quickConnectCode)
            } else {
                put("Username", username)
                put("Pw", password)
            }
        }.toString()

        val conn = (URL(endpoint).openConnection() as HttpURLConnection).apply {
            connectTimeout = 4_000
            readTimeout = 4_000
            requestMethod = "POST"
            doOutput = true
            setRequestProperty("Content-Type", "application/json")
            setRequestProperty(
                "X-Emby-Authorization",
                "MediaBrowser Client=\"FluxHub\", Device=\"FireTV\", DeviceId=\"fluxhub-tv\", Version=\"0.5.17\""
            )
        }
        try {
            conn.outputStream.bufferedWriter().use { it.write(payload) }
            if (conn.responseCode in 200..299) {
                val body = conn.inputStream.bufferedReader().use { it.readText() }
                JSONObject(body).optString("AccessToken").takeIf { it.isNotBlank() }
            } else {
                password.takeIf { it.isNotBlank() }
            }
        } finally {
            conn.disconnect()
        }
    }.getOrNull() ?: password.takeIf { it.isNotBlank() }
}

@Composable
fun LibraryMediaShelf(
    title: String,
    items: List<MediaItem>,
    onSelect: (MediaItem) -> Unit
) {
    val context = LocalContext.current
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(
            text = title,
            color = Color.White,
            fontSize = 17.sp,
            fontWeight = FontWeight.Bold
        )
        LazyRow(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            items(items, key = { "${title}_${it.id}" }) { media ->
                var focused by remember { mutableStateOf(false) }
                val scale by animateFloatAsState(if (focused) 1.06f else 1.0f, label = "shelfCard")

                Column(
                    modifier = Modifier
                        .width(134.dp)
                        .scale(scale)
                        .onFocusChanged { focused = it.isFocused }
                        .focusable()
                        .clickable { onSelect(media) },
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .aspectRatio(2f / 3f)
                            .clip(RoundedCornerShape(14.dp))
                            .background(Color(0xFF1E293B))
                            .border(
                                width = if (focused) 2.dp else 1.dp,
                                color = if (focused) FluxAccentCyan else Color(0x28FFFFFF),
                                shape = RoundedCornerShape(14.dp)
                            )
                    ) {
                        if (!media.posterUrl.isNullOrBlank()) {
                            AsyncImage(
                                model = ImageRequest.Builder(context)
                                    .data(media.posterUrl)
                                    .size(Size(360, 540))
                                    .crossfade(true)
                                    .build(),
                                contentDescription = media.title,
                                modifier = Modifier.fillMaxSize()
                            )
                        } else {
                            Column(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .padding(10.dp),
                                verticalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(
                                    text = if (media.isSeries) "SERIES" else "MOVIE",
                                    color = FluxAccentCyan,
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.Bold
                                )
                                Text(
                                    text = media.title,
                                    color = Color.White,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    maxLines = 3,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }
                    }
                    Text(
                        text = media.title,
                        color = if (focused) Color.White else Color(0xFFE2E8F0),
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }
        }
    }
}

@Composable
fun SiloLibraryPane(
    providers: List<ProviderProfile>,
    catalog: List<MediaItem>,
    activeProfileId: String,
    vault: CredentialVault,
    syncManager: FirebaseProfileSyncManager,
    onSelectMedia: (MediaItem) -> Unit,
    onConnectionsUpdated: () -> Unit
) {
    var modalTarget by remember { mutableStateOf<ServerType?>(null) }
    val siloProfile = providers.firstOrNull { it.type == ServerType.SILO }
    val isConnected = siloProfile != null && !siloProfile.baseUrl.contains(".example.internal", true)

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(top = 12.dp, bottom = 28.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp)
    ) {
        if (!isConnected) {
            item {
                BringYourOwnLibraryHero(
                    providers = providers,
                    highlightedType = ServerType.SILO,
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
                        SiloEmblem(Modifier.size(32.dp))
                        Column {
                            Text("Silo Library", color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.ExtraBold)
                            Text(siloProfile?.baseUrl.orEmpty(), color = Color(0xFF94A3B8), fontSize = 12.sp)
                        }
                    }
                    OutlinedButton(onClick = { modalTarget = ServerType.SILO }) {
                        Text("Configure Server")
                    }
                }
            }

            val continueWatching = catalog.take(10)
            val movies = catalog.filter { !it.isSeries }.take(18)
            val series = catalog.filter { it.isSeries }.take(18)

            if (continueWatching.isNotEmpty()) {
                item { LibraryMediaShelf("Continue Watching", continueWatching, onSelectMedia) }
            }
            if (movies.isNotEmpty()) {
                item { LibraryMediaShelf("Silo · Movies", movies, onSelectMedia) }
            }
            if (series.isNotEmpty()) {
                item { LibraryMediaShelf("Silo · Series", series, onSelectMedia) }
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
