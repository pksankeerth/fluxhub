package com.fluxhub.app.data.db

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

@Dao
interface VodCatalogDao {

    @Query("SELECT * FROM vod_catalog ORDER BY title ASC LIMIT :limit")
    fun observeAll(limit: Int = 200): Flow<List<VodCatalogEntity>>

    @Query("SELECT * FROM vod_catalog WHERE mediaType = :mediaType ORDER BY title ASC LIMIT :limit")
    fun observeByMediaType(mediaType: String, limit: Int = 200): Flow<List<VodCatalogEntity>>

    @Query("SELECT * FROM vod_catalog WHERE inMyList = 1 ORDER BY title ASC")
    fun observeMyList(): Flow<List<VodCatalogEntity>>

    @Query("SELECT vodId FROM my_list_entries WHERE profileId = :profileId")
    fun observeMyListIds(profileId: String): Flow<List<String>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun addToMyList(entry: MyListEntity)

    @Query("DELETE FROM my_list_entries WHERE profileId = :profileId AND vodId = :vodId")
    suspend fun removeFromMyList(profileId: String, vodId: String)

    @Query(
        """
        SELECT * FROM vod_catalog
        WHERE title LIKE '%' || :query || '%'
        ORDER BY title ASC
        LIMIT :limit
        """
    )
    suspend fun searchByTitle(query: String, limit: Int = 100): List<VodCatalogEntity>

    @Query("SELECT * FROM vod_catalog WHERE qualityTier = :qualityTier ORDER BY title ASC LIMIT :limit")
    suspend fun findByQualityTier(qualityTier: String, limit: Int = 100): List<VodCatalogEntity>

    @Query("UPDATE vod_catalog SET inMyList = :inMyList WHERE id = :id")
    suspend fun setInMyList(id: String, inMyList: Boolean)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(items: List<VodCatalogEntity>)

    @Query("SELECT COUNT(*) FROM vod_catalog")
    suspend fun count(): Int
}

@Dao
interface LiveChannelDao {

    @Query("SELECT * FROM live_channels WHERE profileId = :profileId ORDER BY category ASC, channelName ASC LIMIT :limit")
    fun observeByProfile(profileId: String, limit: Int = 400): Flow<List<LiveChannelEntity>>

    @Query("SELECT * FROM live_channels ORDER BY category ASC, channelName ASC LIMIT :limit")
    fun observeAll(limit: Int = 250): Flow<List<LiveChannelEntity>>

    @Query("SELECT * FROM live_channels WHERE category = :category ORDER BY channelName ASC LIMIT :limit")
    suspend fun findByCategory(category: String, limit: Int = 200): List<LiveChannelEntity>

    @Query(
        """
        SELECT * FROM live_channels
        WHERE profileId = :profileId
          AND (channelName LIKE '%' || :query || '%' OR category LIKE '%' || :query || '%')
        ORDER BY channelName ASC
        LIMIT :limit
        """
    )
    suspend fun searchChannels(profileId: String, query: String, limit: Int = 150): List<LiveChannelEntity>

    @Query("SELECT * FROM live_channels WHERE epgId = :epgId LIMIT 1")
    suspend fun findByEpgId(epgId: String): LiveChannelEntity?

    @Query("SELECT DISTINCT category FROM live_channels WHERE profileId = :profileId ORDER BY category ASC")
    fun observeCategories(profileId: String): Flow<List<String>>

    @Query("DELETE FROM live_channels WHERE profileId = :profileId AND isDemo = 1")
    suspend fun deleteDemoChannels(profileId: String)

    @Query("DELETE FROM live_channels WHERE profileId = :profileId")
    suspend fun deleteAllForProfile(profileId: String)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(channels: List<LiveChannelEntity>)

    @Query("SELECT COUNT(*) FROM live_channels WHERE profileId = :profileId")
    suspend fun countForProfile(profileId: String): Int

    @Query("SELECT COUNT(*) FROM live_channels")
    suspend fun count(): Int
}
