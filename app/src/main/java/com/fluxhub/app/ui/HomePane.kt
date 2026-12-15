package com.fluxhub.app.ui

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.focusRestorer
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import coil.request.ImageRequest
import coil.size.Size
import com.fluxhub.app.data.DiscoverFilterState
import com.fluxhub.app.model.MediaItem
import com.fluxhub.app.model.QualityTier
import com.fluxhub.app.ui.theme.*

data class HomeQuickJumpCategory(
    val label: String,
    val presetFilter: DiscoverFilterState
)

@Composable
fun HomePane(
    catalog: List<MediaItem>,
    myListIds: Set<String>,
    onPlayBest: (MediaItem) -> Unit,
    onToggleMyList: (MediaItem) -> Unit,
    onOpenDetails: (MediaItem) -> Unit,
    onOpenDiscoverPreset: (DiscoverFilterState) -> Unit,
    onRequestRailFocus: () -> Unit = {}
) {
    val popularMovies = remember(catalog) { catalog.filter { !it.isSeries } }
    val popularSeries = remember(catalog) { catalog.filter { it.isSeries } }
    val spotlight4k = remember(catalog) {
        catalog.filter { it.qualityTier == QualityTier.UHD_4K || it.qualityTier == QualityTier.BLURAY_REMUX }
    }
    val continueWatching = remember(catalog, myListIds) {
        catalog.filter { myListIds.contains(it.id) }
    }
    val yourMediaMovies = remember(catalog) {
        catalog.filter { !it.isSeries && !it.sourceName.contains("Cinemeta", ignoreCase = true) }
    }
    val yourMediaSeries = remember(catalog) {
        catalog.filter { it.isSeries && !it.sourceName.contains("Cinemeta", ignoreCase = true) }
    }

    val quickJumpCategories = remember {
        listOf(
            HomeQuickJumpCategory("Year · Series", DiscoverFilterState(typeFilter = "TV Shows", sortMode = "Newest")),
            HomeQuickJumpCategory("Language · Movies", DiscoverFilterState(typeFilter = "Movies", languageFilter = "English")),
            HomeQuickJumpCategory("Language · Series", DiscoverFilterState(typeFilter = "TV Shows", languageFilter = "English")),
            HomeQuickJumpCategory("Trending · Movies", DiscoverFilterState(typeFilter = "Movies", sortMode = "Popular")),
            HomeQuickJumpCategory("Trending · Series", DiscoverFilterState(typeFilter = "TV Shows", sortMode = "Popular"))
        )
    }

    val firstPosterFocusRequester = remember { FocusRequester() }
    val firstRowState = rememberLazyListState()
    val firstRailKey = (popularMovies.firstOrNull() ?: popularSeries.firstOrNull())?.id

    LaunchedEffect(firstRailKey) {
        if (firstRailKey != null) {
            firstRowState.scrollToItem(0)
            runCatching { firstPosterFocusRequester.requestFocus() }
        }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        verticalArrangement = Arrangement.spacedBy(20.dp),
        contentPadding = PaddingValues(start = 16.dp, top = 16.dp, end = 16.dp, bottom = 36.dp)
    ) {
        if (popularMovies.isNotEmpty()) {
            item(key = "rail-pop-movies") {
                HomePosterRail(
                    title = "Popular · Movies",
                    items = popularMovies,
                    listState = firstRowState,
                    firstPosterFocusRequester = firstPosterFocusRequester,
                    onSelect = onOpenDetails,
                    onLeftAtStart = onRequestRailFocus
                )
            }
        }

        if (popularSeries.isNotEmpty()) {
            item(key = "rail-pop-series") {
                HomePosterRail(
                    title = "Popular · Series",
                    items = popularSeries,
                    listState = if (popularMovies.isEmpty()) firstRowState else rememberLazyListState(),
                    firstPosterFocusRequester = if (popularMovies.isEmpty()) firstPosterFocusRequester else null,
                    onSelect = onOpenDetails,
                    onLeftAtStart = onRequestRailFocus
                )
            }
        }

        item(key = "rail-quick-jump") {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "Browse by Category",
                    color = Color.White,
                    fontWeight = FontWeight.Bold,
                    fontSize = 16.sp,
                    modifier = Modifier.padding(start = 4.dp)
                )
                LazyRow(
                    horizontalArrangement = Arrangement.spacedBy(14.dp),
                    contentPadding = PaddingValues(horizontal = 4.dp)
                ) {
                    items(quickJumpCategories.size) { idx ->
                        val cat = quickJumpCategories[idx]
                        val samplePoster = catalog.getOrNull(idx)?.posterUrl
                        CategoryQuickJumpTile(
                            label = cat.label,
                            posterUrl = samplePoster,
                            onClick = { onOpenDiscoverPreset(cat.presetFilter) }
                        )
                    }
                }
            }
        }

        if (spotlight4k.isNotEmpty()) {
            item(key = "rail-4k") {
                HomePosterRail(title = "4K & HDR Spotlight", items = spotlight4k, onSelect = onOpenDetails, onLeftAtStart = onRequestRailFocus)
            }
        }

        if (continueWatching.isNotEmpty()) {
            item(key = "rail-continue") {
                HomePosterRail(title = "Continue Watching & My List", items = continueWatching, onSelect = onOpenDetails, onLeftAtStart = onRequestRailFocus)
            }
        }

        if (yourMediaMovies.isNotEmpty()) {
            item(key = "rail-your-movies") {
                HomePosterRail(title = "Your Media · Movies", items = yourMediaMovies, onSelect = onOpenDetails, onLeftAtStart = onRequestRailFocus)
            }
        }

        if (yourMediaSeries.isNotEmpty()) {
            item(key = "rail-your-series") {
                HomePosterRail(title = "Your Media · Series", items = yourMediaSeries, onSelect = onOpenDetails, onLeftAtStart = onRequestRailFocus)
            }
        }
    }
}

