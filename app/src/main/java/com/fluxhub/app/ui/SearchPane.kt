package com.fluxhub.app.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.fluxhub.app.model.MediaItem
import com.fluxhub.app.ui.theme.FluxAccentCyan

/**
 * Click-to-activate Search + Voice Mic pill.
 * By default renders as a non-editable D-pad button so navigating across it
 * never traps focus or opens the soft keyboard. Pressing OK activates editing;
 * pressing Back exits editing back to button mode.
 */
@Composable
fun NonTrappingSearchPill(
    query: String,
    placeholder: String,
    onQueryChange: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    var isEditing by remember { mutableStateOf(false) }
    var isFocused by remember { mutableStateOf(false) }
    val textFieldFocus = remember { FocusRequester() }
    val pillFocus = remember { FocusRequester() }

    if (isEditing) {
        BackHandler {
            isEditing = false
            runCatching { pillFocus.requestFocus() }
        }
        LaunchedEffect(Unit) {
            runCatching { textFieldFocus.requestFocus() }
        }
    }

    Row(
        modifier = modifier
            .height(40.dp)
            .clip(CircleShape)
            .background(Color(0x1EFFFFFF))
            .border(
                width = if (isFocused || isEditing) 1.5.dp else 1.dp,
                color = if (isFocused || isEditing) FluxAccentCyan else Color(0x33FFFFFF),
                shape = CircleShape
            )
            .then(
                if (!isEditing) {
                    Modifier
                        .focusRequester(pillFocus)
                        .onFocusChanged { isFocused = it.isFocused }
                        .focusable()
                        .clickable { isEditing = true }
                } else {
                    Modifier
                }
            )
            .padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(
            imageVector = Icons.Rounded.Search,
            contentDescription = null,
            tint = if (isFocused || isEditing) FluxAccentCyan else Color(0xFF94A3B8),
            modifier = Modifier.size(18.dp)
        )
        Spacer(modifier = Modifier.width(8.dp))
        Box(modifier = Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
            if (isEditing) {
                BasicTextField(
                    value = query,
                    onValueChange = onQueryChange,
                    singleLine = true,
                    textStyle = TextStyle(color = Color.White, fontSize = 13.sp),
                    cursorBrush = SolidColor(FluxAccentCyan),
                    modifier = Modifier
                        .fillMaxWidth()
                        .focusRequester(textFieldFocus)
                )
            } else {
                Text(
                    text = query.ifBlank { placeholder },
                    color = if (query.isBlank()) Color(0xFF94A3B8) else Color.White,
                    fontSize = 13.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
        }
        if (isEditing) {
            IconButton(
                onClick = {
                    isEditing = false
                    runCatching { pillFocus.requestFocus() }
                },
                modifier = Modifier.size(24.dp)
            ) {
                Icon(Icons.Rounded.Close, contentDescription = "Done Searching", tint = Color.White, modifier = Modifier.size(16.dp))
            }
        } else {
            Icon(
                imageVector = Icons.Rounded.Mic,
                contentDescription = "Voice Search",
                tint = Color(0xFF94A3B8),
                modifier = Modifier.size(18.dp)
            )
        }
    }
}

@Composable
fun SearchPane(
    catalog: List<MediaItem>,
    onSelectMedia: (MediaItem) -> Unit
) {
    var query by remember { mutableStateOf("") }
    var typeTab by remember { mutableStateOf("All") }

    val filtered = remember(catalog, query, typeTab) {
        catalog.filter { item ->
            val typeOk = when (typeTab) {
                "Movies" -> !item.isSeries
                "Series" -> item.isSeries
                else -> true
            }
            val queryOk = query.isBlank() ||
                item.title.contains(query, ignoreCase = true) ||
                item.genre.contains(query, ignoreCase = true)
            typeOk && queryOk
        }.distinctBy { it.id }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(top = 6.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Text(
                text = "Search",
                color = Color.White,
                fontSize = 22.sp,
                fontWeight = FontWeight.ExtraBold
            )
            NonTrappingSearchPill(
                query = query,
                placeholder = "Click to search movies, series, genres...",
                onQueryChange = { query = it },
                modifier = Modifier.weight(1f)
            )
        }

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("All", "Movies", "Series").forEach { tab ->
                FilterChip(
                    selected = typeTab == tab,
                    onClick = { typeTab = tab },
                    label = { Text(tab, fontSize = 12.sp) }
                )
            }
        }

        LazyVerticalGrid(
            columns = GridCells.Fixed(6),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
            contentPadding = PaddingValues(bottom = 32.dp),
            modifier = Modifier.fillMaxSize()
        ) {
            items(filtered, key = { "search_${it.id}" }) { media ->
                BoundedPosterCard(
                    item = media,
                    showTypeBadge = true,
                    onClick = { onSelectMedia(media) }
                )
            }
        }
    }
}
