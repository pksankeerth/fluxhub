package com.fluxhub.app.data

import android.content.Context
import com.fluxhub.app.data.db.FluxHubDatabase
import com.fluxhub.app.data.providers.PluginRepoManager
import com.fluxhub.app.data.providers.ProviderConfigStore
import com.fluxhub.app.model.UserProfile
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.database.FirebaseDatabase
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.SetOptions
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.withContext
import kotlin.coroutines.resume
import kotlin.coroutines.suspendCoroutine

data class FirebaseUiState(
    val isInitialized: Boolean = false,
    val isSignedIn: Boolean = false,
    val uid: String = "",
    val email: String = "",
    val lastSyncLabel: String = "Not synced yet"
)

/**
 * Primary Firebase-first sync manager backed by google-services.json
 * (FirebaseAuth + Firestore + Realtime Database), coordinating multi-user Profiles,
 * Connections, My List, Phone QR "Link to TV" pairing, and optional WebDAV backup.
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

    private val _firebaseUiState = MutableStateFlow(FirebaseUiState())
    val firebaseUiState: StateFlow<FirebaseUiState> = _firebaseUiState.asStateFlow()

    init {
        initFirebaseSafely()
    }

    fun initFirebaseSafely(): Boolean {
        return runCatching {
            if (FirebaseApp.getApps(context).isEmpty()) {
                FirebaseApp.initializeApp(context)
            }
            val auth = FirebaseAuth.getInstance()
            val user = auth.currentUser
            _firebaseUiState.value = _firebaseUiState.value.copy(
                isInitialized = true,
                isSignedIn = user != null,
                uid = user?.uid.orEmpty(),
                email = user?.email.orEmpty()
            )
            true
        }.getOrDefault(false)
    }

    suspend fun signInWithFirebase(email: String, password: String): Result<String> = withContext(Dispatchers.IO) {
        if (!initFirebaseSafely()) {
            return@withContext Result.failure(IllegalStateException("Firebase not initialized."))
        }
        val cleanEmail = email.trim()
        if (cleanEmail.isBlank() || password.isBlank()) {
            return@withContext Result.failure(IllegalArgumentException("Email and password are required."))
        }
        suspendCoroutine { cont ->
            FirebaseAuth.getInstance().signInWithEmailAndPassword(cleanEmail, password)
                .addOnSuccessListener { result ->
                    val user = result.user
                    _firebaseUiState.value = _firebaseUiState.value.copy(
                        isSignedIn = user != null,
                        uid = user?.uid.orEmpty(),
                        email = user?.email.orEmpty(),
                        lastSyncLabel = "Signed in"
                    )
                    cont.resume(Result.success("Signed in as ${user?.email ?: cleanEmail}"))
                }
                .addOnFailureListener { err ->
                    cont.resume(Result.failure(err))
                }
        }
    }

    suspend fun createAccountWithFirebase(email: String, password: String): Result<String> = withContext(Dispatchers.IO) {
        if (!initFirebaseSafely()) {
            return@withContext Result.failure(IllegalStateException("Firebase not initialized."))
        }
        val cleanEmail = email.trim()
        if (cleanEmail.isBlank() || password.length < 6) {
            return@withContext Result.failure(IllegalArgumentException("Enter a valid email and password (6+ chars)."))
        }
        suspendCoroutine { cont ->
            FirebaseAuth.getInstance().createUserWithEmailAndPassword(cleanEmail, password)
                .addOnSuccessListener { result ->
                    val user = result.user
                    _firebaseUiState.value = _firebaseUiState.value.copy(
                        isSignedIn = user != null,
                        uid = user?.uid.orEmpty(),
                        email = user?.email.orEmpty(),
                        lastSyncLabel = "Account created"
                    )
                    cont.resume(Result.success("Account created for ${user?.email ?: cleanEmail}"))
                }
                .addOnFailureListener { err ->
                    cont.resume(Result.failure(err))
                }
        }
    }

    fun signOutFirebase() {
        runCatching { FirebaseAuth.getInstance().signOut() }
        cloudSync.signOut()
        _firebaseUiState.value = _firebaseUiState.value.copy(
            isSignedIn = false,
            uid = "",
            email = "",
            lastSyncLabel = "Signed out (local cache preserved)"
        )
    }

    suspend fun syncNowPull(): Result<String> = withContext(Dispatchers.IO) {
        val uid = FirebaseAuth.getInstance().currentUser?.uid
        if (uid.isNullOrBlank()) {
            return@withContext Result.failure(IllegalStateException("Sign in to Firebase first."))
        }
        val profileId = activeProfile.value.id
        val firestore = FirebaseFirestore.getInstance()

        suspendCoroutine { cont ->
            firestore.collection("users").document(uid)
                .collection("shared_connections").document("default")
                .get()
                .addOnSuccessListener { snap ->
                    val masterJson = snap.getString("masterConfigJson")
                    if (!masterJson.isNullOrBlank()) {
                        kotlinx.coroutines.runBlocking {
                            ConfigStorage.importMasterConfigJson(context, masterJson, profileId)
                        }
                    }
                    _firebaseUiState.value = _firebaseUiState.value.copy(lastSyncLabel = "Pulled from Firebase")
                    cont.resume(Result.success("Pulled cloud profiles & connections for ${activeProfile.value.name}."))
                }
                .addOnFailureListener { err ->
                    cont.resume(Result.failure(err))
                }
        }
    }

    suspend fun saveToFirebasePush(): Result<String> = withContext(Dispatchers.IO) {
        val uid = FirebaseAuth.getInstance().currentUser?.uid
        if (uid.isNullOrBlank()) {
            return@withContext Result.failure(IllegalStateException("Sign in to Firebase first."))
        }
        val prof = activeProfile.value
        val masterJson = ConfigStorage.exportMasterConfigJson(context, prof.id)
        val pluginRepos = PluginRepoManager(context).listRepos().map { it.url }
        val profilePayload = mapOf(
            "id" to prof.id,
            "name" to prof.name,
            "avatarColor" to prof.avatarColor,
            "isKidsMode" to prof.isKidsMode,
            "hasPin" to prof.hasPin,
            "updatedAt" to System.currentTimeMillis()
        )
        val docPayload = mapOf(
            "masterConfigJson" to masterJson,
            "pluginRepos" to pluginRepos,
            "profile" to profilePayload
        )

        val firestore = FirebaseFirestore.getInstance()
        suspendCoroutine { cont ->
            firestore.collection("users").document(uid)
                .collection("shared_connections").document("default")
                .set(docPayload, SetOptions.merge())
                .addOnSuccessListener {
                    _firebaseUiState.value = _firebaseUiState.value.copy(lastSyncLabel = "Saved to Firebase")
                    cont.resume(Result.success("Saved '${prof.name}' & connections to Firebase."))
                }
                .addOnFailureListener { err ->
                    cont.resume(Result.failure(err))
                }
        }
    }

    fun registerQrPairingSession(pin: String, profileId: String) {
        runCatching {
            if (!initFirebaseSafely()) return
            val db = FirebaseDatabase.getInstance()
            db.getReference("link_sessions").child(pin).setValue(
                mapOf(
                    "app" to "fluxhub",
                    "profileId" to profileId,
                    "createdAt" to System.currentTimeMillis()
                )
            )
        }
    }

    suspend fun syncActiveProfile(): Result<String> = syncNowPull()

    suspend fun backupViaWebDav(url: String, username: String, password: String): Result<Unit> {
        return webDavSync.pushConfig(context, url, username, password, activeProfile.value.id)
    }

    suspend fun restoreViaWebDav(url: String, username: String, password: String): Result<Int> {
        return webDavSync.pullConfig(context, url, username, password, activeProfile.value.id)
    }
}
