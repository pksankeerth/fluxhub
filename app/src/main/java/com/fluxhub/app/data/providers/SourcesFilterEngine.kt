package com.fluxhub.app.data.providers

/**
 * Pure filtering and sorting engine for the 6-pill Sources Drawer filter bar.
 */
data class SourcesFilterState(
    val selectedProviderTab: String = "All",
    val sortMode: String = "Addon order",
    val qualityFilter: String = "Any",
    val sourceRipFilter: String = "Any",
    val sizeFilter: String = "Any",
    val languageFilter: String = "Any",
    val typeFilter: String = "Any"
)

object SourcesFilterEngine {

    val SORT_OPTIONS = listOf("Addon order", "Most seeded", "Largest first", "Smallest first", "Highest quality", "Best Match")
    val QUALITY_OPTIONS = listOf("Any", "4K", "1080p", "720p", "SD")
    val SOURCE_OPTIONS = listOf("Any", "BluRay", "WEB-DL", "WEBRip", "Cam")
    val SIZE_OPTIONS = listOf("Any", "Under 2 GB", "2–10 GB", "10–30 GB", "Over 30 GB")
    val TYPE_OPTIONS = listOf("Any", "Cached Debrid", "Direct HTTP", "Plugin Extension", "Torrent", "Personal Server", "IPTV VOD", "Usenet")

    fun applyFiltersAndSort(
        allCandidates: List<StreamCandidate>,
        filter: SourcesFilterState,
        prefs: PlaybackPreferences = PlaybackPreferences()
    ): List<StreamCandidate> {
        val filtered = allCandidates.filter { cand ->
            val meta = cand.parsed ?: ReleaseMetadataParser.parse(cand.title, cand.sizeBytes)
            val tabOk = filter.selectedProviderTab == "All" ||
                cand.providerCategory.equals(filter.selectedProviderTab, ignoreCase = true) ||
                cand.sourceName.equals(filter.selectedProviderTab, ignoreCase = true)
            val qualityOk = filter.qualityFilter == "Any" || meta.qualityLabel.equals(filter.qualityFilter, ignoreCase = true)
            val ripOk = filter.sourceRipFilter == "Any" || meta.sourceRip.equals(filter.sourceRipFilter, ignoreCase = true)
            val sizeOk = filter.sizeFilter == "Any" || meta.sizeBucket == filter.sizeFilter
            val langOk = filter.languageFilter == "Any" || meta.languages.any { it.equals(filter.languageFilter, ignoreCase = true) }
            val typeOk = filter.typeFilter == "Any" || cand.sourceType.equals(filter.typeFilter, ignoreCase = true)

            tabOk && qualityOk && ripOk && sizeOk && langOk && typeOk
        }

        return when (filter.sortMode) {
            "Most seeded" -> filtered.sortedByDescending { maxOf(it.seeders, it.parsed?.seeders ?: 0) }
            "Largest first" -> filtered.sortedByDescending { maxOf(it.sizeBytes, it.parsed?.sizeBytes ?: 0L) }
            "Smallest first" -> filtered.sortedBy {
                val b = maxOf(it.sizeBytes, it.parsed?.sizeBytes ?: 0L)
                if (b <= 0L) Long.MAX_VALUE else b
            }
            "Highest quality" -> filtered.sortedByDescending {
                when (it.parsed?.qualityLabel ?: it.resolutionLabel) {
                    "4K" -> 4
                    "1080p" -> 3
                    "720p" -> 2
                    else -> 1
                }
            }
            "Best Match" -> filtered.sortedByDescending { BestStreamSelector.scoreStream(it, prefs) }
            else -> filtered // "Addon order"
        }
    }

    fun availableLanguagesWithCounts(candidates: List<StreamCandidate>): Map<String, Int> {
        val counts = linkedMapOf("Any" to candidates.size)
        val known = listOf("English", "Hindi", "Telugu", "Tamil", "Multi", "German", "Latino", "French", "Spanish")
        known.forEach { lang ->
            val c = candidates.count { cand ->
                val langs = cand.parsed?.languages ?: ReleaseMetadataParser.parse(cand.title).languages
                langs.any { it.equals(lang, ignoreCase = true) }
            }
            if (c > 0) counts[lang] = c
        }
        return counts
    }
}
