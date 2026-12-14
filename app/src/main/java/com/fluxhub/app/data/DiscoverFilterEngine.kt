package com.fluxhub.app.data

import com.fluxhub.app.model.MediaItem

enum class GenreFilterMode(val label: String) {
    ANY_OR("✓ Any (OR)"),
    MUST_HAVE_AND("Must have (AND)"),
    EXCLUDE_NOT("− Exclude (NOT)")
}

data class DiscoverFilterState(
    val sourceFilter: String = "All",
    val sortMode: String = "Popular",
    val searchQuery: String = "",
    val typeFilter: String = "All",
    val genreMode: GenreFilterMode = GenreFilterMode.ANY_OR,
    val includedGenres: Set<String> = emptySet(),
    val excludedGenres: Set<String> = emptySet(),
    val yearFilter: String = "All",
    val languageFilter: String = "All"
)

object DiscoverFilterEngine {

    val SORT_OPTIONS = listOf("Popular", "Top rated", "Updated", "Newest", "Most voted", "A–Z", "Oldest")
    val TYPE_OPTIONS = listOf("All", "Movies", "TV Shows", "Shorts")
    val YEAR_OPTIONS = listOf("All", "This year", "2020s", "2010s", "2000s", "1990s", "Older")
    val GENRE_OPTIONS = listOf(
        "Action", "Adventure", "Animation", "Comedy", "Crime",
        "Documentary", "Drama", "Family", "Fantasy", "History",
        "Horror", "Kids", "Music", "Mystery", "Reality",
        "Romance", "Sci-Fi", "Thriller", "War", "Western"
    )

    fun activeFilterCount(state: DiscoverFilterState): Int {
        var count = 0
        if (state.typeFilter != "All") count++
        if (state.yearFilter != "All") count++
        if (state.languageFilter != "All") count++
        count += state.includedGenres.size
        count += state.excludedGenres.size
        return count
    }

    fun applyFiltersAndSort(
        catalog: List<MediaItem>,
        state: DiscoverFilterState,
        myListIds: Set<String> = emptySet(),
        currentYear: Int = 2026
    ): List<MediaItem> {
        val filtered = catalog.filter { item ->
            val sourceOk = when (state.sourceFilter) {
                "All" -> true
                "TMDB" -> item.sourceName.contains("TMDB", ignoreCase = true)
                "Collections" -> myListIds.contains(item.id)
                else -> item.sourceName.contains(state.sourceFilter, ignoreCase = true)
            }

            val typeOk = when (state.typeFilter) {
                "Movies" -> !item.isSeries
                "TV Shows" -> item.isSeries
                "Shorts" -> item.runtimeMinutes in 1..40
                else -> true
            }

            val searchOk = state.searchQuery.isBlank() ||
                item.title.contains(state.searchQuery, ignoreCase = true) ||
                item.genre.contains(state.searchQuery, ignoreCase = true)

            val langOk = state.languageFilter == "All" ||
                item.language.equals(state.languageFilter, ignoreCase = true)

            val yearOk = when (state.yearFilter) {
                "This year" -> item.year == currentYear
                "2020s" -> item.year in 2020..2029
                "2010s" -> item.year in 2010..2019
                "2000s" -> item.year in 2000..2009
                "1990s" -> item.year in 1990..1999
                "Older" -> item.year < 1990
                else -> true
            }

            val itemGenresLower = item.genre.lowercase()
            val matchesGenre = { g: String ->
                val gl = g.lowercase()
                itemGenresLower.contains(gl) || (gl == "sci-fi" && itemGenresLower.contains("science fiction"))
            }

            val notExcluded = state.excludedGenres.none { matchesGenre(it) }
            val includedOk = if (state.includedGenres.isEmpty()) {
                true
            } else {
                when (state.genreMode) {
                    GenreFilterMode.ANY_OR -> state.includedGenres.any { matchesGenre(it) }
                    GenreFilterMode.MUST_HAVE_AND -> state.includedGenres.all { matchesGenre(it) }
                    GenreFilterMode.EXCLUDE_NOT -> state.includedGenres.none { matchesGenre(it) }
                }
            }

            sourceOk && typeOk && searchOk && langOk && yearOk && notExcluded && includedOk
        }

        return when (state.sortMode) {
            "Top rated" -> filtered.sortedByDescending { it.rating }
            "Newest" -> filtered.sortedByDescending { it.year }
            "Oldest" -> filtered.sortedBy { it.year }
            "Most voted" -> filtered.sortedByDescending { it.votes }
            "A–Z" -> filtered.sortedBy { it.title.lowercase() }
            "Updated" -> filtered.sortedByDescending { it.id }
            else -> filtered // "Popular"
        }
    }
}
