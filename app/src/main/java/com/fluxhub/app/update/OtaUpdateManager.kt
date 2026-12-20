package com.fluxhub.app.update

import android.app.DownloadManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import com.fluxhub.app.BuildConfig
import com.fluxhub.app.model.AppReleaseInfo
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.URL
import javax.net.ssl.HttpsURLConnection

/**
 * GitHub Release & Firebase version.json OTA Updater for FluxHub:
 * Checks /releases/latest and https://fluxhub-tv.web.app/version.json over HTTPS,
 * compares SemVer + buildNumber against BuildConfig, downloads fluxhub-release.apk
 * via DownloadManager or HTTPS stream, and launches the Android package installer.
 */
class OtaUpdateManager(private val context: Context) {

    fun parseSemverParts(versionString: String): List<Int> {
        val cleaned = versionString.trim()
            .removePrefix("web-v")
            .removePrefix("WEB-V")
            .removePrefix("v")
            .removePrefix("V")
            .substringBefore("-")
            .substringBefore("+")
        return cleaned.split(".")
            .mapNotNull { it.toIntOrNull() }
            .ifEmpty { listOf(0, 0, 0) }
    }

    fun isNewerVersion(remoteVersion: String, currentVersion: String = BuildConfig.VERSION_NAME): Boolean {
        val remote = parseSemverParts(remoteVersion)
        val local = parseSemverParts(currentVersion)
        val maxLen = maxOf(remote.size, local.size)
        for (i in 0 until maxLen) {
            val r = remote.getOrElse(i) { 0 }
            val l = local.getOrElse(i) { 0 }
            if (r > l) return true
            if (r < l) return false
        }
        return false
    }

    private fun fetchVersionJson(): Triple<String, Int, String>? {
        return runCatching {
            val conn = (URL(VERSION_JSON_URL).openConnection() as HttpsURLConnection).apply {
                connectTimeout = 8_000
                readTimeout = 8_000
                requestMethod = "GET"
                setRequestProperty("Accept", "application/json")
                setRequestProperty("User-Agent", "FluxHub-Android/${BuildConfig.VERSION_NAME}")
            }
            val code = conn.responseCode
            if (code != 200) {
                conn.disconnect()
                return@runCatching null
            }
            val body = conn.inputStream.bufferedReader().use { it.readText() }
            conn.disconnect()
            val json = JSONObject(body)
            val version = json.optString("version", "")
            val build = json.optInt("build", json.optInt("buildNumber", 0))
            val apkUrl = json.optString("apkUrl", DEFAULT_APK_URL)
            if (version.isBlank() && build <= 0) null else Triple(version, build, apkUrl)
        }.getOrNull()
    }

    suspend fun checkLatestGitHubRelease(repoSlug: String = DEFAULT_REPO_SLUG): Result<AppReleaseInfo> = withContext(Dispatchers.IO) {
        val cleanSlug = repoSlug.trim()
            .removePrefix("https://github.com/")
            .trim('/')
            .ifBlank { DEFAULT_REPO_SLUG }
        if (!cleanSlug.contains("/")) {
            return@withContext Result.failure(IllegalArgumentException("Enter repository as owner/repo (e.g. $DEFAULT_REPO_SLUG)"))
        }

        val versionJsonMeta = fetchVersionJson()

        val githubResult = runCatching {
            val apiUrl = URL("https://api.github.com/repos/$cleanSlug/releases/latest")
            val conn = (apiUrl.openConnection() as HttpsURLConnection).apply {
                connectTimeout = 10_000
                readTimeout = 10_000
                requestMethod = "GET"
                setRequestProperty("Accept", "application/vnd.github+json")
                setRequestProperty("User-Agent", "FluxHub-Android/${BuildConfig.VERSION_NAME}")
            }
            val code = conn.responseCode
            if (code != 200) {
                conn.disconnect()
                throw IllegalStateException("GitHub Releases returned HTTP $code.")
            }
            val body = conn.inputStream.bufferedReader().use { it.readText() }
            conn.disconnect()

            val json = JSONObject(body)
            val tagName = json.optString("tag_name", BuildConfig.VERSION_NAME)
            val cleanTagVer = tagName.removePrefix("web-v").removePrefix("v").removePrefix("V")
            val releaseBody = json.optString("body", "Latest build of OmiaHub.")
            val htmlUrl = json.optString("html_url", "https://github.com/$cleanSlug/releases/latest")

            var apkUrl = "https://github.com/$cleanSlug/releases/latest/download/fluxhub-release.apk"
            val assets = json.optJSONArray("assets")
            if (assets != null) {
                for (i in 0 until assets.length()) {
                    val asset = assets.getJSONObject(i)
                    val name = asset.optString("name", "")
                    if (name.equals("fluxhub-release.apk", ignoreCase = true)) {
                        apkUrl = asset.optString("browser_download_url", apkUrl)
                        break
                    } else if (name.endsWith(".apk", ignoreCase = true)) {
                        apkUrl = asset.optString("browser_download_url", apkUrl)
                    }
                }
            }

            val isNewerByTag = isNewerVersion(tagName, BuildConfig.VERSION_NAME)
            val isNewerByBuild = versionJsonMeta != null && (
                versionJsonMeta.second > BuildConfig.VERSION_CODE ||
                    (versionJsonMeta.first.isNotBlank() && isNewerVersion(versionJsonMeta.first, BuildConfig.VERSION_NAME))
                )

            val displayVersion = if (versionJsonMeta != null && versionJsonMeta.second > BuildConfig.VERSION_CODE && versionJsonMeta.first.isNotBlank()) {
                versionJsonMeta.first
            } else {
                cleanTagVer
            }

            AppReleaseInfo(
                latestVersion = displayVersion,
                releaseNotes = releaseBody,
                apkDownloadUrl = apkUrl,
                htmlReleaseUrl = htmlUrl,
                isUpdateAvailable = isNewerByTag || isNewerByBuild
            )
        }

        if (githubResult.isSuccess) {
            return@withContext githubResult
        }

        // Fallback to version.json if GitHub API is rate-limited or unreachable
        if (versionJsonMeta != null) {
            val (ver, build, apkUrl) = versionJsonMeta
            val isNewer = build > BuildConfig.VERSION_CODE ||
                (ver.isNotBlank() && isNewerVersion(ver, BuildConfig.VERSION_NAME))
            return@withContext Result.success(
                AppReleaseInfo(
                    latestVersion = ver.ifBlank { "Build $build" },
                    releaseNotes = "OmiaHub v$ver (Build $build) is ready to install.",
                    apkDownloadUrl = apkUrl.ifBlank { DEFAULT_APK_URL },
                    htmlReleaseUrl = "https://github.com/$cleanSlug/releases/latest",
                    isUpdateAvailable = isNewer
                )
            )
        }

        githubResult
    }

