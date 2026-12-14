package com.fluxhub.app.ui

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.fluxhub.app.data.DiscoverFilterEngine
import com.fluxhub.app.data.DiscoverFilterState
import com.fluxhub.app.model.MediaItem
import com.fluxhub.app.ui.theme.*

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

    val sourcePills = remember(activeSourceNames) {
        (listOf("All", "TMDB", "Collections") + activeSourceNames).distinct()
    }

    val filteredCatalog = remember(catalog, filterState, myListIds) {
        DiscoverFilterEngine.applyFiltersAndSort(catalog, filterState, myListIds)
    }

    val draftMatchingCount = remember(catalog, draftFilter, myListIds) {
        DiscoverFilterEngine.applyFiltersAndSort(catalog, draftFilter, myListIds).size
    }

    val activeFiltersBadge = DiscoverFilterEngine.activeFilterCount(filterState)

    Box(modifier = Modifier.fillMaxSize()) {
        Column(
            modifier = Modifier.fillMaxSize(),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            // Top Discovery Header
            GlassSurface(modifier = Modifier.fillMaxWidth(), cornerRadius = 20.dp, elevated = true) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Discover",
                                color = Color.White,
                                fontSize = 20.sp,
                                fontWeight = FontWeight.ExtraBold
                            )
                            Text(
                                text = "Movies and TV shows · ${filteredCatalog.size} titles",
                                color = Color(0xFF94A3B8),
                                fontSize = 12.sp
                            )
                        }
                    }

                    // Row 1: Catalog Source Pills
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

                    // Row 2: Sort Pills + Search Discover + Filters Button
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
                            DiscoverFilterEngine.SORT_OPTIONS.forEach { sortOpt ->
                                FilterChip(
                                    selected = filterState.sortMode == sortOpt,
                                    onClick = { onFilterStateChange(filterState.copy(sortMode = sortOpt)) },
                                    label = { Text(sortOpt, fontSize = 11.sp) }
                                )
                            }
                        }

                        OutlinedTextField(
                            value = filterState.searchQuery,
                            onValueChange = { onFilterStateChange(filterState.copy(searchQuery = it)) },
                            placeholder = { Text("Search Discover", fontSize = 12.sp) },
                            leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null, modifier = Modifier.size(18.dp)) },
                            trailingIcon = { Icon(Icons.Rounded.Mic, contentDescription = "Voice Search", modifier = Modifier.size(18.dp)) },
                            singleLine = true,
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier.width(220.dp)
                        )

                        Button(
                            onClick = {
                                draftFilter = filterState
                                showFilterDrawer = true
                            },
                            colors = ButtonDefaults.buttonColors(containerColor = FluxAccentCyan),
                            shape = CircleShape
                        ) {
                            Icon(Icons.Rounded.Tune, contentDescription = null, tint = Color.Black, modifier = Modifier.size(16.dp))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text(
                                text = if (activeFiltersBadge > 0) "Filters ($activeFiltersBadge)" else "Filters",
                                color = Color.Black,
                                fontWeight = FontWeight.Bold,
                                fontSize = 12.sp
                            )
                        }
                    }
                }
            }

            // 6-Column TV Poster Grid
            val pagedItems = filteredCatalog.take(visibleLimit)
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
