package com.savelater.android.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

private class InMemoryCaptureDao : CaptureDao {
    private val map = LinkedHashMap<String, LocalCapture>()

    override fun upsert(capture: LocalCapture) {
        map[capture.id] = capture
    }

    override fun getById(id: String): LocalCapture? = map[id]

    override fun listAll(): List<LocalCapture> =
        map.values.sortedByDescending { it.createdAtMs }

    override fun deleteById(id: String) {
        map.remove(id)
    }
}

private class FakeAuthSession(
    initialServerUrl: String = "http://localhost:3000"
) : AuthSessionProvider {
    override var serverUrl: String = initialServerUrl
    override var userId: String? = null
    override var userEmail: String? = null
    override var pairedServerUrl: String? = null
    var token: String? = null

    override val isSignedIn: Boolean
        get() = activeBinding() != null

    fun pairAs(uid: String, email: String, url: String, tok: String) {
        val norm = normalizeServerUrl(url)!!
        serverUrl = norm
        pairedServerUrl = norm
        userId = uid
        userEmail = email
        token = tok
    }

    fun disconnect() {
        userId = null
        userEmail = null
        pairedServerUrl = null
        token = null
    }

    override fun activeBinding(): AccountBinding? {
        val t = token ?: return null
        val u = userId ?: return null
        val e = userEmail ?: return null
        val p = normalizeServerUrl(pairedServerUrl) ?: return null
        val c = normalizeServerUrl(serverUrl) ?: return null
        if (p != c) return null
        return AccountBinding(u, e, p, t)
    }
}

private class FakeConnectivity(var online: Boolean) : ConnectivityChecker {
    override fun isOnline(): Boolean = online
}

private class RecordingScheduler : WorkScheduler {
    val scheduledIds = mutableListOf<String>()
    override fun scheduleUpload(captureId: String, replaceExisting: Boolean) {
        scheduledIds.add(captureId)
    }
}

private class RecordingUploader : CaptureUploader {
    data class UploadCall(val serverUrl: String, val token: String, val captureId: String)

    val calls = mutableListOf<UploadCall>()
    var nextResult: Result<Unit> = Result.success(Unit)

    override fun uploadCapture(
        serverUrl: String,
        deviceToken: String,
        capture: LocalCapture
    ): Result<Unit> {
        calls.add(UploadCall(serverUrl, deviceToken, capture.id))
        return nextResult
    }
}

class CaptureQueueBindingTest {

    @Test
    fun queueOffline_switchAccountAndBackend_reconnectUploadsOnlyOriginalAccountWithSameId() {
        val dao = InMemoryCaptureDao()
        val auth = FakeAuthSession()
        val connectivity = FakeConnectivity(online = false)
        val scheduler = RecordingScheduler()
        val uploader = RecordingUploader()

        val repo = CaptureRepository(
            auth = auth,
            dao = dao,
            api = uploader,
            connectivity = connectivity,
            scheduler = scheduler,
            deleteLocalFile = {}
        )

        // 1. Pair as Account A on localhost:3000 and queue a capture while offline
        auth.pairAs("demo-alex", "alex.demo@mindspace.local", "http://localhost:3000", "tok-alex")
        val payload = ParsedSharePayload(
            captureId = "cap-offline-1",
            type = CaptureType.IMAGE,
            localFilePath = "/tmp/fake.png",
            mimeType = "image/png",
            sourceUrl = "",
            rawText = "",
            suggestedNote = "Instagram screenshot"
        )
        val queued = repo.enqueueCapture(payload, "Kullu trip", "")
        assertEquals(CaptureStatus.QUEUED, queued.status)
        assertEquals("demo-alex", queued.accountId)
        assertEquals("http://localhost:3000", queued.serverUrl)
        assertEquals(listOf("cap-offline-1"), repo.captures.value.map { it.id })

        // Attempting upload while offline leaves it QUEUED
        val offlineOutcome = repo.performUpload("cap-offline-1")
        assertTrue(offlineOutcome is UploadOutcome.Queued)
        assertEquals(0, uploader.calls.size)

        // 2. Disconnect and re-pair as Account B on the same backend, then connectivity returns
        auth.disconnect()
        repo.refreshCaptures()
        assertTrue(repo.captures.value.isEmpty())

        auth.pairAs("demo-sam", "sam.demo@mindspace.local", "http://localhost:3000", "tok-sam")
        repo.refreshCaptures()
        connectivity.online = true
        repo.retryPendingOnConnectivityRestored()

        // Account B must NEVER see or upload Account A's queued capture
        assertTrue(repo.captures.value.isEmpty())
        val mismatchOutcome = repo.performUpload("cap-offline-1")
        assertTrue(mismatchOutcome is UploadOutcome.AccountMismatch)
        assertEquals(0, uploader.calls.size)
        assertEquals(CaptureStatus.QUEUED, dao.getById("cap-offline-1")?.status)

        // 3. Re-pair Account A, then change backend URL to a different host -> still blocked
        auth.pairAs("demo-alex", "alex.demo@mindspace.local", "http://localhost:3000", "tok-alex")
        auth.serverUrl = "http://192.168.1.99:3000"
        repo.refreshCaptures()
        assertTrue(repo.captures.value.isEmpty())
        assertTrue(repo.performUpload("cap-offline-1") is UploadOutcome.AccountMismatch)
        assertEquals(0, uploader.calls.size)

        // 4. Restore Account A's matching backend URL -> item reappears and uploads with same ID
        auth.serverUrl = "http://localhost:3000"
        repo.refreshCaptures()
        assertEquals(listOf("cap-offline-1"), repo.captures.value.map { it.id })

        scheduler.scheduledIds.clear()
        repo.retryPendingOnConnectivityRestored()
        assertTrue(scheduler.scheduledIds.contains("cap-offline-1"))

        val savedOutcome = repo.performUpload("cap-offline-1")
        assertTrue(savedOutcome is UploadOutcome.Saved)
        assertEquals(1, uploader.calls.size)
        assertEquals("cap-offline-1", uploader.calls[0].captureId)
        assertEquals("tok-alex", uploader.calls[0].token)
        assertEquals("http://localhost:3000", uploader.calls[0].serverUrl)
        assertEquals(CaptureStatus.SAVED, dao.getById("cap-offline-1")?.status)
    }