    fun downloadWithDownloadManager(
        apkUrl: String,
        onComplete: (File) -> Unit,
        onError: (String) -> Unit
    ) {
        try {
            val updatesDir = File(context.getExternalFilesDir(null), "updates").apply { mkdirs() }
            val outFile = File(updatesDir, "fluxhub-release.apk")
            if (outFile.exists()) outFile.delete()

            val dm = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
            val req = DownloadManager.Request(Uri.parse(apkUrl))
                .setTitle("OmiaHub Update")
                .setDescription("Downloading fluxhub-release.apk")
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                .setDestinationInExternalFilesDir(context, null, "updates/fluxhub-release.apk")
                .setAllowedOverMetered(true)
                .setAllowedOverRoaming(true)

            val downloadId = dm.enqueue(req)
            val receiver = object : BroadcastReceiver() {
                override fun onReceive(ctx: Context?, intent: Intent?) {
                    val id = intent?.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1L) ?: -1L
                    if (id != downloadId) return
                    runCatching { context.unregisterReceiver(this) }
                    if (outFile.exists() && outFile.length() > 0L) {
                        onComplete(outFile)
                    } else {
                        onError("DownloadManager finished without a valid APK.")
                    }
                }
            }
            ContextCompat.registerReceiver(
                context,
                receiver,
                IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE),
                ContextCompat.RECEIVER_NOT_EXPORTED
            )
        } catch (e: Exception) {
            onError(e.message ?: "DownloadManager failed")
        }
    }

    suspend fun downloadApk(
        apkUrl: String,
        onProgress: (Float) -> Unit
    ): Result<File> = withContext(Dispatchers.IO) {
        if (!apkUrl.startsWith("https://", ignoreCase = true)) {
            return@withContext Result.failure(IllegalArgumentException("HTTPS required for APK downloads."))
        }
        runCatching {
            val updatesDir = File(context.cacheDir, "updates").apply { mkdirs() }
            val outFile = File(updatesDir, "FluxHub-update.apk")
            if (outFile.exists()) outFile.delete()

            val conn = (URL(apkUrl).openConnection() as HttpsURLConnection).apply {
                connectTimeout = 15_000
                readTimeout = 30_000
                instanceFollowRedirects = true
                setRequestProperty("User-Agent", "FluxHub-Android/${BuildConfig.VERSION_NAME}")
            }
            val totalBytes = conn.contentLengthLong
            conn.inputStream.use { input ->
                FileOutputStream(outFile).use { output ->
                    val buffer = ByteArray(16 * 1024)
                    var downloaded = 0L
                    while (true) {
                        val read = input.read(buffer)
                        if (read == -1) break
                        output.write(buffer, 0, read)
                        downloaded += read
                        if (totalBytes > 0) {
                            onProgress((downloaded.toFloat() / totalBytes.toFloat()).coerceIn(0f, 1f))
                        }
                    }
                }
            }
            conn.disconnect()
            onProgress(1f)
            outFile
        }
    }

    fun promptInstallApk(apkFile: File) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !context.packageManager.canRequestPackageInstalls()) {
            val permIntent = Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:${context.packageName}")
            ).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(permIntent)
            return
        }

        val uri = FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            apkFile
        )
        val installIntent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(installIntent)
    }

    companion object {
        const val DEFAULT_REPO_SLUG = "pksankeerth/fluxhub"
        const val LATEST_RELEASE_API = "https://api.github.com/repos/$DEFAULT_REPO_SLUG/releases/latest"
        const val VERSION_JSON_URL = "https://fluxhub-tv.web.app/version.json"
        const val DEFAULT_APK_URL = "https://github.com/$DEFAULT_REPO_SLUG/releases/latest/download/fluxhub-release.apk"
    }
}
