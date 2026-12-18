package com.fluxhub.app.data

import android.content.Context
import com.fluxhub.app.BuildConfig
import com.fluxhub.app.data.db.FluxHubDatabase
import com.fluxhub.app.data.providers.ProviderConfigStore
import com.fluxhub.app.model.ProviderProfile
import com.fluxhub.app.model.ServerType
import com.fluxhub.app.security.CredentialVault
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.TimeUnit

data class CloudSyncState(
    val isSignedIn: Boolean = false,
    val uid: String = "",
    val email: String = "",
    val displayName: String = "",
    val lastSyncedAtMs: Long = 0L,
    val apiKey: String = ""
)

/**
 * Shared Firebase Auth & Cloud Firestore REST sync service for project `my-streaming-apps-cloud`.
 * Uses OkHttp directly (zero Google Play Services dependency) for full Fire TV compatibility,
 * using `users/{uid}/shared_connections/default` for shared connection vaults and storing
 * FluxHub-specific preferences in `users/{uid}/apps/fluxhub`.
 */
class FirebaseCloudSyncService(
    private val context: Context,
    private val client: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .writeTimeout(15, TimeUnit.SECONDS)
        .build()
) {

    companion object {
        const val FIREBASE_PROJECT_ID = "my-streaming-apps-cloud"
        private const val FIRESTORE_BASE =
            "https://firestore.googleapis.com/v1/projects/$FIREBASE_PROJECT_ID/databases/(default)/documents"
        private const val AUTH_SIGN_IN_URL = "https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword"
        private const val AUTH_SIGN_UP_URL = "https://identitytoolkit.googleapis.com/v1/accounts:signUp"
        private const val AUTH_REFRESH_URL = "https://securetoken.googleapis.com/v1/token"

        private const val PREFS_NAME = "fluxhub_firebase_sync"
        private const val VAULT_ID_TOKEN = "firebase_id_token"
        private const val VAULT_REFRESH_TOKEN = "firebase_refresh_token"
        private const val VAULT_API_KEY = "firebase_web_api_key"
        private const val CACHE_FILE_NAME = "firebase_cloud_cache.json"
    }

    private val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    private val vault = CredentialVault(context.applicationContext)

    private val _state = MutableStateFlow(loadInitialState())
    val state: StateFlow<CloudSyncState> = _state.asStateFlow()

    private fun loadInitialState(): CloudSyncState {
        val uid = prefs.getString("uid", "").orEmpty()
        val email = prefs.getString("email", "").orEmpty()
        val displayName = prefs.getString("displayName", "").orEmpty()
        val lastSynced = prefs.getLong("lastSyncedAtMs", 0L)
        val apiKey = vault.readSecret("default", VAULT_API_KEY).orEmpty()
        val hasToken = !vault.readSecret("default", VAULT_ID_TOKEN).isNullOrBlank()
        return CloudSyncState(
            isSignedIn = uid.isNotBlank() && hasToken,
            uid = uid,
            email = email,
            displayName = displayName,
            lastSyncedAtMs = lastSynced,
            apiKey = apiKey
        )
    }

    suspend fun signInWithEmailAndPassword(
        email: String,
        password: String,
        webApiKey: String,
        activeProfileId: String = "default"
    ): Result<CloudSyncState> = authenticate(
        endpoint = AUTH_SIGN_IN_URL,
        email = email,
        password = password,
        webApiKey = webApiKey,
        activeProfileId = activeProfileId
    )

    suspend fun createUserWithEmailAndPassword(
        email: String,
        password: String,
        webApiKey: String,
        activeProfileId: String = "default"
    ): Result<CloudSyncState> = authenticate(
        endpoint = AUTH_SIGN_UP_URL,
        email = email,
        password = password,
        webApiKey = webApiKey,
        activeProfileId = activeProfileId
    )

    private suspend fun authenticate(
        endpoint: String,
        email: String,
        password: String,
        webApiKey: String,
        activeProfileId: String
    ): Result<CloudSyncState> = withContext(Dispatchers.IO) {
        val cleanEmail = email.trim()
        val cleanKey = webApiKey.trim().ifBlank { vault.readSecret("default", VAULT_API_KEY).orEmpty() }
        if (cleanEmail.isBlank() || password.isBlank()) {
            return@withContext Result.failure(IllegalArgumentException("Email and password are required."))
        }
        if (cleanKey.isBlank()) {
            return@withContext Result.failure(IllegalArgumentException("Firebase Web API Key for $FIREBASE_PROJECT_ID is required."))
        }

        runCatching {
            val payload = JSONObject().apply {
                put("email", cleanEmail)
                put("password", password)
                put("returnSecureToken", true)
            }.toString()

            val req = Request.Builder()
                .url("$endpoint?key=$cleanKey")
                .post(payload.toRequestBody("application/json; charset=utf-8".toMediaType()))
                .build()

            client.newCall(req).execute().use { resp ->
                val body = resp.body?.string().orEmpty()
                val json = runCatching { JSONObject(body) }.getOrNull()
                if (!resp.isSuccessful || json == null) {
                    val errMsg = json?.optJSONObject("error")?.optString("message")
                        ?: "Authentication failed (HTTP ${resp.code})"
                    throw IllegalStateException(errMsg)
                }

                val uid = json.getString("localId")
                val idToken = json.getString("idToken")
                val refreshToken = json.optString("refreshToken")
                val expiresInSec = json.optString("expiresIn", "3600").toLongOrNull() ?: 3600L

                vault.saveSecret("default", VAULT_API_KEY, cleanKey)
                vault.saveSecret("default", VAULT_ID_TOKEN, idToken)
                if (refreshToken.isNotBlank()) {
                    vault.saveSecret("default", VAULT_REFRESH_TOKEN, refreshToken)
                }
                prefs.edit()
                    .putString("uid", uid)
                    .putString("email", cleanEmail)
                    .putLong("expiresAtMs", System.currentTimeMillis() + expiresInSec * 1000L)
                    .apply()

                _state.value = _state.value.copy(
                    isSignedIn = true,
                    uid = uid,
                    email = cleanEmail,
                    apiKey = cleanKey
                )
            }

            syncNow(activeProfileId).getOrThrow()
            _state.value
        }
    }

    fun signOut() {
        vault.deleteSecret("default", VAULT_ID_TOKEN)
        vault.deleteSecret("default", VAULT_REFRESH_TOKEN)
        prefs.edit()
            .remove("uid")
            .remove("email")
            .remove("expiresAtMs")
            .apply()
        _state.value = CloudSyncState(
            isSignedIn = false,
            apiKey = vault.readSecret("default", VAULT_API_KEY).orEmpty()
        )
    }

    suspend fun syncNow(activeProfileId: String = "default"): Result<String> = withContext(Dispatchers.IO) {
        val current = _state.value
        if (!current.isSignedIn || current.uid.isBlank()) {
            return@withContext Result.failure(IllegalStateException("Sign in to sync with Firebase."))
        }

        runCatching {
            val idToken = ensureFreshIdToken()
                ?: throw IllegalStateException("Session expired. Please sign in again.")

            // 1. Pull shared_connections/default & apps/fluxhub
            val sharedDoc = fetchFirestoreDocument("users/${current.uid}/shared_connections/default", idToken)
            val appDoc = fetchFirestoreDocument("users/${current.uid}/apps/fluxhub", idToken)

            var pulledSummary = "Synced"
            if (sharedDoc != null) {
                val plainMap = firestoreFieldsToPlainJson(sharedDoc.optJSONObject("fields"))
                saveOfflineCache(plainMap, appDoc?.let { firestoreFieldsToPlainJson(it.optJSONObject("fields")) })
                pulledSummary = applySharedConnectionsToLocal(plainMap, activeProfileId)
            } else {
                // First time for this user: push local connections up to Firestore
                pushLocalChanges(activeProfileId).getOrThrow()
                pulledSummary = "Initialized cloud vault from local connections"
            }

            // 2. Push FluxHub app-specific metadata
            pushAppPreferences(current.uid, idToken)

            val now = System.currentTimeMillis()
            prefs.edit().putLong("lastSyncedAtMs", now).apply()
            _state.value = _state.value.copy(lastSyncedAtMs = now)
            pulledSummary
        }
    }

    suspend fun pushLocalChanges(activeProfileId: String = "default"): Result<Unit> = withContext(Dispatchers.IO) {
        val current = _state.value
        if (!current.isSignedIn || current.uid.isBlank()) {
            return@withContext Result.success(Unit)
        }
        runCatching {
            val idToken = ensureFreshIdToken() ?: return@runCatching
            val sharedPayload = buildSharedConnectionsJson(activeProfileId)
            saveOfflineCache(sharedPayload, null)

            val firestoreBody = JSONObject().apply {
                put("fields", plainJsonToFirestoreFields(sharedPayload))
            }.toString()

            val url = "$FIRESTORE_BASE/users/${current.uid}/shared_connections/default"
            val req = Request.Builder()
                .url(url)
                .header("Authorization", "Bearer $idToken")
                .patch(firestoreBody.toRequestBody("application/json; charset=utf-8".toMediaType()))
                .build()

            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) {
                    throw IllegalStateException("Firestore push failed (HTTP ${resp.code})")
                }
            }
            val now = System.currentTimeMillis()
            prefs.edit().putLong("lastSyncedAtMs", now).apply()
            _state.value = _state.value.copy(lastSyncedAtMs = now)
        }
    }

    private fun pushAppPreferences(uid: String, idToken: String) {
        val appPayload = JSONObject().apply {
            put("appName", "FluxHub")
            put("versionName", BuildConfig.VERSION_NAME)
            put("versionCode", BuildConfig.VERSION_CODE)
            put("theme", "AppleTVGlass")
            put("playerEngine", "Media3Singleton+VLC")
            put("updatedAtMs", System.currentTimeMillis())
        }
        val body = JSONObject().apply {
            put("fields", plainJsonToFirestoreFields(appPayload))
        }.toString()

        val req = Request.Builder()
            .url("$FIRESTORE_BASE/users/$uid/apps/fluxhub")
            .header("Authorization", "Bearer $idToken")
            .patch(body.toRequestBody("application/json; charset=utf-8".toMediaType()))
            .build()
        runCatching { client.newCall(req).execute().close() }
    }

    private fun ensureFreshIdToken(): String? {
        val existing = vault.readSecret("default", VAULT_ID_TOKEN)
        val expiresAt = prefs.getLong("expiresAtMs", 0L)
        if (!existing.isNullOrBlank() && System.currentTimeMillis() < (expiresAt - 60_000L)) {
            return existing
        }
        val refreshToken = vault.readSecret("default", VAULT_REFRESH_TOKEN) ?: return existing
        val apiKey = vault.readSecret("default", VAULT_API_KEY) ?: return existing

        val body = "grant_type=refresh_token&refresh_token=$refreshToken"
        val req = Request.Builder()
            .url("$AUTH_REFRESH_URL?key=$apiKey")
            .post(body.toRequestBody("application/x-www-form-urlencoded".toMediaType()))
            .build()

        return runCatching {
            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return@use existing
                val json = JSONObject(resp.body?.string().orEmpty())
                val newIdToken = json.optString("id_token")
                val newRefresh = json.optString("refresh_token")
                val expiresIn = json.optString("expires_in", "3600").toLongOrNull() ?: 3600L
                if (newIdToken.isNotBlank()) {
                    vault.saveSecret("default", VAULT_ID_TOKEN, newIdToken)
                    if (newRefresh.isNotBlank()) vault.saveSecret("default", VAULT_REFRESH_TOKEN, newRefresh)
                    prefs.edit().putLong("expiresAtMs", System.currentTimeMillis() + expiresIn * 1000L).apply()
                    newIdToken
                } else {
                    existing
                }
            }
        }.getOrDefault(existing)
    }

    private fun fetchFirestoreDocument(docPath: String, idToken: String): JSONObject? {
        val req = Request.Builder()
            .url("$FIRESTORE_BASE/$docPath")
            .header("Authorization", "Bearer $idToken")
            .get()
            .build()
        return runCatching {
            client.newCall(req).execute().use { resp ->
                if (resp.code == 404 || !resp.isSuccessful) return@use null
                JSONObject(resp.body?.string().orEmpty())
            }
        }.getOrNull()
    }

    private suspend fun applySharedConnectionsToLocal(
        shared: JSONObject,
        activeProfileId: String
    ): String {
        val configStore = ProviderConfigStore(context.applicationContext)
        val db = FluxHubDatabase.getInstance(context.applicationContext)
        val iptvRepo = IptvRepository(db)
        val syncedParts = mutableListOf<String>()

        // 1. Profile
        shared.optJSONObject("profile")?.let { profObj ->
            val displayName = profObj.optString("displayName").trim()
            if (displayName.isNotBlank()) {
                prefs.edit().putString("displayName", displayName).apply()
                _state.value = _state.value.copy(displayName = displayName)
                syncedParts.add("Profile ($displayName)")
            }
        }

        // 2. Debrid
        shared.optJSONObject("debrid")?.let { debridObj ->
            debridObj.optString("realDebridApiKey").takeIf { it.isNotBlank() }?.let {
                vault.saveSecret(activeProfileId, "rd-1", it)
                configStore.setEnabled("rd-1", true, activeProfileId)
                syncedParts.add("Real-Debrid")
            }
            debridObj.optString("torboxApiKey").takeIf { it.isNotBlank() }?.let {
                vault.saveSecret(activeProfileId, "tb-1", it)
                configStore.setEnabled("tb-1", true, activeProfileId)
                syncedParts.add("TorBox")
            }
            debridObj.optString("allDebridApiKey").takeIf { it.isNotBlank() }?.let {
                vault.saveSecret(activeProfileId, "ad-1", it)
                configStore.saveProfile(
                    ProviderProfile("ad-1", "AllDebrid API", ServerType.ALL_DEBRID, "https://api.alldebrid.com", true, "Cloud Synced"),
                    activeProfileId
                )
                syncedParts.add("AllDebrid")
            }
        }

        // 3. Media Servers
        shared.optJSONArray("mediaServers")?.let { serversArr ->
            for (i in 0 until serversArr.length()) {
                val obj = serversArr.optJSONObject(i) ?: continue
                val typeStr = obj.optString("type").lowercase()
                val hostUrl = obj.optString("hostUrl").trim()
                val name = obj.optString("name").ifBlank { typeStr.replaceFirstChar { it.uppercase() } }
                val apiKey = obj.optString("apiKey").trim()
                val user = obj.optString("username").trim()
                val pass = obj.optString("password").trim()

                val serverType = when (typeStr) {
                    "jellyfin" -> ServerType.JELLYFIN
                    "emby" -> ServerType.EMBY
                    "sillo", "silo" -> ServerType.SILO
                    "webdav" -> ServerType.WEBDAV
                    else -> null
                } ?: continue

                val profileId = "${typeStr}-1"
                if (hostUrl.startsWith("https://", ignoreCase = true)) {
                    configStore.saveProfile(
                        ProviderProfile(profileId, name, serverType, hostUrl, enabled = true, statusText = "Cloud Synced"),
                        activeProfileId
                    )
                }
                val secret = apiKey.ifBlank { if (user.isNotBlank()) "$user:$pass" else "" }
                if (secret.isNotBlank()) {
                    vault.saveSecret(activeProfileId, profileId, secret)
                }
                syncedParts.add(name)
            }
        }

        // 4. IPTV Playlists
        shared.optJSONArray("iptvPlaylists")?.let { iptvArr ->
            for (i in 0 until iptvArr.length()) {
                val obj = iptvArr.optJSONObject(i) ?: continue
                val m3uUrl = obj.optString("m3uUrl").trim()
                val xtreamHost = obj.optString("xtreamHost").trim()
                val xtreamUser = obj.optString("xtreamUsername").trim()
                val xtreamPass = obj.optString("xtreamPassword").trim()

                if (m3uUrl.startsWith("http", ignoreCase = true)) {
                    val count = iptvRepo.syncM3uUrl(m3uUrl, activeProfileId).getOrDefault(0)
                    syncedParts.add("IPTV ($count ch)")
                } else if (xtreamHost.startsWith("http", ignoreCase = true) && xtreamUser.isNotBlank()) {
                    vault.saveSecret(activeProfileId, "xtream_pass", xtreamPass)
                    val count = iptvRepo.syncXtreamCodes(xtreamHost, xtreamUser, xtreamPass, activeProfileId).getOrDefault(0)
                    syncedParts.add("Xtream ($count ch)")
                }
            }
        }

        ConfigStorage.exportMasterConfigJson(context.applicationContext, activeProfileId)
        return if (syncedParts.isEmpty()) "Cloud vault up to date" else "Synced: ${syncedParts.distinct().joinToString(", ")}"
    }

    fun buildSharedConnectionsJson(activeProfileId: String): JSONObject {
        val configStore = ProviderConfigStore(context.applicationContext)
        val profiles = configStore.loadProfiles(activeProfileId)

        val debridObj = JSONObject().apply {
            put("realDebridApiKey", vault.readSecret(activeProfileId, "rd-1").orEmpty())
            put("torboxApiKey", vault.readSecret(activeProfileId, "tb-1").orEmpty())
            put("allDebridApiKey", vault.readSecret(activeProfileId, "ad-1").orEmpty())
            put("premiumizeApiKey", vault.readSecret(activeProfileId, "pm-1").orEmpty())
        }

        val mediaServersArr = JSONArray()
        profiles.filter {
            it.type in setOf(ServerType.JELLYFIN, ServerType.EMBY, ServerType.SILO, ServerType.WEBDAV) &&
                !it.baseUrl.contains(".example.internal", ignoreCase = true)
        }.forEach { p ->
            mediaServersArr.put(
                JSONObject().apply {
                    put("name", p.name)
                    put(
                        "type",
                        when (p.type) {
                            ServerType.SILO -> "sillo"
                            else -> p.type.name.lowercase()
                        }
                    )
                    put("hostUrl", p.baseUrl)
                    put("username", "")
                    put("password", "")
                    put("apiKey", vault.readSecret(activeProfileId, p.id).orEmpty())
                }
            )
        }

        val profileObj = JSONObject().apply {
            put("displayName", _state.value.displayName.ifBlank { "Kam" })
            put("avatarUrl", "")
            put("updatedAt", System.currentTimeMillis())
        }

        return JSONObject().apply {
            put("debrid", debridObj)
            put("iptvPlaylists", JSONArray())
            put("mediaServers", mediaServersArr)
            put("profile", profileObj)
        }
    }

    private fun saveOfflineCache(shared: JSONObject, appPrefs: JSONObject?) {
        val wrapper = JSONObject().apply {
            put("shared_connections", shared)
            if (appPrefs != null) put("apps_fluxhub", appPrefs)
            put("cachedAtMs", System.currentTimeMillis())
        }
        File(context.applicationContext.filesDir, CACHE_FILE_NAME).writeText(wrapper.toString(2))
    }

    fun readOfflineCache(): JSONObject? {
        val f = File(context.applicationContext.filesDir, CACHE_FILE_NAME)
        if (!f.exists()) return null
        return runCatching { JSONObject(f.readText()) }.getOrNull()
    }

    fun plainJsonToFirestoreFields(obj: JSONObject): JSONObject {
        val fields = JSONObject()
        obj.keys().forEach { key ->
            fields.put(key, toFirestoreValue(obj.get(key)))
        }
        return fields
    }

    private fun toFirestoreValue(value: Any?): JSONObject {
        return when (value) {
            is String -> JSONObject().put("stringValue", value)
            is Boolean -> JSONObject().put("booleanValue", value)
            is Int -> JSONObject().put("integerValue", value.toString())
            is Long -> JSONObject().put("integerValue", value.toString())
            is Double -> JSONObject().put("doubleValue", value)
            is JSONObject -> JSONObject().put("mapValue", JSONObject().put("fields", plainJsonToFirestoreFields(value)))
            is JSONArray -> {
                val arr = JSONArray()
                for (i in 0 until value.length()) {
                    arr.put(toFirestoreValue(value.get(i)))
                }
                JSONObject().put("arrayValue", JSONObject().put("values", arr))
            }
            else -> JSONObject().put("nullValue", JSONObject.NULL)
        }
    }

    fun firestoreFieldsToPlainJson(fields: JSONObject?): JSONObject {
        val result = JSONObject()
        if (fields == null) return result
        fields.keys().forEach { key ->
            result.put(key, fromFirestoreValue(fields.optJSONObject(key)))
        }
        return result
    }

    private fun fromFirestoreValue(valueObj: JSONObject?): Any {
        if (valueObj == null) return JSONObject.NULL
        return when {
            valueObj.has("stringValue") -> valueObj.optString("stringValue")
            valueObj.has("booleanValue") -> valueObj.optBoolean("booleanValue")
            valueObj.has("integerValue") -> valueObj.optString("integerValue").toLongOrNull() ?: 0L
            valueObj.has("doubleValue") -> valueObj.optDouble("doubleValue")
            valueObj.has("mapValue") -> firestoreFieldsToPlainJson(valueObj.optJSONObject("mapValue")?.optJSONObject("fields"))
            valueObj.has("arrayValue") -> {
                val arr = JSONArray()
                val values = valueObj.optJSONObject("arrayValue")?.optJSONArray("values")
                if (values != null) {
                    for (i in 0 until values.length()) {
                        arr.put(fromFirestoreValue(values.optJSONObject(i)))
                    }
                }
                arr
            }
            else -> JSONObject.NULL
        }
    }
}
