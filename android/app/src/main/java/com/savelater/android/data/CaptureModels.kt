package com.savelater.android.data

enum class CaptureStatus {
    QUEUED,
    UPLOADING,
    SAVED,
    FAILED
}

enum class CaptureType {
    IMAGE,
    LINK,
    TEXT
}

data class AccountBinding(
    val userId: String,
    val userEmail: String,
    val serverUrl: String,
    val deviceToken: String
)

data class LocalCapture(
    val id: String,
    val type: CaptureType,
    val localFilePath: String?,
    val mimeType: String?,
    val sourceUrl: String,
    val rawText: String,
    val userNote: String,
    val tags: String = "",
    val status: CaptureStatus,
    val lastError: String?,
    val accountId: String? = null,
    val accountEmail: String? = null,
    val serverUrl: String? = null,
    val createdAtMs: Long,
    val updatedAtMs: Long
)

sealed class UploadOutcome {
    data class Saved(val capture: LocalCapture) : UploadOutcome()
    data class Queued(val capture: LocalCapture, val reason: String) : UploadOutcome()
    data class Unassigned(val capture: LocalCapture) : UploadOutcome()
    data class AccountMismatch(val capture: LocalCapture) : UploadOutcome()
    data class Failed(
        val capture: LocalCapture,
        val error: String,
        val isAuthError: Boolean = false
    ) : UploadOutcome()
}

fun normalizeServerUrl(url: String?): String? {
    val clean = url?.trim()?.trimEnd('/')
    return if (clean.isNullOrEmpty()) null else clean
}
