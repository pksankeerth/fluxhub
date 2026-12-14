package com.fluxhub.app.data.providers

import android.content.Context
import com.fluxhub.app.data.ConnectorRepository
import com.fluxhub.app.model.ProviderProfile
import com.fluxhub.app.model.ServerType
import org.json.JSONArray
import org.json.JSONObject

/**
 * Persists user-configured provider profiles (custom HTTPS server URLs,
 * Stremio manifest.json add-ons, and enabled flags) scoped per active UserProfile.
 * API tokens/secrets remain encrypted in CredentialVault.
 */
class ProviderConfigStore(context: Context) {

    private val prefs = context.getSharedPreferences("fluxhub_provider_profiles", Context.MODE_PRIVATE)
    private val togglePrefs = context.getSharedPreferences("fluxhub_provider_toggles", Context.MODE_PRIVATE)
    private val repo = ConnectorRepository()

    init {
        migrateLegacyToDefaultIfNeeded()
    }

    private fun migrateLegacyToDefaultIfNeeded() {
        if (prefs.getBoolean("migrated_v055_profiles", false)) return
        val legacyProfiles = prefs.getString("profiles_json", null)
        if (!legacyProfiles.isNullOrBlank() && !prefs.contains("profiles_json_default")) {
            prefs.edit().putString("profiles_json_default", legacyProfiles).apply()
        }
        val toggleEditor = togglePrefs.edit()
        togglePrefs.all.forEach { (key, value) ->
            if (key.startsWith("enabled_") && !key.startsWith("enabled_default_") && !key.startsWith("enabled_profile_") && value is Boolean) {
                val rawId = key.removePrefix("enabled_")
                val scopedKey = "enabled_default_$rawId"
                if (!togglePrefs.contains(scopedKey)) {
                    toggleEditor.putBoolean(scopedKey, value)
                }
            }
        }
        toggleEditor.apply()
        prefs.edit().putBoolean("migrated_v055_profiles", true).apply()
    }

    fun loadProfiles(userProfileId: String = "default"): List<ProviderProfile> {
        val defaults = repo.defaultProviderProfiles().associateBy { it.id }.toMutableMap()
        val rawJson = prefs.getString("profiles_json_$userProfileId", null)
        if (!rawJson.isNullOrBlank()) {
            runCatching {
                val arr = JSONArray(rawJson)
                for (i in 0 until arr.length()) {
                    val obj = arr.getJSONObject(i)
                    val id = obj.optString("id")
                    val name = obj.optString("name")
                    val type = runCatching { ServerType.valueOf(obj.optString("type")) }.getOrNull()
                    val baseUrl = obj.optString("baseUrl")
                    val statusText = obj.optString("statusText", "Configured")
                    if (id.isNotBlank() && name.isNotBlank() && type != null && baseUrl.isNotBlank()) {
                        defaults[id] = ProviderProfile(
                            id = id,
                            name = name,
                            type = type,
                            baseUrl = baseUrl,
                            enabled = togglePrefs.getBoolean("enabled_${userProfileId}_$id", true),
                            statusText = statusText
                        )
                    }
                }
            }
        }
        return defaults.values.map { profile ->
            profile.copy(enabled = togglePrefs.getBoolean("enabled_${userProfileId}_${profile.id}", profile.enabled))
        }
    }

    fun saveProfile(profile: ProviderProfile, userProfileId: String = "default") {
        val current = loadProfiles(userProfileId).associateBy { it.id }.toMutableMap()
        current[profile.id] = profile
        togglePrefs.edit().putBoolean("enabled_${userProfileId}_${profile.id}", profile.enabled).apply()
        persistAll(current.values.toList(), userProfileId)
    }

    fun setEnabled(providerId: String, enabled: Boolean, userProfileId: String = "default") {
        togglePrefs.edit().putBoolean("enabled_${userProfileId}_$providerId", enabled).apply()
    }

    private fun persistAll(profiles: List<ProviderProfile>, userProfileId: String) {
        val arr = JSONArray()
        profiles.forEach { p ->
            arr.put(
                JSONObject().apply {
                    put("id", p.id)
                    put("name", p.name)
                    put("type", p.type.name)
                    put("baseUrl", p.baseUrl)
                    put("statusText", p.statusText)
                }
            )
        }
        prefs.edit().putString("profiles_json_$userProfileId", arr.toString()).apply()
    }
}