@Composable
private fun FullBleedHeroSpotlight(
    item: MediaItem,
    inMyList: Boolean,
    onPrevHero: () -> Unit,
    onNextHero: () -> Unit,
    onPlay: () -> Unit,
    onToggleMyList: () -> Unit,
    onInfo: () -> Unit
) {
    val context = LocalContext.current
    val playFocusRequester = remember { FocusRequester() }

    LaunchedEffect(Unit) {
        runCatching { playFocusRequester.requestFocus() }
    }

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .height(350.dp)
            .clip(RoundedCornerShape(24.dp))
            .onPreviewKeyEvent { event ->
                if (event.type == KeyEventType.KeyDown) {
                    when (event.key) {
                        Key.DirectionLeft -> {
                            onPrevHero()
                            true
                        }
                        Key.DirectionRight -> {
                            onNextHero()
                            true
                        }
                        else -> false
                    }
                } else {
                    false
                }
            }
    ) {
        val imageUrl = item.backdropUrl ?: item.posterUrl
        if (!imageUrl.isNullOrBlank()) {
            AsyncImage(
                model = ImageRequest.Builder(context)
                    .data(imageUrl)
                    .size(Size(1280, 720))
                    .crossfade(true)
                    .build(),
                contentDescription = item.title,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize()
            )
        } else {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Brush.linearGradient(listOf(Color(0xFF1E293B), Color(0xFF070A12))))
            )
        }

        // Smooth bottom & edge gradient vignettes
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(
                    Brush.verticalGradient(
                        colors = listOf(
                            Color(0x33070A12),
                            Color(0x88070A12),
                            Color(0xF2070A12)
                        )
                    )
                )
        )

        // Centered overlay stack in lower third
        Column(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth(0.78f)
                .padding(bottom = 20.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Text(
                text = item.title.uppercase(),
                color = Color.White,
                fontSize = 26.sp,
                fontWeight = FontWeight.ExtraBold,
                textAlign = TextAlign.Center,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )

            Row(
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "★ %.1f".format(item.rating),
                    color = FluxWarnAmber,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    text = "${item.year}",
                    color = Color(0xFFCBD5E1),
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold
                )
                Surface(
                    color = Color(0x33FFFFFF),
                    shape = CircleShape
                ) {
                    Text(
                        text = if (item.isSeries) "Series" else "Movie",
                        color = Color.White,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 3.dp)
                    )
                }
            }

            Text(
                text = item.synopsis,
                color = Color(0xFFE2E8F0),
                fontSize = 12.sp,
                textAlign = TextAlign.Center,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )

            // 3-Button Action Cluster: ▶ Play, + / ✓, ⓘ
            Row(
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Button(
                    onClick = onPlay,
                    colors = ButtonDefaults.buttonColors(containerColor = Color.White),
                    shape = CircleShape,
                    modifier = Modifier
                        .height(42.dp)
                        .focusRequester(playFocusRequester)
                ) {
                    Icon(Icons.Rounded.PlayArrow, contentDescription = null, tint = Color.Black)
                    Spacer(modifier = Modifier.width(4.dp))
                    Text("▶ Play", color = Color.Black, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp)
                }

                Surface(
                    color = Color(0x33FFFFFF),
                    shape = CircleShape,
                    modifier = Modifier
                        .size(42.dp)
                        .focusable()
                        .clickable { onToggleMyList() }
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = if (inMyList) Icons.Rounded.Check else Icons.Rounded.Add,
                            contentDescription = "Toggle My List",
                            tint = if (inMyList) FluxReadyEmerald else Color.White
                        )
                    }
                }

                Surface(
                    color = Color(0x33FFFFFF),
                    shape = CircleShape,
                    modifier = Modifier
                        .size(42.dp)
                        .focusable()
                        .clickable { onInfo() }
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = Icons.Rounded.Info,
                            contentDescription = "Details & Sources",
                            tint = Color.White
                        )
                    }
                }
            }
        }

        // Subtle D-pad navigation hint pills in bottom-right
        Row(
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .padding(14.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Surface(color = Color(0x55000000), shape = CircleShape) {
                Text(
                    text = "[← →] to browse",
                    color = Color(0xFFCBD5E1),
                    fontSize = 10.sp,
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                )
            }
            Surface(color = Color(0x55000000), shape = CircleShape) {
                Text(
                    text = "[Back] to go back",
                    color = Color(0xFFCBD5E1),
                    fontSize = 10.sp,
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                )
            }
        }
    }
}

