package com.fluxhub.app.update

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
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
 * GitHub Release OTA Updater for FluxHub:
 * Checks /releases/latest over HTTPS, compares SemVer, downloads the APK
 * with progress updates, and launches the Android installer via FileProvider.
 */
class OtaUpdateManager(private val context: Context) {

    fun parseSemverParts(versionString: String): List<Int> {
        val cleaned = versionString.trim()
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

    suspend fun checkLatestGitHubRelease(repoSlug: String = DEFAULT_REPO_SLUG): Result<AppReleaseInfo> = withContext(Dispatchers.IO) {
        val cleanSlug = repoSlug.trim()
            .removePrefix("https://github.com/")
            .trim('/')
            .ifBlank { DEFAULT_REPO_SLUG }
        if (!cleanSlug.contains("/")) {
            return@withContext Result.failure(IllegalArgumentException("Enter repository as owner/repo (e.g. $DEFAULT_REPO_SLUG)"))
        }

        runCatching {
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
            val releaseBody = json.optString("body", "Latest build of FluxHub.")
            val htmlUrl = json.optString("html_url", "https://github.com/$cleanSlug/releases/latest")

            var apkUrl = "https://github.com/$cleanSlug/releases/latest/download/FluxHub-latest.apk"
            val assets = json.optJSONArray("assets")
            if (assets != null) {
                for (i in 0 until assets.length()) {
                    val asset = assets.getJSONObject(i)
                    val name = asset.optString("name", "")
                    if (name.endsWith(".apk", ignoreCase = true)) {
                        apkUrl = asset.optString("browser_download_url", apkUrl)
                        break
                    }
                }
            }

            AppReleaseInfo(
                latestVersion = tagName.removePrefix("v"),
                releaseNotes = releaseBody,
                apkDownloadUrl = apkUrl,
                htmlReleaseUrl = htmlUrl,
                isUpdateAvailable = isNewerVersion(tagName, BuildConfig.VERSION_NAME)
            )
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
    }
}
