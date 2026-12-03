package com.savelater.android.data

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.Data
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import com.savelater.android.worker.UploadCaptureWorker
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.io.File
import java.util.concurrent.TimeUnit

interface ConnectivityChecker {
    fun isOnline(): Boolean
}

interface WorkScheduler {
    fun scheduleUpload(captureId: String, replaceExisting: Boolean)
}

class AndroidConnectivityChecker(private val context: Context) : ConnectivityChecker {
    override fun isOnline(): Boolean {
        val cm = context.getSystemService(ConnectivityManager::class.java) ?: return false
        val network = cm.activeNetwork ?: return false
        val caps = cm.getNetworkCapabilities(network) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }
}

class WorkManagerScheduler(private val context: Context) : WorkScheduler {
    override fun scheduleUpload(captureId: String, replaceExisting: Boolean) {
        val work = OneTimeWorkRequestBuilder<UploadCaptureWorker>()
            .setInputData(
                Data.Builder().putString(UploadCaptureWorker.KEY_CAPTURE_ID, captureId).build()
            )
            .setConstraints(
                Constraints.Builder()
                    .setRequiredNetworkType(NetworkType.CONNECTED)
                    .build()
            )
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 15, TimeUnit.SECONDS)
            .build()

        WorkManager.getInstance(context).enqueueUniqueWork(
            "mindspace_upload_$captureId",
            if (replaceExisting) ExistingWorkPolicy.REPLACE else ExistingWorkPolicy.KEEP,
            work
        )
    }
}

