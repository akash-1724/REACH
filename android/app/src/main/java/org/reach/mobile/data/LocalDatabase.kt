package org.reach.mobile.data

import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.RoomDatabase
import androidx.room.Upsert

@Entity(tableName = "local_metadata")
internal data class LocalMetadata(
    @PrimaryKey val key: String,
    val revision: Int,
)

@Dao
internal interface LocalMetadataDao {
    @Query("SELECT revision FROM local_metadata WHERE `key` = :key")
    suspend fun revision(key: String): Int?

    @Upsert
    suspend fun save(metadata: LocalMetadata)
}

@Database(entities = [LocalMetadata::class], version = 1, exportSchema = true)
internal abstract class LocalDatabase : RoomDatabase() {
    abstract fun metadata(): LocalMetadataDao
}

internal class LocalMetadataRepository(private val dao: LocalMetadataDao) {
    suspend fun schemaFixtureRevision(): Int? = dao.revision(FIXTURE_KEY)

    suspend fun saveSchemaFixtureRevision(revision: Int) {
        require(revision > 0)
        dao.save(LocalMetadata(FIXTURE_KEY, revision))
    }

    private companion object {
        const val FIXTURE_KEY = "schema-fixture"
    }
}
