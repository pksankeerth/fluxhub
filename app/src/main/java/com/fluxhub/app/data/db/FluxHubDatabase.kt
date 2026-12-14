package com.fluxhub.app.data.db

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import com.fluxhub.app.data.ConnectorRepository
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

@Database(
    entities = [VodCatalogEntity::class, MyListEntity::class, LiveChannelEntity::class],
    version = 3,
    exportSchema = false
)
abstract class FluxHubDatabase : RoomDatabase() {

    abstract fun vodCatalogDao(): VodCatalogDao
    abstract fun liveChannelDao(): LiveChannelDao

    suspend fun seedIfEmpty(repo: ConnectorRepository = ConnectorRepository()) = withContext(Dispatchers.IO) {
        val vodDao = vodCatalogDao()
        if (vodDao.count() == 0) {
            val seededVod = repo.getDiscoveryCatalog().map { item ->
                VodCatalogEntity.fromMediaItem(
                    item = item,
                    inMyList = item.id == "sample-dune-part-two"
                )
            }
            vodDao.upsertAll(seededVod)
            vodDao.addToMyList(MyListEntity(profileId = "default", vodId = "sample-dune-part-two"))
        }

        val channelDao = liveChannelDao()
        if (channelDao.count() == 0) {
            channelDao.upsertAll(
                listOf(
                    LiveChannelEntity(
                        id = "demo-star-sports-1",
                        profileId = "default",
                        channelName = "Star Sports 1 HD (Demo - No Stream)",
                        category = "Sports",
                        epgId = "star.sports.1.in",
                        streamUrl = "",
                        language = "English",
                        qualityLabel = "1080p 50fps",
                        isConnected = false,
                        isFavorite = false,
                        isDemo = true
                    ),
                    LiveChannelEntity(
                        id = "demo-tnt-sports-1",
                        profileId = "default",
                        channelName = "TNT Sports 1 (Demo - No Stream)",
                        category = "Sports",
                        epgId = "tnt.sports.1.uk",
                        streamUrl = "",
                        language = "English",
                        qualityLabel = "1080p",
                        isConnected = false,
                        isFavorite = false,
                        isDemo = true
                    )
                )
            )
        }
    }

    companion object {
        @Volatile
        private var INSTANCE: FluxHubDatabase? = null

        fun getInstance(context: Context): FluxHubDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    FluxHubDatabase::class.java,
                    "fluxhub_catalog.db"
                )
                    .fallbackToDestructiveMigration()
                    .build()
                    .also { INSTANCE = it }
            }
        }
    }
}
