package com.fluxhub.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.fluxhub.app.data.providers.PlaybackPreferences
import com.fluxhub.app.data.providers.ReleaseMetadataParser
import com.fluxhub.app.data.providers.SourcesFilterEngine
import com.fluxhub.app.data.providers.SourcesFilterState
import com.fluxhub.app.data.providers.StreamCandidate
import com.fluxhub.app.ui.theme.*

/**
 * Full-height translucent glass slide-over Sources Drawer with provider tabs,
 * 6 D-pad dropdown filter pills with live counts, and rich release cards.
 */
@Composable
fun SlideOverSourcesDrawer(
    title: String,
    allCandidates: List<StreamCandidate>,
    isLoading: Boolean,
    playbackPrefs: PlaybackPreferences,
    onSelectCandidate: (StreamCandidate, List<StreamCandidate>) -> Unit,
    onOpenVlc: (StreamCandidate) -> Unit,
    onClose: () -> Unit
) {
    var filterState by remember { mutableStateOf(SourcesFilterState()) }

    val filteredCandidates = remember(allCandidates, filterState, playbackPrefs) {
        SourcesFilterEngine.applyFiltersAndSort(allCandidates, filterState, playbackPrefs)
    }

    val providerTabs = remember(allCandidates) {
        val categories = listOf(
            "Debrid Indexers",
            "Direct HTTP",
            "Usenet",
            "Plugin Extensions",
            "Emby / Jellyfin",
            "IPTV VOD"
        )
        val tabList = mutableListOf("All" to allCandidates.size)
        categories.forEach { cat ->
            val count = allCandidates.count { it.providerCategory.equals(cat, ignoreCase = true) }
            if (count > 0) tabList.add(cat to count)
        }
        tabList
    }

    val languageCounts = remember(allCandidates) {
        SourcesFilterEngine.availableLanguagesWithCounts(allCandidates)
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0x9903060C))
    ) {
        GlassSurface(
            modifier = Modifier
                .align(Alignment.CenterEnd)
                .fillMaxHeight()
                .fillMaxWidth(0.92f)
                .padding(12.dp),
            cornerRadius = 24.dp,
            elevated = true
        ) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                // Header
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
                    IconButton(onClick = onClose) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                            contentDescription = "Back",
                            tint = Color.White
                        )
                    }
                    Spacer(modifier = Modifier.width(6.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                text = "Sources",
                                color = Color.White,
                                fontSize = 20.sp,
                                fontWeight = FontWeight.Bold
                            )
                            Spacer(modifier = Modifier.width(10.dp))
                            Surface(
                                color = FluxAccentCyan.copy(alpha = 0.2f),
                                shape = CircleShape
                            ) {
                                Text(
                                    text = "${filteredCandidates.size}",
                                    color = FluxAccentCyan,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 3.dp)
                                )
                            }
                            if (isLoading) {
                                Spacer(modifier = Modifier.width(10.dp))
                                CircularProgressIndicator(
                                    modifier = Modifier.size(16.dp),
                                    strokeWidth = 2.dp,
                                    color = FluxAccentCyan
                                )
                            }
                        }
                        Text(
                            text = title,
                            color = Color(0xFF94A3B8),
                            fontSize = 12.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }

                // Horizontal Provider Tabs with active cyan underline
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    providerTabs.forEach { (tabName, count) ->
                        val active = filterState.selectedProviderTab == tabName
                        Column(
                            modifier = Modifier
                                .clip(RoundedCornerShape(10.dp))
                                .focusable()
                                .clickable { filterState = filterState.copy(selectedProviderTab = tabName) }
                                .padding(horizontal = 10.dp, vertical = 6.dp),
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            Text(
                                text = "$tabName ($count)",
                                color = if (active) Color.White else Color(0xFF94A3B8),
                                fontWeight = if (active) FontWeight.Bold else FontWeight.Medium,
                                fontSize = 13.sp
                            )
                            Spacer(modifier = Modifier.height(4.dp))
                            Box(
                                modifier = Modifier
                                    .width(40.dp)
                                    .height(2.5.dp)
                                    .background(if (active) FluxAccentCyan else Color.Transparent)
                            )
                        }
                    }
                }

                // 6 D-Pad Dropdown Filter Pills
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    FilterDropdownPill(
                        label = "⇅ ${filterState.sortMode}",
                        options = SourcesFilterEngine.SORT_OPTIONS.map { it to allCandidates.size },
                        selectedOption = filterState.sortMode,
                        onSelect = { filterState = filterState.copy(sortMode = it) }
                    )

                    FilterDropdownPill(
                        label = if (filterState.qualityFilter == "Any") "Quality" else filterState.qualityFilter,
                        options = SourcesFilterEngine.QUALITY_OPTIONS.map { opt ->
                            opt to if (opt == "Any") allCandidates.size else allCandidates.count {
                                (it.parsed?.qualityLabel ?: it.resolutionLabel).equals(opt, true)
                            }
                        },
                        selectedOption = filterState.qualityFilter,
                        onSelect = { filterState = filterState.copy(qualityFilter = it) }
                    )

                    FilterDropdownPill(
                        label = if (filterState.sourceRipFilter == "Any") "Source" else filterState.sourceRipFilter,
                        options = SourcesFilterEngine.SOURCE_OPTIONS.map { opt ->
                            opt to if (opt == "Any") allCandidates.size else allCandidates.count {
                                (it.parsed?.sourceRip ?: it.editionLabel).equals(opt, true)
                            }
                        },
                        selectedOption = filterState.sourceRipFilter,
                        onSelect = { filterState = filterState.copy(sourceRipFilter = it) }
                    )

                    FilterDropdownPill(
                        label = if (filterState.sizeFilter == "Any") "Size" else filterState.sizeFilter,
                        options = SourcesFilterEngine.SIZE_OPTIONS.map { opt ->
                            opt to if (opt == "Any") allCandidates.size else allCandidates.count {
                                it.parsed?.sizeBucket == opt
                            }
                        },
                        selectedOption = filterState.sizeFilter,
                        onSelect = { filterState = filterState.copy(sizeFilter = it) }
                    )

                    FilterDropdownPill(
                        label = if (filterState.languageFilter == "Any") "Language" else filterState.languageFilter,
                        options = languageCounts.entries.map { it.key to it.value },
                        selectedOption = filterState.languageFilter,
                        onSelect = { filterState = filterState.copy(languageFilter = it) }
                    )

                    FilterDropdownPill(
                        label = if (filterState.typeFilter == "Any") "Type" else filterState.typeFilter,
                        options = SourcesFilterEngine.TYPE_OPTIONS.map { opt ->
                            opt to if (opt == "Any") allCandidates.size else allCandidates.count {
                                it.sourceType.equals(opt, true)
                            }
                        },
                        selectedOption = filterState.typeFilter,
                        onSelect = { filterState = filterState.copy(typeFilter = it) }
                    )
                }

                // Release Cards List
                if (filteredCandidates.isEmpty()) {
                    GlassSurface(modifier = Modifier.fillMaxWidth(), cornerRadius = 18.dp) {
                        Text(
                            text = when {
                                isLoading -> "Resolving best stream across 52 built-in & enabled sources..."
                                allCandidates.isEmpty() -> "No streams indexed yet for this title"
                                else -> "No streams match the current filter criteria. Try resetting filters."
                            },
                            color = Color(0xFF94A3B8),
                            fontSize = 13.sp,
                            modifier = Modifier.padding(18.dp)
                        )
                    }
                } else {
                    LazyColumn(
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                        contentPadding = PaddingValues(bottom = 16.dp),
                        modifier = Modifier.fillMaxSize()
                    ) {
                        items(filteredCandidates, key = { it.id }) { candidate ->
                            ReleaseCandidateCard(
                                candidate = candidate,
                                onPlay = { onSelectCandidate(candidate, filteredCandidates.take(5)) },
                                onOpenVlc = { onOpenVlc(candidate) }
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun FilterDropdownPill(
    label: String,
    options: List<Pair<String, Int>>,
    selectedOption: String,
    onSelect: (String) -> Unit
) {
    var expanded by remember { mutableStateOf(false) }
    var isFocused by remember { mutableStateOf(false) }

    Box {
        Surface(
            color = if (selectedOption != "Any" && !label.startsWith("⇅ Addon")) {
                FluxAccentCyan.copy(alpha = 0.22f)
            } else {
                Color(0x1EFFFFFF)
            },
            shape = CircleShape,
            modifier = Modifier
                .border(
                    width = if (isFocused) 1.5.dp else 1.dp,
                    color = if (isFocused) FluxAccentCyan else Color(0x33FFFFFF),
                    shape = CircleShape
                )
                .onFocusChanged { isFocused = it.isFocused }
                .focusable()
                .clickable { expanded = true }
        ) {
            Row(
                modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "$label ▾",
                    color = Color.White,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold
                )
            }
        }

        DropdownMenu(
            expanded = expanded,
            onDismissRequest = { expanded = false }
        ) {
            options.forEach { (optionName, count) ->
                val isSelected = optionName == selectedOption
                DropdownMenuItem(
                    text = {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = if (isSelected) "✓ $optionName" else optionName,
                                fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Normal,
                                color = if (isSelected) FluxAccentCyan else Color.White
                            )
                            Spacer(modifier = Modifier.width(12.dp))
                            Text(
                                text = "$count",
                                fontSize = 11.sp,
                                color = Color(0xFF94A3B8)
                            )
                        }
                    },
                    onClick = {
                        onSelect(optionName)
                        expanded = false
                    }
                )
            }
        }
    }
}

@Composable
private fun ReleaseCandidateCard(
    candidate: StreamCandidate,
    onPlay: () -> Unit,
    onOpenVlc: () -> Unit
) {
    val meta = candidate.parsed ?: ReleaseMetadataParser.parse(candidate.title, candidate.sizeBytes)
    var isFocused by remember { mutableStateOf(false) }

    val badges = buildList {
        add(meta.qualityLabel to FluxAccentCyan)
        meta.hdrBadges.forEach { add(it to FluxWarnAmber) }
        if (meta.sourceRip != "Other") add(meta.sourceRip.uppercase() to Color(0xFF94A3B8))
        meta.bitDepth?.let { add(it to Color(0xFFCBD5E1)) }
        meta.audioBadges.forEach { add(it to FluxReadyEmerald) }
        meta.videoCodec?.let { add(it to Color(0xFF818CF8)) }
    }

    GlassSurface(
        modifier = Modifier
            .fillMaxWidth()
            .border(
                width = if (isFocused) 1.5.dp else 0.dp,
                color = if (isFocused) FluxAccentCyan else Color.Transparent,
                shape = RoundedCornerShape(18.dp)
            )
            .onFocusChanged { isFocused = it.isFocused }
            .focusable()
            .clickable { onPlay() },
        cornerRadius = 18.dp
    ) {
        Row(
            modifier = Modifier.padding(14.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            // Provider monogram badge
            Box(
                modifier = Modifier
                    .size(44.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(FluxAccentCyan.copy(alpha = 0.16f)),
                contentAlignment = Alignment.Center
            ) {
                Text(
                    text = candidate.sourceName.take(2).uppercase(),
                    color = FluxAccentCyan,
                    fontWeight = FontWeight.ExtraBold,
                    fontSize = 14.sp
                )
            }

            Spacer(modifier = Modifier.width(12.dp))

            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                Text(
                    text = candidate.title,
                    color = Color.White,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )

                Row(
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = candidate.sourceName,
                        color = FluxAccentCyan,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold
                    )
                    if (meta.isCached || candidate.isCached) {
                        Text(
                            text = "⚡ Cached",
                            color = FluxReadyEmerald,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }
                    if (candidate.latencyMs > 0L) {
                        Text(
                            text = "${candidate.latencyMs}ms",
                            color = Color(0xFF94A3B8),
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Medium
                        )
                    }
                    if (maxOf(candidate.seeders, meta.seeders) > 0) {
                        Text(
                            text = "👥 ${maxOf(candidate.seeders, meta.seeders)}",
                            color = Color(0xFFCBD5E1),
                            fontSize = 11.sp
                        )
                    }
                    Text(
                        text = "💾 ${candidate.fileSizeLabel}",
                        color = Color(0xFFCBD5E1),
                        fontSize = 11.sp
                    )
                }

                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    badges.forEach { (badgeText, badgeColor) ->
                        Surface(
                            color = badgeColor.copy(alpha = 0.16f),
                            shape = RoundedCornerShape(6.dp)
                        ) {
                            Text(
                                text = badgeText,
                                color = badgeColor,
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                            )
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.width(8.dp))

            OutlinedButton(
                onClick = onOpenVlc,
                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)
            ) {
                Text("VLC", fontSize = 11.sp)
            }
        }
    }
}
