package com.fluxhub.app.data.providers

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.URL
import javax.net.ssl.HttpsURLConnection

data class PluginRepoEntry(
    val url: String,
    val name: String,
    val discoveredPlugins: List<String> = emptyList()
)

/**
 * Optional multi-repo JSON URL manager for .cs3 plugin repositories
 * (matching FLOX's CloudStream repo JSON format).
 */
class PluginRepoManager(context: Context) {

    private val prefs = context.getSharedPreferences("fluxhub_plugin_repos", Context.MODE_PRIVATE)

    fun listRepos(): List<PluginRepoEntry> {
        val raw = prefs.getString("repos_json", null) ?: return emptyList()
        return runCatching {
            val arr = JSONArray(raw)
            buildList {
                for (i in 0 until arr.length()) {
                    val obj = arr.optJSONObject(i) ?: continue
                    val url = obj.optString("url")
                    val name = obj.optString("name", url)
                    val pluginsArr = obj.optJSONArray("plugins")
                    val plugins = if (pluginsArr != null) {
                        (0 until pluginsArr.length()).mapNotNull { pluginsArr.optString(it).takeIf { p -> p.isNotBlank() } }
                    } else emptyList()
                    if (url.isNotBlank()) add(PluginRepoEntry(url, name, plugins))
                }
            }
        }.getOrDefault(emptyList())
    }

    suspend fun addAndSyncRepo(rawUrl: String): Result<PluginRepoEntry> = withContext(Dispatchers.IO) {
        val cleanUrl = rawUrl.trim()
        if (!cleanUrl.startsWith("https://", ignoreCase = true)) {
            return@withContext Result.failure(IllegalArgumentException("HTTPS repository URL is required."))
        }
        runCatching {
            val body = fetchHttps(cleanUrl) ?: throw IllegalStateException("Unable to fetch repository JSON.")
            val root = JSONObject(body)
            val repoName = root.optString("name", cleanUrl.substringAfterLast("/").ifBlank { "Plugin Repo" })
            val discovered = mutableListOf<String>()

            val pluginLists = root.optJSONArray("pluginLists")
            if (pluginLists != null) {
                for (i in 0 until minOf(pluginLists.length(), 6)) {
                    val listUrl = pluginLists.optString(i).trim()
                    if (!listUrl.startsWith("https://", true)) continue
                    val listBody = fetchHttps(listUrl) ?: continue
                    val listArr = runCatching { JSONArray(listBody) }.getOrNull() ?: continue
                    for (j in 0 until listArr.length()) {
                        val pObj = listArr.optJSONObject(j) ?: continue
                        val pName = pObj.optString("name", pObj.optString("internalName")).trim()
                        if (pName.isNotBlank() && !discovered.contains(pName)) discovered.add(pName)
                    }
                }
            }

            val entry = PluginRepoEntry(cleanUrl, repoName, discovered)
            val updated = (listRepos().filterNot { it.url == cleanUrl } + entry)
            saveAll(updated)
            entry
        }
    }

    fun removeRepo(url: String) {
        saveAll(listRepos().filterNot { it.url == url })
    }

    private fun saveAll(repos: List<PluginRepoEntry>) {
        val arr = JSONArray()
        repos.forEach { r ->
            arr.put(
                JSONObject().apply {
                    put("url", r.url)
                    put("name", r.name)
                    put("plugins", JSONArray(r.discoveredPlugins))
                }
            )
        }
        prefs.edit().putString("repos_json", arr.toString()).apply()
    }

    private fun fetchHttps(url: String): String? = runCatching {
        val conn = (URL(url).openConnection() as HttpsURLConnection).apply {
            connectTimeout = 6_000
            readTimeout = 6_000
            requestMethod = "GET"
        }
        try {
            if (conn.responseCode in 200..299) conn.inputStream.bufferedReader().use { it.readText() } else null
        } finally {
            conn.disconnect()
        }
    }.getOrNull()
}
