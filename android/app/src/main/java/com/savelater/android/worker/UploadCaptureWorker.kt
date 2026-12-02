package com.savelater.android.worker

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import com.savelater.android.SaveLaterApp
import com.savelater.android.data.UploadOutcome
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class UploadCaptureWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val captureId = inputData.getString(KEY_CAPTURE_ID)
            ?: return@withContext Result.failure()

        val repo = (applicationContext as SaveLaterApp).repository
        when (val outcome = repo.performUpload(captureId)) {
            is UploadOutcome.Saved -> Result.success()
            is UploadOutcome.Queued -> Result.retry()
            is UploadOutcome.Unassigned,
            is UploadOutcome.AccountMismatch -> Result.failure()
            is UploadOutcome.Failed -> {
                if (!outcome.isAuthError && repo.auth.isSignedIn && runAttemptCount < 8) {
                    Result.retry()
                } else {
                    Result.failure()
                }
            }
        }
    }

    companion object {
        const val KEY_CAPTURE_ID = "capture_id"
    }
}
