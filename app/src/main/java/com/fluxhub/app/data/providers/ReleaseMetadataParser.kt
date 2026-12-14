package com.fluxhub.app.data.providers

/**
 * Extracts structured quality, source rip, HDR, bit-depth, audio, video codec,
 * language, file size, seeder count, and cache/busy indicators from release titles.
 */
object ReleaseMetadataParser {

    private val SIZE_REGEX = Regex("""(\d+(?:\.\d+)?)\s*(TB|GB|MB)""", RegexOption.IGNORE_CASE)
    private val SEEDER_REGEX = Regex("""(?:👥|👤|S:|seeders?:?)\s*(\d+)""", RegexOption.IGNORE_CASE)

    fun parse(rawTitle: String, fallbackSizeBytes: Long = 0L): ParsedReleaseMetadata {
        val upper = rawTitle.uppercase()

        val qualityLabel = when {
            upper.contains("2160P") || upper.contains("4K") || upper.contains("UHD") -> "4K"
            upper.contains("1080P") -> "1080p"
            upper.contains("720P") -> "720p"
            upper.contains("480P") || upper.contains("CAM") || upper.contains("HDTS") || upper.contains("SD") -> "SD"
            else -> "1080p"
        }

        val sourceRip = when {
            upper.contains("CAM") || upper.contains("HDTS") || upper.contains("TELESYNC") || upper.contains("SCREENER") -> "Cam"
            upper.contains("BLURAY") || upper.contains("BLU-RAY") || upper.contains("BDRIP") || upper.contains("REMUX") -> "BluRay"
            upper.contains("WEB-DL") || upper.contains("WEBDL") -> "WEB-DL"
            upper.contains("WEBRIP") -> "WEBRip"
            else -> "Other"
        }

        val hdrBadges = buildList {
            if (upper.contains("DOLBY VISION") || Regex("""\bDV\b|\bDOVI\b""").containsMatchIn(upper)) {
                add("DOLBY VISION")
            }
            if (upper.contains("HDR10+") || upper.contains("HDR10") || Regex("""\bHDR\b""").containsMatchIn(upper)) {
                add("HDR10")
            }
        }

        val bitDepth = if (upper.contains("10BIT") || upper.contains("10-BIT") || upper.contains("HI10")) "10bit" else null

        val audioBadges = buildList {
            if (upper.contains("DDP") || upper.contains("EAC3") || upper.contains("DOLBY DIGITAL+")) add("DOLBY DIGITAL+")
            if (upper.contains("ATMOS")) add("ATMOS")
            if (upper.contains("TRUEHD")) add("TRUEHD")
            if (upper.contains("5.1")) add("5.1")
            if (upper.contains("7.1")) add("7.1")
        }

        val videoCodec = when {
            upper.contains("X265") || upper.contains("H265") || upper.contains("H.265") || upper.contains("HEVC") -> "H.265 HEVC"
            upper.contains("X264") || upper.contains("H264") || upper.contains("H.264") || upper.contains("AVC") -> "H.264 AVC"
            upper.contains("AV1") -> "AV1"
            else -> null
        }

        val languages = buildList {
            if (upper.contains("ENGLISH") || Regex("""\bENG\b""").containsMatchIn(upper)) add("English")
            if (upper.contains("HINDI") || Regex("""\bHIN\b""").containsMatchIn(upper)) add("Hindi")
            if (upper.contains("TELUGU") || Regex("""\bTEL\b""").containsMatchIn(upper)) add("Telugu")
            if (upper.contains("TAMIL") || Regex("""\bTAM\b""").containsMatchIn(upper)) add("Tamil")
            if (upper.contains("MULTI") || upper.contains("DUAL")) add("Multi")
            if (upper.contains("GERMAN") || Regex("""\bGER\b""").containsMatchIn(upper)) add("German")
            if (upper.contains("LATINO") || Regex("""\bLAT\b""").containsMatchIn(upper)) add("Latino")
            if (upper.contains("FRENCH") || Regex("""\bFRE\b""").containsMatchIn(upper)) add("French")
            if (upper.contains("SPANISH") || Regex("""\bSPA\b|\bESP\b""").containsMatchIn(upper)) add("Spanish")
        }.ifEmpty { listOf("English") }

        val parsedBytes = parseSizeBytes(rawTitle).let { if (it > 0L) it else fallbackSizeBytes }
        val sizeBucket = when {
            parsedBytes <= 0L -> "Any"
            parsedBytes < 2L * 1024L * 1024L * 1024L -> "Under 2 GB"
            parsedBytes <= 10L * 1024L * 1024L * 1024L -> "2–10 GB"
            parsedBytes <= 30L * 1024L * 1024L * 1024L -> "10–30 GB"
            else -> "Over 30 GB"
        }

        val seeders = SEEDER_REGEX.find(rawTitle)?.groupValues?.getOrNull(1)?.toIntOrNull() ?: 0
        val isCached = upper.contains("⚡") || upper.contains("CACHED") ||
            upper.contains("[RD+]") || upper.contains("[TB+]") || upper.contains("[AD+]") || upper.contains("[PM+]")

        val isBusyPlaceholder = upper.contains("RATE LIMIT") ||
            upper.contains("TOO MANY REQUESTS") ||
            upper.contains("SERVER BUSY") ||
            upper.contains("429") ||
            upper.contains("503")

        return ParsedReleaseMetadata(
            qualityLabel = qualityLabel,
            sourceRip = sourceRip,
            hdrBadges = hdrBadges,
            bitDepth = bitDepth,
            audioBadges = audioBadges,
            videoCodec = videoCodec,
            languages = languages,
            sizeBytes = parsedBytes,
            sizeBucket = sizeBucket,
            seeders = seeders,
            isCached = isCached,
            isBusyPlaceholder = isBusyPlaceholder
        )
    }

    fun parseSizeBytes(rawText: String): Long {
        val match = SIZE_REGEX.find(rawText) ?: return 0L
        val num = match.groupValues[1].toDoubleOrNull() ?: return 0L
        return when (match.groupValues[2].uppercase()) {
            "TB" -> (num * 1024.0 * 1024.0 * 1024.0 * 1024.0).toLong()
            "GB" -> (num * 1024.0 * 1024.0 * 1024.0).toLong()
            "MB" -> (num * 1024.0 * 1024.0).toLong()
            else -> 0L
        }
    }

    fun formatBytes(bytes: Long): String {
        if (bytes <= 0L) return "Stream"
        val gb = bytes / (1024.0 * 1024.0 * 1024.0)
        return if (gb >= 1.0) "%.1f GB".format(gb) else "${bytes / (1024L * 1024L)} MB"
    }
}