class CaptureRepository(
    val auth: AuthSessionProvider,
    val dao: CaptureDao,
    val api: CaptureUploader,
    private val connectivity: ConnectivityChecker,
    private val scheduler: WorkScheduler,
    private val deleteLocalFile: (String) -> Unit = { path -> runCatching { File(path).delete() } }
) {
    constructor(context: Context) : this(
        auth = AuthPreferences(context),
        dao = CaptureDatabase(context),
        api = SaveLaterApi(),
        connectivity = AndroidConnectivityChecker(context),
        scheduler = WorkManagerScheduler(context)
    )

    private val _captures = MutableStateFlow<List<LocalCapture>>(emptyList())
    val captures: StateFlow<List<LocalCapture>> = _captures.asStateFlow()

    private val _unassignedCaptures = MutableStateFlow<List<LocalCapture>>(emptyList())
    val unassignedCaptures: StateFlow<List<LocalCapture>> = _unassignedCaptures.asStateFlow()

    init {
        refreshCaptures()
    }

    fun isNetworkConnected(): Boolean = connectivity.isOnline()

    fun refreshCaptures() {
        val all = dao.listAll()
        val binding = auth.activeBinding()
        _captures.value = if (binding == null) {
            emptyList()
        } else {
            all.filter { itemBelongsToBinding(it, binding) }
        }
        _unassignedCaptures.value = all.filter { isUnassignedOrLegacy(it) }
    }

    private fun itemBelongsToBinding(item: LocalCapture, binding: AccountBinding): Boolean {
        return item.accountId == binding.userId &&
            normalizeServerUrl(item.serverUrl) == binding.serverUrl
    }

    private fun isUnassignedOrLegacy(item: LocalCapture): Boolean {
        return item.accountId.isNullOrBlank() || normalizeServerUrl(item.serverUrl) == null
    }

    private fun saveAndEmit(capture: LocalCapture): LocalCapture {
        dao.upsert(capture)
        refreshCaptures()
        return capture
    }

    /**
     * Called on every app cold start so captures interrupted mid-upload or left
     * queued across app restarts resume ONLY for the currently active account
     * and backend URL, keeping their exact capture ID.
     */
    fun recoverPendingOnStartup() {
        val all = dao.listAll()
        val now = System.currentTimeMillis()
        val active = auth.activeBinding()

        for (item in all) {
            if (item.status == CaptureStatus.UPLOADING) {
                saveAndEmit(
                    item.copy(
                        status = CaptureStatus.QUEUED,
                        lastError = null,
                        updatedAtMs = now
                    )
                )
            }
        }

        if (active != null) {
            for (item in dao.listAll()) {
                if (!itemBelongsToBinding(item, active)) continue
                when (item.status) {
                    CaptureStatus.QUEUED -> {
                        scheduler.scheduleUpload(item.id, replaceExisting = false)
                    }
                    CaptureStatus.FAILED -> {
                        if (connectivity.isOnline()) {
                            retryCapture(item.id)
                        }
                    }
                    CaptureStatus.UPLOADING, CaptureStatus.SAVED -> Unit
                }
            }
        }
        refreshCaptures()
    }

    /**
     * Triggered automatically when network connectivity returns. Re-queues ONLY
     * pending/failed captures bound to the currently active account & backend URL.
     * Unassigned, legacy, or other-account captures are never uploaded automatically.
     */
    fun retryPendingOnConnectivityRestored() {
        val active = auth.activeBinding() ?: return
        val now = System.currentTimeMillis()
        for (item in dao.listAll()) {
            if (!itemBelongsToBinding(item, active)) continue
            if (item.status == CaptureStatus.QUEUED) {
                scheduler.scheduleUpload(item.id, replaceExisting = false)
            } else if (item.status == CaptureStatus.FAILED) {
                saveAndEmit(
                    item.copy(
                        status = CaptureStatus.QUEUED,
                        lastError = null,
                        updatedAtMs = now
                    )
                )
                scheduler.scheduleUpload(item.id, replaceExisting = true)
            }
        }
    }

    fun enqueueCapture(
        payload: ParsedSharePayload,
        note: String,
        sourceUrl: String,
        tags: String = "",
        nowMs: Long = System.currentTimeMillis()
    ): LocalCapture {
        val binding = auth.activeBinding()
        val capture = saveAndEmit(
            LocalCapture(
                id = payload.captureId,
                type = payload.type,
                localFilePath = payload.localFilePath,
                mimeType = payload.mimeType,
                sourceUrl = sourceUrl.trim(),
                rawText = payload.rawText,
                userNote = note.trim(),
                tags = tags.trim(),
                status = CaptureStatus.QUEUED,
                lastError = if (binding == null) "Saved locally (not paired yet)" else null,
                accountId = binding?.userId,
                accountEmail = binding?.userEmail,
                serverUrl = binding?.serverUrl,
                createdAtMs = nowMs,
                updatedAtMs = nowMs
            )
        )
        if (binding != null) {
            scheduler.scheduleUpload(capture.id, replaceExisting = true)
        }
        return capture
    }

    /**
     * Explicitly binds an unpaired or legacy capture to the currently active
     * account + backend and schedules upload with the exact same item ID.
     */
    fun assignCaptureToActiveAccount(captureId: String): LocalCapture? {
        val binding = auth.activeBinding() ?: return null
        val existing = dao.getById(captureId) ?: return null
        if (!isUnassignedOrLegacy(existing)) return null

        val assigned = saveAndEmit(
            existing.copy(
                accountId = binding.userId,
                accountEmail = binding.userEmail,
                serverUrl = binding.serverUrl,
                status = CaptureStatus.QUEUED,
                lastError = null,
                updatedAtMs = System.currentTimeMillis()
            )
        )
        scheduler.scheduleUpload(assigned.id, replaceExisting = true)
        return assigned
    }

    fun discardCapture(captureId: String) {
        val existing = dao.getById(captureId) ?: return
        existing.localFilePath?.let(deleteLocalFile)
        dao.deleteById(captureId)
        refreshCaptures()
    }

    fun retryCapture(captureId: String) {
        val active = auth.activeBinding() ?: return
        val existing = dao.getById(captureId) ?: return
        if (existing.status == CaptureStatus.SAVED) return
        if (!itemBelongsToBinding(existing, active)) return

        saveAndEmit(
            existing.copy(
                status = CaptureStatus.QUEUED,
                lastError = null,
                updatedAtMs = System.currentTimeMillis()
            )
        )
        scheduler.scheduleUpload(captureId, replaceExisting = true)
    }

    /**
     * Performs background upload for a queued capture. Enforces strict
     * account + backend URL binding so another account's or backend's captures
     * are never uploaded or mutated. Marks SAVED only after server confirmation.
     */
    @Synchronized
    fun performUpload(captureId: String): UploadOutcome {
        val current = dao.getById(captureId)
            ?: return UploadOutcome.Failed(
                LocalCapture(
                    id = captureId,
                    type = CaptureType.TEXT,
                    localFilePath = null,
                    mimeType = null,
                    sourceUrl = "",
                    rawText = "",
                    userNote = "",
                    status = CaptureStatus.FAILED,
                    lastError = "Capture not found",
                    createdAtMs = System.currentTimeMillis(),
                    updatedAtMs = System.currentTimeMillis()
                ),
                "Capture not found"
            )

        if (current.status == CaptureStatus.SAVED) {
            return UploadOutcome.Saved(current)
        }

        if (isUnassignedOrLegacy(current)) {
            return UploadOutcome.Unassigned(current)
        }

        val binding = auth.activeBinding()
        if (binding == null || !itemBelongsToBinding(current, binding)) {
            // Do not mutate or leak another account's/backend's capture
            return UploadOutcome.AccountMismatch(current)
        }

        if (!connectivity.isOnline()) {
            val queued = saveAndEmit(
                current.copy(
                    status = CaptureStatus.QUEUED,
                    lastError = "Offline — queued for upload when connectivity returns",
                    updatedAtMs = System.currentTimeMillis()
                )
            )
            scheduler.scheduleUpload(captureId, replaceExisting = false)
            return UploadOutcome.Queued(queued, queued.lastError!!)
        }

        val uploading = saveAndEmit(
            current.copy(
                status = CaptureStatus.UPLOADING,
                lastError = null,
                updatedAtMs = System.currentTimeMillis()
            )
        )

        val result = api.uploadCapture(binding.serverUrl, binding.deviceToken, uploading)
        return if (result.isSuccess) {
            uploading.localFilePath?.let(deleteLocalFile)
            val saved = saveAndEmit(
                uploading.copy(
                    status = CaptureStatus.SAVED,
                    lastError = null,
                    updatedAtMs = System.currentTimeMillis()
                )
            )
            UploadOutcome.Saved(saved)
        } else {
            val err = result.exceptionOrNull()
            val errMsg = err?.message ?: "Upload failed"
            val isAuth = err is ApiAuthException
            val failed = saveAndEmit(
                uploading.copy(
                    status = CaptureStatus.FAILED,
                    lastError = errMsg,
                    updatedAtMs = System.currentTimeMillis()
                )
            )
            UploadOutcome.Failed(failed, errMsg, isAuthError = isAuth)
        }
    }
}
