package com.fluxhub.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.fluxhub.app.data.DiscoverFilterEngine
import com.fluxhub.app.data.DiscoverFilterState
import com.fluxhub.app.data.GenreFilterMode
import com.fluxhub.app.ui.theme.*

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun DiscoverFilterDrawer(
    draftState: DiscoverFilterState,
    matchingCount: Int,
    onUpdateDraft: (DiscoverFilterState) -> Unit,
    onApplyAndClose: () -> Unit,
    onClose: () -> Unit
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0x8803060C))
    ) {
        GlassSurface(
            modifier = Modifier
                .align(Alignment.CenterEnd)
                .fillMaxHeight()
                .widthIn(min = 380.dp, max = 460.dp)
                .padding(12.dp),
            cornerRadius = 24.dp,
            elevated = true
        ) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                // Header + top-right circular close button
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = "Filters",
                        color = Color.White,
                        fontSize = 20.sp,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.weight(1f)
                    )
                    TextButton(
                        onClick = {
                            onUpdateDraft(
                                draftState.copy(
                                    typeFilter = "All",
                                    includedGenres = emptySet(),
                                    excludedGenres = emptySet(),
                                    yearFilter = "All",
                                    languageFilter = "All"
                                )
                            )
                        }
                    ) {
                        Text("Reset", color = FluxAccentCyan, fontSize = 12.sp)
                    }
                    Surface(
                        color = Color(0x26FFFFFF),
                        shape = CircleShape,
                        modifier = Modifier
                            .size(36.dp)
                            .clickable { onClose() }
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(Icons.Rounded.Close, contentDescription = "Close Filters", tint = Color.White, modifier = Modifier.size(20.dp))
                        }
                    }
                }

                Column(
                    modifier = Modifier
                        .weight(1f)
                        .verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(14.dp)
                ) {
                    // Type Segmented Bar
                    Text("Type", color = FluxAccentCyan, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                        DiscoverFilterEngine.TYPE_OPTIONS.forEach { typeOpt ->
                            val selected = draftState.typeFilter == typeOpt
                            FilterChip(
                                selected = selected,
                                onClick = { onUpdateDraft(draftState.copy(typeFilter = typeOpt)) },
                                label = { Text(typeOpt, fontSize = 11.sp) }
                            )
                        }
                    }

                    // Genres Section with Boolean Mode Toggle
                    Text("Genres", color = FluxAccentCyan, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        GenreFilterMode.entries.forEach { mode ->
                            FilterChip(
                                selected = draftState.genreMode == mode,
                                onClick = { onUpdateDraft(draftState.copy(genreMode = mode)) },
                                label = { Text(mode.label, fontSize = 11.sp) }
                            )
                        }
                    }

                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        DiscoverFilterEngine.GENRE_OPTIONS.forEach { genre ->
                            val isIncluded = draftState.includedGenres.contains(genre)
                            val isExcluded = draftState.excludedGenres.contains(genre)
                            var focused by remember { mutableStateOf(false) }

                            val chipBg = when {
                                isIncluded -> FluxReadyEmerald.copy(alpha = 0.24f)
                                isExcluded -> FluxLowCoral.copy(alpha = 0.24f)
                                else -> Color(0x18FFFFFF)
                            }
                            val chipLabel = when {
                                isIncluded -> "✓ $genre"
                                isExcluded -> "− $genre"
                                else -> genre
                            }

                            Surface(
                                color = chipBg,
                                shape = CircleShape,
                                modifier = Modifier
                                    .border(
                                        width = if (focused) 1.5.dp else 1.dp,
                                        color = if (focused) FluxAccentCyan else Color(0x28FFFFFF),
                                        shape = CircleShape
                                    )
                                    .onFocusChanged { focused = it.isFocused }
                                    .focusable()
                                    .clickable {
                                        // Cycle: Neutral -> Include (✓) -> Exclude (−) -> Neutral
                                        when {
                                            !isIncluded && !isExcluded -> {
                                                onUpdateDraft(draftState.copy(includedGenres = draftState.includedGenres + genre))
                                            }
                                            isIncluded -> {
                                                onUpdateDraft(
                                                    draftState.copy(
                                                        includedGenres = draftState.includedGenres - genre,
                                                        excludedGenres = draftState.excludedGenres + genre
                                                    )
                                                )
                                            }
                                            else -> {
                                                onUpdateDraft(draftState.copy(excludedGenres = draftState.excludedGenres - genre))
                                            }
                                        }
                                    }
                            ) {
                                Text(
                                    text = chipLabel,
                                    color = Color.White,
                                    fontSize = 11.sp,
                                    fontWeight = if (isIncluded || isExcluded) FontWeight.Bold else FontWeight.Normal,
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)
                                )
                            }
                        }
                    }

                    // Release Year Chips
                    Text("Release Year", color = FluxAccentCyan, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        DiscoverFilterEngine.YEAR_OPTIONS.forEach { yearOpt ->
                            FilterChip(
                                selected = draftState.yearFilter == yearOpt,
                                onClick = { onUpdateDraft(draftState.copy(yearFilter = yearOpt)) },
                                label = { Text(yearOpt, fontSize = 11.sp) }
                            )
                        }
                    }
                }

                // Bottom Live Action Button
                Button(
                    onClick = onApplyAndClose,
                    colors = ButtonDefaults.buttonColors(containerColor = FluxAccentCyan),
                    shape = CircleShape,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(46.dp)
                ) {
                    Text(
                        text = "Show $matchingCount titles",
                        color = Color.Black,
                        fontWeight = FontWeight.ExtraBold,
                        fontSize = 14.sp
                    )
                }
            }
        }
    }
}