@OptIn(ExperimentalComposeUiApi::class)
@Composable
private fun HomePosterRail(
    title: String,
    items: List<MediaItem>,
    listState: LazyListState = rememberLazyListState(),
    firstPosterFocusRequester: FocusRequester? = null,
    onSelect: (MediaItem) -> Unit,
    onLeftAtStart: () -> Unit = {}
) {
    val distinctItems = remember(items) { items.distinctBy { it.id } }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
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
            contentPadding = PaddingValues(horizontal = 4.dp),
            modifier = Modifier.focusRestorer()
        ) {
            items(distinctItems.size, key = { idx -> distinctItems[idx].id }) { idx ->
                val media = distinctItems[idx]
                BoundedPosterCard(
                    item = media,
                    onClick = { onSelect(media) },
                    modifier = if (idx == 0) {
                        Modifier
                            .then(if (firstPosterFocusRequester != null) Modifier.focusRequester(firstPosterFocusRequester) else Modifier)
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
                    }
                )
            }
        }
    }
}

@Composable
fun BoundedPosterCard(
    item: MediaItem,
    showTypeBadge: Boolean = false,
    modifier: Modifier = Modifier,
    onClick: () -> Unit
) {
    val context = LocalContext.current
    var isFocused by remember { mutableStateOf(false) }
    val resolvedPosterUrl = remember(item.id, item.posterUrl, item.backdropUrl, item.imdbId) {
        com.fluxhub.app.data.CatalogMetadataClient.normalizePosterUrl(
            rawUrl = item.posterUrl,
            backdropUrl = item.backdropUrl,
            imdbId = item.imdbId
        )
    }
    var imageLoadFailed by remember(item.id, resolvedPosterUrl) { mutableStateOf(false) }
    val scale by animateFloatAsState(targetValue = if (isFocused) 1.06f else 1f, label = "PosterScale")
    val cardAlpha = if (item.qualityTier == QualityTier.LOW_QUALITY_CAM) 0.45f else 1f

    Column(
        modifier = modifier
            .width(136.dp)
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
                .background(Brush.verticalGradient(listOf(Color(0xFF1A2438), Color(0xFF0A0F1C))))
                .border(
                    width = if (isFocused) 2.dp else 1.dp,
                    color = if (isFocused) FluxAccentCyan else Color(0x33FFFFFF),
                    shape = RoundedCornerShape(16.dp)
                )
        ) {
            // Styled fallback poster card rendered underneath while loading or on error
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .background(
                        Brush.linearGradient(
                            listOf(Color(0xFF1E293B), Color(0xFF111827), Color(0xFF090D16))
                        )
                    )
                    .padding(10.dp),
                verticalArrangement = Arrangement.SpaceBetween
            ) {
                Surface(
                    color = FluxAccentCyan.copy(alpha = 0.2f),
                    shape = RoundedCornerShape(6.dp)
                ) {
                    Text(
                        text = if (item.isSeries) "SERIES" else "MOVIE",
                        color = FluxAccentCyan,
                        fontSize = 9.sp,
                        fontWeight = FontWeight.ExtraBold,
                        modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                    )
                }
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(
                        text = item.title,
                        color = Color.White,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold,
                        maxLines = 3,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = "${item.year}",
                        color = Color(0xFF94A3B8),
                        fontSize = 10.sp
                    )
                }
            }

            if (!resolvedPosterUrl.isNullOrBlank() && !imageLoadFailed) {
                AsyncImage(
                    model = ImageRequest.Builder(context)
                        .data(resolvedPosterUrl)
                        .size(Size(360, 540))
                        .crossfade(true)
                        .build(),
                    contentDescription = item.title,
                    contentScale = ContentScale.Crop,
                    onError = { imageLoadFailed = true },
                    onSuccess = { imageLoadFailed = false },
                    modifier = Modifier.fillMaxSize()
                )
            }
            if (showTypeBadge && !resolvedPosterUrl.isNullOrBlank() && !imageLoadFailed) {
                Surface(
                    color = Color(0xBB070A12),
                    shape = RoundedCornerShape(6.dp),
                    modifier = Modifier
                        .align(Alignment.TopStart)
                        .padding(6.dp)
                ) {
                    Text(
                        text = if (item.isSeries) "SERIES" else "MOVIE",
                        color = FluxAccentCyan,
                        fontSize = 9.sp,
                        fontWeight = FontWeight.ExtraBold,
                        modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                    )
                }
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
            text = "${item.year} · ${if (item.isSeries) "Series" else "Movie"}",
            color = Color(0xFF94A3B8),
            fontSize = 11.sp
        )
    }
}

