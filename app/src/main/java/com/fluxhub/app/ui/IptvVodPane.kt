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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.fluxhub.app.data.db.LiveChannelEntity
import com.fluxhub.app.model.MediaItem
import com.fluxhub.app.model.QualityTier
import com.fluxhub.app.ui.theme.*

@Composable
fun IptvVodPane(
    channels: List<LiveChannelEntity>,
    catalog: List<MediaItem>,
    onSelectMedia: (MediaItem) -> Unit,
    onImportM3uOrXtream: () -> Unit
) {
    var selectedTab by remember { mutableStateOf("Movies") }

    val vodFromIptv = remember(channels, selectedTab) {
        channels.filter { !it.isDemo && it.streamUrl.isNotBlank() }
            .filter { ch ->
                val cat = ch.category.lowercase()
                val name = ch.channelName.lowercase()
                if (selectedTab == "Series") {
                    cat.contains("series") || cat.contains("show") || name.contains("s0") || name.contains("episode")
                } else {
                    cat.contains("vod") || cat.contains("movie") || (!cat.contains("series") && !cat.contains("live"))
                }
            }
            .map { ch ->
                MediaItem(
                    id = "iptv-vod-${ch.id}",
                    title = ch.channelName,
                    year = 2025,
                    genre = ch.category,
                    runtimeMinutes = 90,
                    synopsis = "IPTV VOD stream from ${ch.category}",
                    sourceName = "IPTV VOD",
                    qualityTier = QualityTier.HD_1080P,
                    resolutionLabel = ch.qualityLabel,
                    editionLabel = "IPTV",
                    audioFormat = "Stereo",
                    fileSizeLabel = "VOD Stream",
                    isSeries = selectedTab == "Series",
                    posterUrl = ch.logoUrl,
                    streamUrl = ch.streamUrl
                )
            }
    }

    val displayItems = if (vodFromIptv.isNotEmpty()) {
        vodFromIptv
    } else {
        catalog.filter { if (selectedTab == "Movies") !it.isSeries else it.isSeries }.take(24)
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(top = 12.dp, bottom = 28.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Icon(Icons.Rounded.LiveTv, contentDescription = null, tint = FluxAccentCyan, modifier = Modifier.size(28.dp))
                Text("IPTV VOD", color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.ExtraBold)
                Spacer(modifier = Modifier.width(6.dp))
                FilterChip(
                    selected = selectedTab == "Movies",
                    onClick = { selectedTab = "Movies" },
                    label = { Text("Movies") }
                )
                FilterChip(
                    selected = selectedTab == "Series",
                    onClick = { selectedTab = "Series" },
                    label = { Text("Series") }
                )
                Spacer(modifier = Modifier.weight(1f))
                Button(onClick = onImportM3uOrXtream) {
                    Text("+ Import M3U / Xtream")
                }
            }
        }

        item {
            LibraryMediaShelf(
                title = "IPTV VOD · $selectedTab (${displayItems.size})",
                items = displayItems,
                onSelect = onSelectMedia
            )
        }
    }
}
