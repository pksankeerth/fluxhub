package com.fluxhub.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.lifecycle.lifecycleScope
import coil.Coil
import coil.ImageLoader
import coil.disk.DiskCache
import coil.memory.MemoryCache
import com.fluxhub.app.data.CatalogMetadataClient
import com.fluxhub.app.data.db.FluxHubDatabase
import com.fluxhub.app.data.migration.LegacyCloudStreamCleanupMigration
import com.fluxhub.app.player.SingletonPlayerManager
import com.fluxhub.app.ui.FluxHubApp
import com.fluxhub.app.ui.theme.FluxHubTheme
import kotlinx.coroutines.launch
import okhttp3.OkHttpClient
import java.io.File

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        val coilHttpClient = OkHttpClient.Builder()
            .addInterceptor { chain ->
                val req = chain.request().newBuilder()
                    .header("User-Agent", "FluxHub/${BuildConfig.VERSION_NAME} (Android TV)")
                    .build()
                chain.proceed(req)
            }
            .build()

        Coil.setImageLoader(
            ImageLoader.Builder(applicationContext)
                .okHttpClient(coilHttpClient)
                .memoryCache {
                    MemoryCache.Builder(applicationContext)
                        .maxSizePercent(0.25)
                        .build()
                }
                .diskCache {
                    DiskCache.Builder()
                        .directory(File(applicationContext.cacheDir, "coil_image_cache"))
                        .maxSizeBytes(50L * 1024L * 1024L)
                        .build()
                }
                .crossfade(true)
                .build()
        )

        lifecycleScope.launch {
            LegacyCloudStreamCleanupMigration.runIfNeeded(applicationContext)
            val db = FluxHubDatabase.getInstance(applicationContext)
            db.seedIfEmpty()
            CatalogMetadataClient(applicationContext).syncCatalog(db)
        }

        setContent {
            FluxHubTheme {
                FluxHubApp()
            }
        }
    }

    override fun onDestroy() {
        if (!isChangingConfigurations) {
            SingletonPlayerManager.releasePlayer()
        }
        super.onDestroy()
    }
}
