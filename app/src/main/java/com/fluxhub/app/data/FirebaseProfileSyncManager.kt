package com.fluxhub.app.data

import android.content.Context
import com.fluxhub.app.model.UserProfile
import kotlinx.coroutines.flow.StateFlow

/**
 * Unified coordinator adapting FLOX-style multi-user profiles with
 * FirebaseCloudSyncService and WebDavSyncManager (fluxhub_config.json).
 */
class FirebaseProfileSyncManager(
    private val context: Context,
    val profileManager: ProfileManager = ProfileManager(context),
    val cloudSync: FirebaseCloudSyncService = FirebaseCloudSyncService(context),
    val webDavSync: WebDavSyncManager = WebDavSyncManager()
) {
    val activeProfile: StateFlow<UserProfile> = profileManager.activeProfile
    val allProfiles: StateFlow<List<UserProfile>> = profileManager.profiles
    val cloudState: StateFlow<CloudSyncState> = cloudSync.state

    suspend fun syncActiveProfile(): Result<String> {
        val profileId = activeProfile.value.id
        return cloudSync.syncNow(profileId)
    }

    suspend fun backupViaWebDav(url: String, username: String, password: String): Result<Unit> {
        return webDavSync.pushConfig(context, url, username, password, activeProfile.value.id)
    }

    suspend fun restoreViaWebDav(url: String, username: String, password: String): Result<Int> {
        return webDavSync.pullConfig(context, url, username, password, activeProfile.value.id)
    }
}
