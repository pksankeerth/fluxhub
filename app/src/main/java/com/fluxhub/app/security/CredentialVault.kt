package com.fluxhub.app.security

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

class CredentialVault(context: Context) {

    private val prefs = context.getSharedPreferences("fluxhub_secure_vault", Context.MODE_PRIVATE)
    private val keyAlias = "FluxHubMasterAesGcmKey"

    init {
        migrateLegacyKeysToDefaultIfNeeded()
    }

    private fun getOrCreateKey(): SecretKey {
        val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        val existing = keyStore.getKey(keyAlias, null) as? SecretKey
        if (existing != null) return existing

        val keyGenerator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        val spec = KeyGenParameterSpec.Builder(
            keyAlias,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        keyGenerator.init(spec)
        return keyGenerator.generateKey()
    }

    private fun migrateLegacyKeysToDefaultIfNeeded() {
        if (prefs.getBoolean("migrated_v055_profiles", false)) return
        val editor = prefs.edit()
        prefs.all.forEach { (key, value) ->
            if (key.startsWith("secret_") && !key.startsWith("secret_default_") && !key.startsWith("secret_profile_") && value is String) {
                val rawKey = key.removePrefix("secret_")
                val scopedKey = "secret_default_$rawKey"
                if (!prefs.contains(scopedKey)) {
                    editor.putString(scopedKey, value)
                }
            }
        }
        editor.putBoolean("migrated_v055_profiles", true).apply()
    }

    private fun scopedPrefKey(profileId: String, key: String): String =
        "secret_${profileId}_$key"

    fun saveSecret(profileId: String, key: String, plainSecret: String) {
        if (plainSecret.isBlank()) return
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey())
        val iv = cipher.iv
        val encrypted = cipher.doFinal(plainSecret.toByteArray(Charsets.UTF_8))
        val payload = Base64.encodeToString(iv + encrypted, Base64.NO_WRAP)
        prefs.edit().putString(scopedPrefKey(profileId, key), payload).apply()
    }

    fun readSecret(profileId: String, key: String): String? {
        val payload = prefs.getString(scopedPrefKey(profileId, key), null) ?: return null
        return runCatching {
            val raw = Base64.decode(payload, Base64.NO_WRAP)
            val iv = raw.copyOfRange(0, 12)
            val ciphertext = raw.copyOfRange(12, raw.size)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), GCMParameterSpec(128, iv))
            String(cipher.doFinal(ciphertext), Charsets.UTF_8)
        }.getOrNull()
    }

    fun deleteSecret(profileId: String, key: String) {
        prefs.edit().remove(scopedPrefKey(profileId, key)).apply()
    }

    // Backwards-compatible overloads scoped to "default" profile
    fun saveSecret(key: String, plainSecret: String) = saveSecret("default", key, plainSecret)
    fun readSecret(key: String): String? = readSecret("default", key)
    fun deleteSecret(key: String) = deleteSecret("default", key)
}
