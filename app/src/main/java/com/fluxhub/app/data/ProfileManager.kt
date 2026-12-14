package com.fluxhub.app.data

import android.content.Context
import com.fluxhub.app.model.UserProfile
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.json.JSONArray
import org.json.JSONObject

/**
 * Manages multi-user profiles (Default + secondary/Kids profiles),
 * persisting them in SharedPreferences and exposing reactive state.
 */
class ProfileManager(context: Context) {

    private val prefs = context.getSharedPreferences("fluxhub_profiles", Context.MODE_PRIVATE)

    private val _profiles = MutableStateFlow(loadProfiles())
    val profiles: StateFlow<List<UserProfile>> = _profiles.asStateFlow()

    private val _activeProfile = MutableStateFlow(resolveActiveProfile(_profiles.value))
    val activeProfile: StateFlow<UserProfile> = _activeProfile.asStateFlow()

    private fun loadProfiles(): List<UserProfile> {
        val raw = prefs.getString("profiles_json", null)
        val parsed = if (!raw.isNullOrBlank()) {
            runCatching {
                val arr = JSONArray(raw)
                buildList {
                    for (i in 0 until arr.length()) {
                        val obj = arr.getJSONObject(i)
                        val id = obj.optString("id")
                        val name = obj.optString("name")
                        if (id.isNotBlank() && name.isNotBlank()) {
                            add(
                                UserProfile(
                                    id = id,
                                    name = name,
                                    avatarColor = obj.optLong("avatarColor", 0xFF38BDF8L),
                                    isKidsMode = obj.optBoolean("isKidsMode", false),
                                    pin = obj.optString("pin").takeIf { it.isNotBlank() }
                                )
                            )
                        }
                    }
                }
            }.getOrDefault(emptyList())
        } else {
            emptyList()
        }

        if (parsed.isNotEmpty()) return parsed

        val defaultProfile = UserProfile(
            id = DEFAULT_PROFILE_ID,
            name = "Default",
            avatarColor = 0xFF38BDF8L,
            isKidsMode = false
        )
        persistProfiles(listOf(defaultProfile))
        prefs.edit().putString("active_profile_id", DEFAULT_PROFILE_ID).apply()
        return listOf(defaultProfile)
    }

    private fun resolveActiveProfile(list: List<UserProfile>): UserProfile {
        val activeId = prefs.getString("active_profile_id", DEFAULT_PROFILE_ID)
        return list.firstOrNull { it.id == activeId } ?: list.first()
    }

    fun switchProfile(profileId: String, enteredPin: String? = null): Boolean {
        val target = _profiles.value.firstOrNull { it.id == profileId } ?: return false
        if (target.hasPin && target.pin != enteredPin) {
            return false
        }
        prefs.edit().putString("active_profile_id", target.id).apply()
        _activeProfile.value = target
        return true
    }

    fun createProfile(
        name: String,
        avatarColor: Long = 0xFF818CF8L,
        isKidsMode: Boolean = false,
        pin: String? = null
    ): UserProfile {
        val cleanName = name.trim().ifBlank { "Profile ${_profiles.value.size + 1}" }
        val cleanPin = pin?.trim()?.takeIf { it.length == 4 && it.all(Char::isDigit) }
        val newProfile = UserProfile(
            id = "profile_${System.currentTimeMillis()}",
            name = cleanName,
            avatarColor = avatarColor,
            isKidsMode = isKidsMode,
            pin = cleanPin
        )
        val updated = _profiles.value + newProfile
        persistProfiles(updated)
        _profiles.value = updated
        prefs.edit().putString("active_profile_id", newProfile.id).apply()
        _activeProfile.value = newProfile
        return newProfile
    }

    fun setProfilePin(profileId: String, newPin: String?) {
        val cleanPin = newPin?.trim()?.takeIf { it.length == 4 && it.all(Char::isDigit) }
        val updated = _profiles.value.map {
            if (it.id == profileId) it.copy(pin = cleanPin) else it
        }
        persistProfiles(updated)
        _profiles.value = updated
        if (_activeProfile.value.id == profileId) {
            _activeProfile.value = _activeProfile.value.copy(pin = cleanPin)
        }
    }

    fun renameProfile(profileId: String, newName: String) {
        val clean = newName.trim()
        if (clean.isBlank()) return
        val updated = _profiles.value.map {
            if (it.id == profileId) it.copy(name = clean) else it
        }
        persistProfiles(updated)
        _profiles.value = updated
        if (_activeProfile.value.id == profileId) {
            _activeProfile.value = _activeProfile.value.copy(name = clean)
        }
    }

    fun deleteProfile(profileId: String): Boolean {
        if (profileId == DEFAULT_PROFILE_ID) return false
        val updated = _profiles.value.filterNot { it.id == profileId }
        if (updated.size == _profiles.value.size) return false
        persistProfiles(updated)
        _profiles.value = updated
        if (_activeProfile.value.id == profileId) {
            switchProfile(DEFAULT_PROFILE_ID)
        }
        return true
    }

    private fun persistProfiles(list: List<UserProfile>) {
        val arr = JSONArray()
        list.forEach { p ->
            arr.put(
                JSONObject().apply {
                    put("id", p.id)
                    put("name", p.name)
                    put("avatarColor", p.avatarColor)
                    put("isKidsMode", p.isKidsMode)
                    if (!p.pin.isNullOrBlank()) put("pin", p.pin)
                }
            )
        }
        prefs.edit().putString("profiles_json", arr.toString()).apply()
    }

    companion object {
        const val DEFAULT_PROFILE_ID = "default"
    }
}
