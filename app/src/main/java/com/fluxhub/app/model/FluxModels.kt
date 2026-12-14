package com.fluxhub.app.model

enum class NavSection(val label: String) {
    HOME("Home"),
    DISCOVER("Discover"),
    SEARCH("Search"),
    MOVIES("Movies"),
    SERIES("Series"),
    IPTV_VOD("IPTV VOD"),
    EMBY("Emby"),
    JELLYFIN("Jellyfin"),
    SILO("Silo"),
    WEBDAV("WebDAV"),
    MY_LIST("My List"),
    MEDIA_HUB("MediaHub"),
    SETTINGS("Settings")
}

enum class QualityTier(
    val badge: String,
    val ratingLabel: String,
    val isRecommended: Boolean
) {
    UHD_4K("READY TO WATCH", "Excellent", true),
    BLURAY_REMUX("READY TO WATCH", "Excellent", true),
    HD_1080P("READY TO WATCH", "Good", true),
    WEBRIP("VARIABLE QUALITY", "Variable", true),
    LOW_QUALITY_CAM("LOW QUALITY", "Greyed out", false),
    UNKNOWN("CHECKING", "Checking", true);

    companion object {
        fun classify(releaseTag: String): QualityTier {
            val tag = releaseTag.uppercase()
            return when {
                tag.contains("REMUX") -> BLURAY_REMUX
                tag.contains("2160P") || tag.contains("4K") -> UHD_4K
                tag.contains("1080P") || tag.contains("BLURAY") || tag.contains("WEB-DL") -> HD_1080P
                tag.contains("WEBRIP") -> WEBRIP
                tag.contains("CAM") || tag.contains("TS") || tag.contains("TELESYNC") || tag.contains("SCREENER") -> LOW_QUALITY_CAM
                else -> UNKNOWN
            }
        }
    }
}

data class MediaItem(
    val id: String,
    val title: String,
    val year: Int,
    val genre: String,
    val runtimeMinutes: Int,
    val synopsis: String,
    val qualityTier: QualityTier,
    val resolutionLabel: String,
    val editionLabel: String,
    val audioFormat: String,
    val fileSizeLabel: String,
    val sourceName: String,
    val streamUrl: String?,
    val isSeries: Boolean = false,
    val posterUrl: String? = null,
    val backdropUrl: String? = null,
    val imdbId: String? = null,
    val rating: Double = 7.4,
    val votes: Int = 1200,
    val language: String = "English"
)

enum class ServerType(val displayName: String) {
    JELLYFIN("Jellyfin"),
    EMBY("Emby"),
    SILO("Silo"),
    WEBDAV("WebDAV"),
    REAL_DEBRID("Real-Debrid"),
    TORBOX("TorBox"),
    ALL_DEBRID("AllDebrid"),
    PREMIUMIZE("Premiumize"),
    EASYNEWS("Easynews / Usenet"),
    STREMIO_ADDON("Stremio Add-on"),
    DIRECT_HTTP("Direct HTTP / Waterfall"),
    PLUGIN_REPO("Plugin Repository"),
    TORRENT_PROXY("Local Torrent Proxy")
}

data class ProviderProfile(
    val id: String,
    val name: String,
    val type: ServerType,
    val baseUrl: String,
    val enabled: Boolean = true,
    val statusText: String = "Configured"
)

data class SportChannelSource(
    val channelName: String,
    val language: String,
    val quality: String,
    val isConnected: Boolean,
    val streamUrl: String? = null
)

data class SportFixture(
    val id: String,
    val sport: String,
    val competition: String,
    val homeTeam: String,
    val awayTeam: String,
    val scoreSummary: String,
    val status: String,
    val channels: List<SportChannelSource>
)

data class AppReleaseInfo(
    val latestVersion: String,
    val releaseNotes: String,
    val apkDownloadUrl: String,
    val htmlReleaseUrl: String,
    val isUpdateAvailable: Boolean
)

data class UserProfile(
    val id: String,
    val name: String,
    val avatarColor: Long = 0xFF38BDF8L,
    val isKidsMode: Boolean = false,
    val pin: String? = null
) {
    val hasPin: Boolean get() = !pin.isNullOrBlank()
}
