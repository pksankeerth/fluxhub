package com.fluxhub.app.data.migration

import android.content.Context
import androidx.work.WorkManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File

/**
 * Safely removes lingering legacy CloudStream WorkManager jobs, cached repo directories,
 * and legacy preference keys on Dispatchers.IO while strictly preserving Stremio,
 * CredentialVault Debrid/Server tokens, and IPTV playlists.
 */
object LegacyCloudStreamCleanupMigration {

    private val LEGACY_WORK_TAGS = listOf(
        "cloudstream_repo_sync",
        "cloudstream_sync",
        "cs3_repo_sync",
        "legacy_repo_sync"
    )

    private val LEGACY_WORK_UNIQUE_NAMES = listOf(
        "CloudStreamRepoSync",
        "LegacyRepoSyncWorker",
        "CS3RepoSyncWork"
    )

    private val LEGACY_PREF_KEY_PREFIXES = listOf(
        "cloudstream_",
        "cs_repo_",
        "legacy_cloudstream_"
    )

    private val LEGACY_PREF_FILES = listOf(
        "cloudstream_repos",
        "legacy_cloudstream_prefs"
    )

    private const val MIGRATION_FLAG_KEY = "migration_v052_legacy_cs_cleanup_done"

    data class CleanupReport(
        val workCancelled: Boolean,
        val directoriesRemoved: Int,
        val legacyKeysRemoved: Int
    )

    suspend fun runIfNeeded(
        context: Context,
        workManagerProvider: (() -> WorkManager)? = { WorkManager.getInstance(context) }
    ): CleanupReport = withContext(Dispatchers.IO) {
        val settingsPrefs = context.getSharedPreferences("fluxhub_settings", Context.MODE_PRIVATE)
        if (settingsPrefs.getBoolean(MIGRATION_FLAG_KEY, false)) {
            return@withContext CleanupReport(
                workCancelled = false,
                directoriesRemoved = 0,
                legacyKeysRemoved = 0
            )
        }

        val workCancelled = runCatching {
            val wm = workManagerProvider?.invoke()
            if (wm != null) {
                LEGACY_WORK_TAGS.forEach { tag -> wm.cancelAllWorkByTag(tag) }
                LEGACY_WORK_UNIQUE_NAMES.forEach { name -> wm.cancelUniqueWork(name) }
                true
            } else {
                false
            }
        }.getOrDefault(false)

        var dirsRemoved = 0
        val legacyDirs = listOf(
            File(context.cacheDir, "cloudstream_repos"),
            File(context.filesDir, "cloudstream_repos"),
            File(context.filesDir, "cs_repos")
        )
        legacyDirs.forEach { dir ->
            if (dir.exists() && dir.deleteRecursively()) {
                dirsRemoved++
            }
        }

        var keysRemoved = 0
        // Clean only legacy keys in fluxhub_settings; never touch fluxhub_secure_vault, stremio_*, debrid_*, or iptv_*
        val allSettings = settingsPrefs.all.keys.toList()
        val editor = settingsPrefs.edit()
        allSettings.forEach { key ->
            if (LEGACY_PREF_KEY_PREFIXES.any { prefix -> key.startsWith(prefix, ignoreCase = true) }) {
                editor.remove(key)
                keysRemoved++
            }
        }
        editor.putBoolean(MIGRATION_FLAG_KEY, true).apply()

        LEGACY_PREF_FILES.forEach { prefName ->
            val legacyPrefs = context.getSharedPreferences(prefName, Context.MODE_PRIVATE)
            if (legacyPrefs.all.isNotEmpty()) {
                keysRemoved += legacyPrefs.all.size
                legacyPrefs.edit().clear().apply()
            }
        }

        CleanupReport(
            workCancelled = workCancelled,
            directoriesRemoved = dirsRemoved,
            legacyKeysRemoved = keysRemoved
        )
    }
}
