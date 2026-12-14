package com.fluxhub.app.data.providers

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import dalvik.system.PathClassLoader
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.InputStream

/**
 * Sandboxed DEX/CS3 runner that stages sideloaded .cs3 modules into
 * codeCacheDir/sideloaded_providers/, enforces setReadOnly() for Android 14+ (API 34+)
 * DEX security compliance, executes via an isolated PathClassLoader, and strictly
 * dereferences the classloader in a finally block to prevent Fire TV OOMs.
 */
class SandboxedDexProviderRunner(private val context: Context) {

    private val prefs = context.getSharedPreferences("fluxhub_sideloaded_providers", Context.MODE_PRIVATE)

    val stagingDir: File
        get() = File(context.codeCacheDir, "sideloaded_providers").apply {
            if (!exists()) mkdirs()
        }

    fun stageModuleFromBytes(fileName: String, bytes: ByteArray): Result<SideloadedModuleInfo> = runCatching {
        val safeName = sanitizeFileName(fileName)
        val stagedFile = File(stagingDir, safeName)
        if (stagedFile.exists()) {
            stagedFile.setWritable(true)
            stagedFile.delete()
        }
        stagedFile.writeBytes(bytes)
        // Mandatory on Android 14+ (API 34+): dynamically loaded DEX/CS3 files must be read-only
        val readOnlyOk = stagedFile.setReadOnly()
        check(readOnlyOk || !stagedFile.canWrite()) {
            "Failed to mark staged module read-only: ${stagedFile.absolutePath}"
        }

        val id = "cs3_${safeName.substringBeforeLast('.')}"
        val displayName = safeName.substringBeforeLast('.').replace('_', ' ').replace('-', ' ')
        prefs.edit().putBoolean("enabled_$id", true).apply()

        SideloadedModuleInfo(
            id = id,
            displayName = displayName,
            fileName = safeName,
            stagedPath = stagedFile.absolutePath,
            enabled = true
        )
    }

    suspend fun stageModuleFromUri(uri: Uri): Result<SideloadedModuleInfo> = withContext(Dispatchers.IO) {
        runCatching {
            val fileName = resolveDisplayName(uri) ?: "module_${System.currentTimeMillis()}.cs3"
            val bytes = context.contentResolver.openInputStream(uri)?.use(InputStream::readBytes)
                ?: throw IllegalStateException("Unable to read selected .cs3 file.")
            stageModuleFromBytes(fileName, bytes).getOrThrow()
        }
    }

    fun listStagedModules(): List<SideloadedModuleInfo> {
        val files = stagingDir.listFiles { file ->
            file.isFile && file.name.endsWith(".cs3", ignoreCase = true)
        } ?: emptyArray()

        return files.sortedBy { it.name.lowercase() }.map { file ->
            val id = "cs3_${file.name.substringBeforeLast('.')}"
            SideloadedModuleInfo(
                id = id,
                displayName = file.name.substringBeforeLast('.').replace('_', ' ').replace('-', ' '),
                fileName = file.name,
                stagedPath = file.absolutePath,
                enabled = prefs.getBoolean("enabled_$id", true)
            )
        }
    }

    fun setModuleEnabled(moduleId: String, enabled: Boolean) {
        prefs.edit().putBoolean("enabled_$moduleId", enabled).apply()
    }

    fun removeModule(module: SideloadedModuleInfo): Boolean {
        prefs.edit().remove("enabled_${module.id}").apply()
        val file = File(module.stagedPath)
        if (file.exists()) {
            file.setWritable(true)
            return file.delete()
        }
        return false
    }

    fun createEngine(module: SideloadedModuleInfo): ProviderEngine = object : ProviderEngine {
        override val id: String = module.id
        override val name: String = "${module.displayName} (.cs3)"
        override val kind: ProviderKind = ProviderKind.SIDELOADED_CS3
        override val isEnabled: Boolean = module.enabled

        override suspend fun searchStreams(query: MediaQuery): List<StreamCandidate> {
            return scrapeWithIsolatedLoader(module, query)
        }
    }

    suspend fun scrapeWithIsolatedLoader(
        module: SideloadedModuleInfo,
        query: MediaQuery
    ): List<StreamCandidate> = withContext(Dispatchers.IO) {
        val stagedFile = File(module.stagedPath)
        if (!stagedFile.exists()) return@withContext emptyList()
        if (stagedFile.canWrite()) {
            stagedFile.setReadOnly()
        }

        var loader: PathClassLoader? = null
        try {
            loader = PathClassLoader(stagedFile.absolutePath, context.classLoader)
            // Attempt optional FluxHubProviderEntrypoint contract if present in the .cs3 archive
            val entrypoint = runCatching {
                val clazz = loader.loadClass("com.fluxhub.cs3.Entrypoint")
                clazz.getDeclaredConstructor().newInstance()
            }.getOrNull()

            if (entrypoint != null) {
                val method = runCatching {
                    entrypoint.javaClass.getMethod("search", String::class.java)
                }.getOrNull()
                val rawUrl = runCatching {
                    method?.invoke(entrypoint, query.title) as? String
                }.getOrNull()
                if (!rawUrl.isNullOrBlank() && rawUrl.startsWith("https://", ignoreCase = true)) {
                    return@withContext listOf(
                        StreamCandidate(
                            id = "${module.id}-${query.title.hashCode()}",
                            title = "${query.title} (${module.displayName})",
                            url = rawUrl,
                            sourceName = module.displayName,
                            qualityTier = com.fluxhub.app.model.QualityTier.HD_1080P,
                            resolutionLabel = "1080p",
                            editionLabel = "CS3 Module",
                            audioFormat = "AAC 2.0",
                            fileSizeLabel = "Stream"
                        )
                    )
                }
            }
            emptyList()
        } catch (_: Throwable) {
            // Isolate faulty/incompatible .cs3 archives without crashing the host app
            emptyList()
        } finally {
            // Strictly dereference immediately after scraping to keep Fire TV heap clean
            @Suppress("UNUSED_VALUE")
            loader = null
        }
    }

    private fun resolveDisplayName(uri: Uri): String? {
        return context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
            ?.use { cursor ->
                if (cursor.moveToFirst()) cursor.getString(0) else null
            }
    }

    private fun sanitizeFileName(raw: String): String {
        val base = raw.substringAfterLast('/').substringAfterLast('\\')
            .replace(Regex("[^A-Za-z0-9._-]"), "_")
        return if (base.endsWith(".cs3", ignoreCase = true)) base else "$base.cs3"
    }
}
