package com.fluxhub.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.lifecycle.lifecycleScope
import com.fluxhub.app.data.CatalogMetadataClient
import com.fluxhub.app.data.db.FluxHubDatabase
import com.fluxhub.app.data.migration.LegacyCloudStreamCleanupMigration
import com.fluxhub.app.player.SingletonPlayerManager
import com.fluxhub.app.ui.FluxHubApp
import com.fluxhub.app.ui.theme.FluxHubTheme
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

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
