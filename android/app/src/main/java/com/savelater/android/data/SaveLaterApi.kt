package com.savelater.android.data

import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.asRequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.File
import java.time.Instant
import java.util.concurrent.TimeUnit

data class PairingResult(
    val token: String,
    val serverUrl: String,
    val userId: String,
    val email: String,
    val name: String
)

class ApiAuthException(message: String) : IllegalStateException(message)

interface CaptureUploader {
    fun uploadCapture(
        serverUrl: String,
        deviceToken: String,
        capture: LocalCapture
    ): Result<Unit>
}

class SaveLaterApi : CaptureUploader {
    private val client = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .writeTimeout(45, TimeUnit.SECONDS)
        .build()

    fun exchangePairingCode(
        serverUrl: String,
        code: String,
        codeVerifier: String?,
        deviceName: String
    ): Result<PairingResult> {
        return try {
            val payload = JSONObject().apply {
                put("code", code.trim())
                put("deviceName", deviceName)
                if (!codeVerifier.isNullOrBlank()) {
                    put("codeVerifier", codeVerifier)
                }
            }
            val body = payload.toString().toRequestBody("application/json".toMediaType())
            val req = Request.Builder()
                .url("${serverUrl.trimEnd('/')}/api/mobile/exchange")
                .post(body)
                .build()

            client.newCall(req).execute().use { res ->
                val raw = res.body?.string().orEmpty()
                if (!res.isSuccessful) {
                    val msg = runCatching { JSONObject(raw).optString("error") }
                        .getOrNull()
                        .orEmpty()
                        .ifBlank { "Pairing failed (HTTP ${res.code})" }
                    return Result.failure(IllegalStateException(msg))
                }
                val json = JSONObject(raw)
                val user = json.getJSONObject("user")
                Result.success(
                    PairingResult(
                        token = json.getString("token"),
                        serverUrl = json.optString("serverUrl", serverUrl),
                        userId = user.getString("id"),
                        email = user.getString("email"),
                        name = user.optString("name", user.getString("email"))
                    )
                )
            }
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    /**
     * Uploads a capture using capture.id as the stable idempotency key so
     * retries never produce duplicate items on the server or in Google Drive.
     */
    override fun uploadCapture(
        serverUrl: String,
        deviceToken: String,
        capture: LocalCapture
    ): Result<Unit> {
        return try {
            val base = serverUrl.trimEnd('/')
            val request: Request = if (capture.localFilePath != null) {
                val file = File(capture.localFilePath)
                if (!file.exists()) {
                    return Result.failure(IllegalStateException("Local capture image file missing"))
                }
                val mediaType = (capture.mimeType ?: "image/png").toMediaType()
                val multipart = MultipartBody.Builder()
                    .setType(MultipartBody.FORM)
                    .addFormDataPart("id", capture.id)
                    .addFormDataPart("type", capture.type.name.lowercase())
                    .addFormDataPart("sourceUrl", capture.sourceUrl)
                    .addFormDataPart("rawText", capture.rawText)
                    .addFormDataPart("userNote", capture.userNote)
                    .addFormDataPart("tags", capture.tags)
                    .addFormDataPart("sourceApp", "android-share")
                    .addFormDataPart(
                        "captureTime",
                        Instant.ofEpochMilli(capture.createdAtMs).toString()
                    )
                    .addFormDataPart("file", file.name, file.asRequestBody(mediaType))
                    .build()

                Request.Builder()
                    .url("$base/api/items")
                    .header("Authorization", "Bearer $deviceToken")
                    .post(multipart)
                    .build()
            } else {
                val json = JSONObject().apply {
                    put("id", capture.id)
                    put("type", capture.type.name.lowercase())
                    put("sourceUrl", capture.sourceUrl)
                    put("rawText", capture.rawText)
                    put("userNote", capture.userNote)
                    put("tags", capture.tags)
                    put("sourceApp", "android-share")
                    put("captureTime", Instant.ofEpochMilli(capture.createdAtMs).toString())
                }
                Request.Builder()
                    .url("$base/api/items")
                    .header("Authorization", "Bearer $deviceToken")
                    .post(json.toString().toRequestBody("application/json".toMediaType()))
                    .build()
            }

            client.newCall(request).execute().use { res ->
                if (res.isSuccessful) {
                    Result.success(Unit)
                } else {
                    val raw = res.body?.string().orEmpty()
                    val msg = runCatching { JSONObject(raw).optString("error") }
                        .getOrNull()
                        .orEmpty()
                        .ifBlank { "Upload failed (HTTP ${res.code})" }
                    if (res.code == 401 || res.code == 403) {
                        Result.failure(ApiAuthException(msg))
                    } else {
                        Result.failure(IllegalStateException(msg))
                    }
                }
            }
        } catch (e: Exception) {
            Result.failure(e)
        }
    }
}