@Composable
private fun CategoryQuickJumpTile(
    label: String,
    posterUrl: String?,
    onClick: () -> Unit
) {
    val context = LocalContext.current
    var focused by remember { mutableStateOf(false) }
    val scale by animateFloatAsState(targetValue = if (focused) 1.06f else 1f, label = "QuickJumpScale")

    GlassSurface(
        modifier = Modifier
            .width(210.dp)
            .aspectRatio(16f / 9f)
            .scale(scale)
            .border(
                width = if (focused) 2.dp else 1.dp,
                color = if (focused) FluxAccentCyan else Color(0x33FFFFFF),
                shape = RoundedCornerShape(18.dp)
            )
            .onFocusChanged { focused = it.isFocused }
            .focusable()
            .clickable { onClick() },
        cornerRadius = 18.dp
    ) {
        Box(modifier = Modifier.fillMaxSize()) {
            if (!posterUrl.isNullOrBlank()) {
                AsyncImage(
                    model = ImageRequest.Builder(context)
                        .data(posterUrl)
                        .size(Size(360, 540))
                        .build(),
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .fillMaxSize()
                        .alpha(0.35f)
                )
            }
            Text(
                text = label,
                color = Color.White,
                fontWeight = FontWeight.Bold,
                fontSize = 14.sp,
                modifier = Modifier
                    .align(Alignment.BottomStart)
                    .padding(14.dp)
            )
        }
    }
}
