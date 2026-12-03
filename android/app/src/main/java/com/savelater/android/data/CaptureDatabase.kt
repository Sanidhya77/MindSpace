package com.savelater.android.data

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper

interface CaptureDao {
    fun upsert(capture: LocalCapture)
    fun getById(id: String): LocalCapture?
    fun listAll(): List<LocalCapture>
    fun deleteById(id: String)
}

class CaptureDatabase(context: Context) :
    SQLiteOpenHelper(context, "savelater_queue.db", null, 3), CaptureDao {

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE captures (
                id TEXT PRIMARY KEY,
                type TEXT NOT NULL,
                local_file_path TEXT,
                mime_type TEXT,
                source_url TEXT NOT NULL,
                raw_text TEXT NOT NULL,
                user_note TEXT NOT NULL,
                tags TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL,
                last_error TEXT,
                account_id TEXT,
                account_email TEXT,
                server_url TEXT,
                created_at_ms INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL
            )
            """.trimIndent()
        )
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        if (oldVersion < 2) {
            db.execSQL("ALTER TABLE captures ADD COLUMN account_id TEXT")
            db.execSQL("ALTER TABLE captures ADD COLUMN account_email TEXT")
            db.execSQL("ALTER TABLE captures ADD COLUMN server_url TEXT")
        }
        if (oldVersion < 3) {
            db.execSQL("ALTER TABLE captures ADD COLUMN tags TEXT NOT NULL DEFAULT ''")
        }
    }

    override fun upsert(capture: LocalCapture) {
        val values = ContentValues().apply {
            put("id", capture.id)
            put("type", capture.type.name)
            put("local_file_path", capture.localFilePath)
            put("mime_type", capture.mimeType)
            put("source_url", capture.sourceUrl)
            put("raw_text", capture.rawText)
            put("user_note", capture.userNote)
            put("tags", capture.tags)
            put("status", capture.status.name)
            put("last_error", capture.lastError)
            put("account_id", capture.accountId)
            put("account_email", capture.accountEmail)
            put("server_url", capture.serverUrl)
            put("created_at_ms", capture.createdAtMs)
            put("updated_at_ms", capture.updatedAtMs)
        }
        writableDatabase.insertWithOnConflict(
            "captures",
            null,
            values,
            SQLiteDatabase.CONFLICT_REPLACE
        )
    }

    override fun getById(id: String): LocalCapture? {
        readableDatabase.rawQuery(
            "SELECT * FROM captures WHERE id = ? LIMIT 1",
            arrayOf(id)
        ).use { c ->
            if (!c.moveToFirst()) return null
            return readRow(c)
        }
    }

    override fun listAll(): List<LocalCapture> {
        val result = mutableListOf<LocalCapture>()
        readableDatabase.rawQuery(
            "SELECT * FROM captures ORDER BY created_at_ms DESC",
            null
        ).use { c ->
            while (c.moveToNext()) {
                result.add(readRow(c))
            }
        }
        return result
    }

    override fun deleteById(id: String) {
        writableDatabase.delete("captures", "id = ?", arrayOf(id))
    }

    private fun readRow(c: android.database.Cursor): LocalCapture {
        return LocalCapture(
            id = c.getString(c.getColumnIndexOrThrow("id")),
            type = CaptureType.valueOf(c.getString(c.getColumnIndexOrThrow("type"))),
            localFilePath = c.getString(c.getColumnIndexOrThrow("local_file_path")),
            mimeType = c.getString(c.getColumnIndexOrThrow("mime_type")),
            sourceUrl = c.getString(c.getColumnIndexOrThrow("source_url")),
            rawText = c.getString(c.getColumnIndexOrThrow("raw_text")),
            userNote = c.getString(c.getColumnIndexOrThrow("user_note")),
            tags = c.getColumnIndex("tags").let { idx -> if (idx >= 0) c.getString(idx) else "" },
            status = CaptureStatus.valueOf(c.getString(c.getColumnIndexOrThrow("status"))),
            lastError = c.getString(c.getColumnIndexOrThrow("last_error")),
            accountId = c.getString(c.getColumnIndexOrThrow("account_id")),
            accountEmail = c.getString(c.getColumnIndexOrThrow("account_email")),
            serverUrl = c.getString(c.getColumnIndexOrThrow("server_url")),
            createdAtMs = c.getLong(c.getColumnIndexOrThrow("created_at_ms")),
            updatedAtMs = c.getLong(c.getColumnIndexOrThrow("updated_at_ms"))
        )
    }
}
