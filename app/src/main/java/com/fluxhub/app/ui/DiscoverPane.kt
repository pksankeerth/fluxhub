package com.fluxhub.app.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.FilterList
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.fluxhub.app.data.DiscoverFilterEngine
import com.fluxhub.app.data.DiscoverFilterState
import com.fluxhub.app.model.MediaItem
import com.fluxhub.app.ui.theme.FluxAccentCyan

@OptIn(ExperimentalComposeUiApi::class)
@Composable
fun DiscoverPane(
    catalog: List<MediaItem>,
    myListIds: Set<String>,
    activeSourceNames: List<String>,
    filterState: DiscoverFilterState,
    onFilterStateChange: (DiscoverFilterState) -> Unit,
    onSelectMedia: (MediaItem) -> Unit
) {
    var showFilterDrawer by remember { mutableStateOf(false) }
    var draftFilter by remember(filterState) { mutableStateOf(filterState) }
    var visibleLimit by remember(filterState) { mutableIntStateOf(36) }

    val filtersFocusRequester = remember { FocusRequester() }
    val searchPillFocusRequester = remember { FocusRequester() }

    val sourcePills = remember(activeSourceNames) {
        (listOf("All", "TMDB", "Collections", "Emby", "Jellyfin", "Silo", "WebDAV") + activeSourceNames).distinct()
    }

    val filteredCatalog = remember(catalog, filterState, myListIds) {
        DiscoverFilterEngine.applyFiltersAndSort(catalog, filterState, myListIds).distinctBy { it.id }
    }

    val draftMatchingCount = remember(catalog, draftFilter, myListIds) {
        DiscoverFilterEngine.applyFiltersAndSort(catalog, draftFilter, myListIds).distinctBy { it.id }.size
    }

    val activeFiltersBadge = DiscoverFilterEngine.activeFilterCount(filterState)

    Box(modifier = Modifier.fillMaxSize()) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(top = 6.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            // Frameless Discovery Header
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    text = "Discover",
                    color = Color.White,
                    fontSize = 22.sp,
                    fontWeight = FontWeight.ExtraBold
                )
                Text(
                    text = "Movies and TV shows · ${filteredCatalog.size} titles",
                    color = Color(0xFF94A3B8),
                    fontSize = 12.sp
                )
            }

            // Row 1: Catalog Source Filter Chips
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                sourcePills.forEach { src ->
                    FilterChip(
                        selected = filterState.sourceFilter == src,
                        onClick = { onFilterStateChange(filterState.copy(sourceFilter = src)) },
                        label = { Text(src, fontSize = 12.sp) }
                    )
                }
            }

            // Row 2: Sort Pills + Click-to-Activate Search Pill + Explicit Filters Focus Bridge
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Row(
                    modifier = Modifier
                        .weight(1f)
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    DiscoverFilterEngine.SORT_OPTIONS.forEachIndexed { idx, sortOpt ->
                        val isLastSort = idx == DiscoverFilterEngine.SORT_OPTIONS.lastIndex
                        FilterChip(
                            selected = filterState.sortMode == sortOpt,
                            onClick = { onFilterStateChange(filterState.copy(sortMode = sortOpt)) },
                            label = { Text(sortOpt, fontSize = 11.sp) },
                            modifier = if (isLastSort) {
                                Modifier.focusProperties { right = searchPillFocusRequester }
                            } else {
                                Modifier
                            }
                        )
                    }
                }

                NonTrappingSearchPill(
                    query = filterState.searchQuery,
                    placeholder = "Search Discover",
                    onQueryChange = { onFilterStateChange(filterState.copy(searchQuery = it)) },
                    modifier = Modifier
                        .width(210.dp)
                        .focusRequester(searchPillFocusRequester)
                        .focusProperties { right = filtersFocusRequester }
                )

                OutlinedButton(
                    onClick = {
                        draftFilter = filterState
                        showFilterDrawer = true
                    },
                    border = BorderStroke(1.5.dp, FluxAccentCyan),
                    shape = CircleShape,
                    colors = ButtonDefaults.outlinedButtonColors(
                        containerColor = if (activeFiltersBadge > 0) FluxAccentCyan.copy(alpha = 0.2f) else Color(0x18FFFFFF)
                    ),
                    modifier = Modifier.focusRequester(filtersFocusRequester)
                ) {
                    Icon(Icons.Rounded.FilterList, contentDescription = null, tint = FluxAccentCyan, modifier = Modifier.size(16.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = if (activeFiltersBadge > 0) "Filters ($activeFiltersBadge)" else "Filters",
                        color = Color.White,
                        fontWeight = FontWeight.Bold,
                        fontSize = 12.sp
                    )
                }
            }

            // 6-Column TV Poster Grid
            val pagedItems = filteredCatalog.take(visibleLimit)
            val firstGridPosterFocusRequester = remember { FocusRequester() }
            LaunchedEffect(filterState.sourceFilter, filterState.sortMode, filterState.typeFilter) {
                if (pagedItems.isNotEmpty()) {
                    runCatching { firstGridPosterFocusRequester.requestFocus() }
                }
            }
            LazyVerticalGrid(
                columns = GridCells.Fixed(6),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
                contentPadding = PaddingValues(bottom = 32.dp),
                modifier = Modifier.fillMaxSize()
            ) {
                itemsIndexed(pagedItems, key = { _, item -> "disc_${item.id}" }) { index, media ->
                    if (index >= pagedItems.size - 6 && visibleLimit < filteredCatalog.size) {
                        LaunchedEffect(pagedItems.size) {
                            visibleLimit += 36
                        }
                    }
                    BoundedPosterCard(
                        item = media,
                        showTypeBadge = true,
                        modifier = if (index == 0) Modifier.focusRequester(firstGridPosterFocusRequester) else Modifier,
                        onClick = { onSelectMedia(media) }
                    )
                }
            }
        }

        if (showFilterDrawer) {
            DiscoverFilterDrawer(
                draftState = draftFilter,
                matchingCount = draftMatchingCount,
                onUpdateDraft = { draftFilter = it },
                onApplyAndClose = {
                    onFilterStateChange(draftFilter)
                    showFilterDrawer = false
                },
                onClose = { showFilterDrawer = false }
            )
        }
    }
}
