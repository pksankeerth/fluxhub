package com.fluxhub.app.data

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.fluxhub.app.data.providers.ProviderConfigStore
import com.fluxhub.app.model.ProviderProfile
import com.fluxhub.app.model.ServerType
import com.fluxhub.app.security.CredentialVault
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import org.json.JSONArray
import org.json.JSONObject

private val Context.fluxHubConfigDataStore: DataStore<Preferences> by preferencesDataStore(
    name = "fluxhub_connections_config"
)

data class WebDavConfig(
    val url: String = "",
    val username: String = "",
    val appPassword: String = ""
)

/**
 * Single application-scoped Jetpack Preferences DataStore (stored in filesDir/datastore/,
 * never cacheDir) for persisting serialized master Connections JSON and WebDAV sync settings.
 */
object ConfigStorage {

    private val MASTER_CONFIG_JSON = stringPreferencesKey("master_config_json")
    private val WEBDAV_URL = stringPreferencesKey("webdav_sync_url")
    private val WEBDAV_USERNAME = stringPreferencesKey("webdav_sync_username")
    private val WEBDAV_PASSWORD = stringPreferencesKey("webdav_sync_password")

    suspend fun saveWebDavConfig(
        context: Context,
        url: String,
        username: String,
        appPassword: String
    ) {
        context.applicationContext.fluxHubConfigDataStore.edit { prefs ->
            prefs[WEBDAV_URL] = url.trim()
            prefs[WEBDAV_USERNAME] = username.trim()
            prefs[WEBDAV_PASSWORD] = appPassword
        }
    }

    suspend fun readWebDavConfig(context: Context): WebDavConfig {
        return context.applicationContext.fluxHubConfigDataStore.data.map { prefs ->
            WebDavConfig(
                url = prefs[WEBDAV_URL].orEmpty(),
                username = prefs[WEBDAV_USERNAME].orEmpty(),
                appPassword = prefs[WEBDAV_PASSWORD].orEmpty()
            )
        }.first()
    }

    suspend fun saveMasterConfigJson(context: Context, jsonString: String) {
        context.applicationContext.fluxHubConfigDataStore.edit { prefs ->
            prefs[MASTER_CONFIG_JSON] = jsonString
        }
    }

    suspend fun readMasterConfigJson(context: Context): String? {
        return context.applicationContext.fluxHubConfigDataStore.data.map { prefs ->
            prefs[MASTER_CONFIG_JSON]
        }.first()
    }

    suspend fun exportMasterConfigJson(
        context: Context,
        activeProfileId: String
    ): String {
        val appCtx = context.applicationContext
        val configStore = ProviderConfigStore(appCtx)
        val vault = CredentialVault(appCtx)
        val profiles = configStore.loadProfiles(activeProfileId)

        val providersArray = JSONArray()
        val secretsObj = JSONObject()

        profiles.forEach { p ->
            providersArray.put(
                JSONObject().apply {
                    put("id", p.id)
                    put("name", p.name)
                    put("type", p.type.name)
                    put("baseUrl", p.baseUrl)
                    put("enabled", p.enabled)
                    put("statusText", p.statusText)
                }
            )
            vault.readSecret(activeProfileId, p.id)?.takeIf { it.isNotBlank() }?.let { secret ->
                secretsObj.put(p.id, secret)
            }
        }

        listOf(
            CatalogMetadataClient.TMDB_VAULT_KEY,
            "xtream_pass",
            "easynews_cred",
            "simkl_token"
        ).forEach { extraKey ->
            vault.readSecret(activeProfileId, extraKey)?.takeIf { it.isNotBlank() }?.let { secret ->
                secretsObj.put(extraKey, secret)
            }
        }

        val masterJson = JSONObject().apply {
            put("schemaVersion", 1)
            put("profileId", activeProfileId)
            put("updatedAtMs", System.currentTimeMillis())
            put("providers", providersArray)
            put("secrets", secretsObj)
        }.toString(2)

        saveMasterConfigJson(appCtx, masterJson)
        return masterJson
    }

    suspend fun importMasterConfigJson(
        context: Context,
        jsonString: String,
        activeProfileId: String
    ): Result<Int> = runCatching {
        val root = JSONObject(jsonString)
        val providersArr = root.optJSONArray("providers")
            ?: throw IllegalArgumentException("Invalid FluxHub config JSON: missing 'providers' array.")
        val secretsObj = root.optJSONObject("secrets")

        val appCtx = context.applicationContext
        val configStore = ProviderConfigStore(appCtx)
        val vault = CredentialVault(appCtx)

        var restoredCount = 0
        for (i in 0 until providersArr.length()) {
            val obj = providersArr.optJSONObject(i) ?: continue
            val id = obj.optString("id")
            val name = obj.optString("name")
            val type = runCatching { ServerType.valueOf(obj.optString("type")) }.getOrNull()
            val baseUrl = obj.optString("baseUrl")
            val enabled = obj.optBoolean("enabled", true)
            val statusText = obj.optString("statusText", "Synced")
            if (id.isNotBlank() && name.isNotBlank() && type != null && baseUrl.isNotBlank()) {
                configStore.saveProfile(
                    ProviderProfile(
                        id = id,
                        name = name,
                        type = type,
                        baseUrl = baseUrl,
                        enabled = enabled,
                        statusText = statusText
                    ),
                    activeProfileId
                )
                restoredCount++
            }
        }

        secretsObj?.keys()?.forEach { key ->
            val secretVal = secretsObj.optString(key)
            if (secretVal.isNotBlank()) {
                vault.saveSecret(activeProfileId, key, secretVal)
            }
        }

        saveMasterConfigJson(appCtx, jsonString)
        restoredCount
    }
}
