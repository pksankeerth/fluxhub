package com.fluxhub.app.data

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.Credentials
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.util.concurrent.TimeUnit

/**
 * WebDAV Pull (GET) and Push (PUT) manager backed by OkHttp and Jetpack Preferences DataStore.
 */
class WebDavSyncManager(
    private val client: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .writeTimeout(15, TimeUnit.SECONDS)
        .build()
) {

    suspend fun pullConfig(
        context: Context,
        fileUrl: String,
        username: String,
        appPassword: String,
        activeProfileId: String
    ): Result<Int> = withContext(Dispatchers.IO) {
        val cleanUrl = fileUrl.trim()
        if (!cleanUrl.startsWith("https://", ignoreCase = true)) {
            return@withContext Result.failure(IllegalArgumentException("HTTPS WebDAV URL is required."))
        }

        ConfigStorage.saveWebDavConfig(context, cleanUrl, username, appPassword)

        runCatching {
            val requestBuilder = Request.Builder()
                .url(cleanUrl)
                .get()
            if (username.isNotBlank() || appPassword.isNotBlank()) {
                requestBuilder.header("Authorization", Credentials.basic(username.trim(), appPassword))
            }

            client.newCall(requestBuilder.build()).execute().use { response ->
                if (!response.isSuccessful) {
                    throw IllegalStateException("WebDAV GET failed: HTTP ${response.code}")
                }
                val body = response.body?.string()
                    ?: throw IllegalStateException("Empty response from WebDAV server.")
                ConfigStorage.importMasterConfigJson(context, body, activeProfileId).getOrThrow()
            }
        }
    }

    suspend fun pushConfig(
        context: Context,
        fileUrl: String,
        username: String,
        appPassword: String,
        activeProfileId: String
    ): Result<Unit> = withContext(Dispatchers.IO) {
        val cleanUrl = fileUrl.trim()
        if (!cleanUrl.startsWith("https://", ignoreCase = true)) {
            return@withContext Result.failure(IllegalArgumentException("HTTPS WebDAV URL is required."))
        }

        ConfigStorage.saveWebDavConfig(context, cleanUrl, username, appPassword)

        runCatching {
            val masterJson = ConfigStorage.exportMasterConfigJson(context, activeProfileId)
            val requestBody = masterJson.toRequestBody("application/json; charset=utf-8".toMediaType())

            val requestBuilder = Request.Builder()
                .url(cleanUrl)
                .put(requestBody)
            if (username.isNotBlank() || appPassword.isNotBlank()) {
                requestBuilder.header("Authorization", Credentials.basic(username.trim(), appPassword))
            }

            client.newCall(requestBuilder.build()).execute().use { response ->
                if (!response.isSuccessful) {
                    throw IllegalStateException("WebDAV PUT failed: HTTP ${response.code}")
                }
            }
        }
    }
}
