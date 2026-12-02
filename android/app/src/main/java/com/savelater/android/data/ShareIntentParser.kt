package com.savelater.android.data

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.webkit.MimeTypeMap
import java.io.File
import java.util.UUID

data class ParsedSharePayload(
    val captureId: String,
    val type: CaptureType,
    val localFilePath: String?,
    val mimeType: String?,
    val sourceUrl: String,
    val rawText: String,
    val suggestedNote: String
)

object ShareIntentParser {
    private val URL_REGEX = Regex("""https?://[^\s<>"{}|\\^`\[\]]+""", RegexOption.IGNORE_CASE)

    fun extractFirstUrl(text: String?): String {
        if (text.isNullOrBlank()) return ""
        return URL_REGEX.find(text)?.value.orEmpty()
    }

    fun inferCaptureType(hasImage: Boolean, sourceUrl: String, rawText: String): CaptureType {
        if (hasImage) return CaptureType.IMAGE
        val trimmed = rawText.trim()
        if (sourceUrl.isNotBlank() && (trimmed.isEmpty() || trimmed == sourceUrl || trimmed.length <= 280)) {
            return CaptureType.LINK
        }
        return CaptureType.TEXT
    }

    fun parseAndStage(context: Context, intent: Intent?): ParsedSharePayload? {
        if (intent == null) return null
        val action = intent.action
        if (action != Intent.ACTION_SEND && action != Intent.ACTION_SEND_MULTIPLE) {
            return null
        }

        val captureId = UUID.randomUUID().toString()
        val rawExtraText = intent.getStringExtra(Intent.EXTRA_TEXT)
            ?: extractClipText(context, intent)
            ?: ""
        val extraText = rawExtraText.trim()
        val extraSubject = intent.getStringExtra(Intent.EXTRA_SUBJECT).orEmpty().trim()

        val imageUri: Uri? = extractStreamUri(intent)
        var localFilePath: String? = null
        var resolvedMime: String? = null

        if (imageUri != null) {
            val mime = context.contentResolver.getType(imageUri)
                ?: intent.type?.takeIf { it.startsWith("image/") }
                ?: "image/png"
            val ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(mime) ?: "png"
            val dir = File(context.filesDir, "pending_captures").apply { mkdirs() }
            val dest = File(dir, "$captureId.$ext")

            context.contentResolver.openInputStream(imageUri)?.use { input ->
                dest.outputStream().use { output ->
                    input.copyTo(output)
                }
            }

            if (dest.exists() && dest.length() > 0L) {
                localFilePath = dest.absolutePath
                resolvedMime = mime
            }
        }

        val extractedUrl = extractFirstUrl(extraText)
        val hasImage = localFilePath != null
        val type = inferCaptureType(hasImage, extractedUrl, extraText)

        if (!hasImage && extraText.isBlank() && extraSubject.isBlank()) {
            return null
        }

        val suggestedNote = if (extraSubject.isNotBlank() && extraSubject != extraText) {
            extraSubject
        } else {
            ""
        }

        return ParsedSharePayload(
            captureId = captureId,
            type = type,
            localFilePath = localFilePath,
            mimeType = resolvedMime,
            sourceUrl = extractedUrl,
            rawText = extraText,
            suggestedNote = suggestedNote
        )
    }

    @Suppress("DEPRECATION")
    private fun extractStreamUri(intent: Intent): Uri? {
        if (intent.action == Intent.ACTION_SEND_MULTIPLE) {
            val list: ArrayList<Uri>? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java)
            } else {
                intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM)
            }
            if (!list.isNullOrEmpty()) return list.first()
        } else {
            val single: Uri? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
            } else {
                intent.getParcelableExtra(Intent.EXTRA_STREAM)
            }
            if (single != null) return single
        }

        // Samsung / Android Sharesheet sometimes attaches stream via ClipData
        val clip = intent.clipData
        if (clip != null && clip.itemCount > 0) {
            for (i in 0 until clip.itemCount) {
                val uri = clip.getItemAt(i).uri
                if (uri != null) return uri
            }
        }
        return null
    }

    private fun extractClipText(context: Context, intent: Intent): String? {
        val clip = intent.clipData ?: return null
        for (i in 0 until clip.itemCount) {
            val item = clip.getItemAt(i)
            val txt = item.text?.toString() ?: item.coerceToText(context)?.toString()
            if (!txt.isNullOrBlank()) return txt
        }
        return null
    }
}