    @Test
    fun unpairedAndLegacyCaptures_stayLocalUntilExplicitlyAssigned_andKeepSameIdOnRetry() {
        val dao = InMemoryCaptureDao()
        val auth = FakeAuthSession()
        val connectivity = FakeConnectivity(online = true)
        val scheduler = RecordingScheduler()
        val uploader = RecordingUploader()

        // Seed a legacy pre-v2 capture with null accountId and null serverUrl
        dao.upsert(
            LocalCapture(
                id = "legacy-cap-1",
                type = CaptureType.TEXT,
                localFilePath = null,
                mimeType = null,
                sourceUrl = "",
                rawText = "Legacy note text",
                userNote = "",
                status = CaptureStatus.QUEUED,
                lastError = null,
                accountId = null,
                accountEmail = null,
                serverUrl = null,
                createdAtMs = 1000L,
                updatedAtMs = 1000L
            )
        )

        val repo = CaptureRepository(
            auth = auth,
            dao = dao,
            api = uploader,
            connectivity = connectivity,
            scheduler = scheduler,
            deleteLocalFile = {}
        )

        // Pair Account B while online; legacy capture must stay unassigned & NOT auto-upload
        auth.pairAs("demo-sam", "sam.demo@mindspace.local", "http://localhost:3000", "tok-sam")
        repo.recoverPendingOnStartup()
        repo.retryPendingOnConnectivityRestored()

        assertTrue(repo.captures.value.isEmpty())
        assertEquals(listOf("legacy-cap-1"), repo.unassignedCaptures.value.map { it.id })
        assertTrue(repo.performUpload("legacy-cap-1") is UploadOutcome.Unassigned)
        assertEquals(0, uploader.calls.size)

        // User explicitly assigns legacy capture to Account B, first upload fails, then retry succeeds with same ID
        uploader.nextResult = Result.failure(IllegalStateException("HTTP 502"))
        repo.assignCaptureToActiveAccount("legacy-cap-1")
        assertEquals(listOf("legacy-cap-1"), repo.captures.value.map { it.id })
        assertTrue(repo.unassignedCaptures.value.isEmpty())

        val failed = repo.performUpload("legacy-cap-1")
        assertTrue(failed is UploadOutcome.Failed)
        assertEquals(CaptureStatus.FAILED, dao.getById("legacy-cap-1")?.status)

        // App restarts -> recoverPendingOnStartup re-queues FAILED capture with same ID
        uploader.nextResult = Result.success(Unit)
        repo.recoverPendingOnStartup()
        val recovered = repo.performUpload("legacy-cap-1")
        assertTrue(recovered is UploadOutcome.Saved)
        assertEquals(listOf("legacy-cap-1", "legacy-cap-1"), uploader.calls.map { it.captureId })
    }
}
