package org.reach.mobile.data

import androidx.room.Room
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import java.util.UUID

@RunWith(AndroidJUnit4::class)
class LocalDatabaseTest {
    @Test
    fun syntheticMetadataSurvivesReopen() = runBlocking {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val name = "reach-room-test-${UUID.randomUUID()}.db"
        try {
            val first = Room.databaseBuilder(context, LocalDatabase::class.java, name).build()
            try {
                val repository = LocalMetadataRepository(first.metadata())
                assertNull(repository.schemaFixtureRevision())
                repository.saveSchemaFixtureRevision(1)
            } finally {
                first.close()
            }
            val reopened = Room.databaseBuilder(context, LocalDatabase::class.java, name).build()
            try {
                assertEquals(1, LocalMetadataRepository(reopened.metadata()).schemaFixtureRevision())
            } finally {
                reopened.close()
            }
        } finally {
            context.deleteDatabase(name)
        }
        Unit
    }
}
