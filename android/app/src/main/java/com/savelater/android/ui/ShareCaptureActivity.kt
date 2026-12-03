package com.savelater.android.ui

import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Link
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.savelater.android.SaveLaterApp
import com.savelater.android.data.CaptureType
import com.savelater.android.data.LocalCapture
import com.savelater.android.data.ParsedSharePayload
import com.savelater.android.data.ShareIntentParser
import com.savelater.android.ui.theme.AmberSurface
import com.savelater.android.ui.theme.AmberWarn
import com.savelater.android.ui.theme.CanvasBg
import com.savelater.android.ui.theme.HairlineBorder
import com.savelater.android.ui.theme.InkPrimary
import com.savelater.android.ui.theme.InkSecondary
import com.savelater.android.ui.theme.MindSpaceDotMark
import com.savelater.android.ui.theme.SaveLaterTheme
import com.savelater.android.ui.theme.SignalOrange
import com.savelater.android.ui.theme.SubtleSurface
import com.savelater.android.ui.theme.SurfaceWhite
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

class ShareCaptureActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        val app = application as SaveLaterApp
        val payload = ShareIntentParser.parseAndStage(this, intent)
        val activeBinding = app.repository.auth.activeBinding()

        setContent {
            SaveLaterTheme {
                ShareCaptureSheet(
                    payload = payload,
                    accountEmail = activeBinding?.userEmail,
                    isPaired = activeBinding != null,
                    onOpenPairing = {
                        startActivity(Intent(this, MainActivity::class.java))
                    },
                    onSave = { note, url, tags ->
                        if (payload == null) return@ShareCaptureSheet null
                        app.repository.enqueueCapture(payload, note, url, tags)
                    },
                    onShowToast = { msg ->
                        Toast.makeText(applicationContext, msg, Toast.LENGTH_SHORT).show()
                    },
                    onDismiss = { finish() }
                )
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ShareCaptureSheet(
    payload: ParsedSharePayload?,
    accountEmail: String?,
    isPaired: Boolean,
    onOpenPairing: () -> Unit,
    onSave: (note: String, url: String, tags: String) -> LocalCapture?,
    onShowToast: (String) -> Unit,
    onDismiss: () -> Unit
) {
    val scope = rememberCoroutineScope()
    val haptic = LocalHapticFeedback.current
    var note by remember { mutableStateOf(payload?.suggestedNote.orEmpty()) }
    var sourceUrl by remember { mutableStateOf(payload?.sourceUrl.orEmpty()) }
    var selectedTags by remember { mutableStateOf(setOf<String>()) }
    var showUrlField by remember { mutableStateOf(payload?.sourceUrl?.isNotBlank() == true) }
    var queued by remember { mutableStateOf(false) }

    val quickTags = remember { listOf("travel", "work", "read", "inspiration", "recipe") }

    val previewBitmap = remember(payload?.localFilePath) {
        payload?.localFilePath?.let { decodeSampledBitmap(it, 720, 480) }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .clickable(onClick = onDismiss)
            .windowInsetsPadding(
                WindowInsets.navigationBars.union(WindowInsets.ime).only(WindowInsetsSides.Bottom)
            ),
        contentAlignment = Alignment.BottomCenter
    ) {
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .clickable(enabled = false, onClick = {}),
            shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp),
            color = CanvasBg,
            border = BorderStroke(1.dp, HairlineBorder),
            shadowElevation = 12.dp
        ) {
            Column(modifier = Modifier.fillMaxWidth()) {
                // Sheet handle + compact header
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 20.dp, vertical = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Box(
                        modifier = Modifier
                            .align(Alignment.CenterHorizontally)
                            .width(36.dp)
                            .height(4.dp)
                            .clip(RoundedCornerShape(2.dp))
                            .background(HairlineBorder)
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            modifier = Modifier.weight(1f)
                        ) {
                            MindSpaceDotMark(size = 26.dp)
                            Column {
                                Text(
                                    text = "MindSpace",
                                    fontSize = 16.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = InkPrimary
                                )
                                Text(
                                    text = accountEmail ?: "Unpaired · Stays on phone",
                                    fontSize = 12.sp,
                                    color = if (isPaired) InkSecondary else AmberWarn,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }
                        IconButton(
                            onClick = onDismiss,
                            modifier = Modifier.size(48.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Default.Close,
                                contentDescription = "Close",
                                tint = InkSecondary
                            )
                        }
                    }
                }

                HorizontalDivider(color = HairlineBorder)

                if (payload == null) {
                    Column(
                        modifier = Modifier.padding(20.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Text(
                            text = "Nothing shareable was provided by the source app.",
                            fontSize = 14.sp,
                            color = InkSecondary
                        )
                        Button(
                            onClick = onDismiss,
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(48.dp),
                            shape = RoundedCornerShape(14.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = InkPrimary)
                        ) {
                            Text("Close")
                        }
                    }
                    return@Column
                }

                // Scrollable middle: leads with preview, keeps optional inputs secondary
                Column(
                    modifier = Modifier
                        .weight(1f, fill = false)
                        .verticalScroll(rememberScrollState())
                        .padding(horizontal = 20.dp, vertical = 14.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    // 1. Primary preview first
                    if (payload.type == CaptureType.IMAGE && previewBitmap != null) {
                        Surface(
                            shape = RoundedCornerShape(16.dp),
                            color = SurfaceWhite,
                            border = BorderStroke(1.dp, HairlineBorder),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Image(
                                bitmap = previewBitmap.asImageBitmap(),
                                contentDescription = "Shared screenshot",
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(max = 180.dp)
                                    .clip(RoundedCornerShape(16.dp))
                                    .background(SubtleSurface),
                                contentScale = ContentScale.Fit
                            )
                        }
                    } else if (payload.rawText.isNotBlank()) {
                        Surface(
                            shape = RoundedCornerShape(16.dp),
                            color = SurfaceWhite,
                            border = BorderStroke(1.dp, HairlineBorder),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(
                                modifier = Modifier.padding(14.dp),
                                verticalArrangement = Arrangement.spacedBy(4.dp)
                            ) {
                                Text(
                                    text = if (payload.type == CaptureType.LINK) "SHARED LINK" else "SHARED TEXT",
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = InkSecondary
                                )
                                Text(
                                    text = payload.rawText,
                                    fontSize = 14.sp,
                                    color = InkPrimary,
                                    maxLines = 4,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }
                    }

                    if (!isPaired) {
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = AmberSurface,
                            border = BorderStroke(1.dp, Color(0xFFEAD7A4))
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 12.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(
                                    text = "Not paired. Saves locally until assigned.",
                                    fontSize = 12.sp,
                                    color = AmberWarn,
                                    modifier = Modifier.weight(1f)
                                )
                                Spacer(modifier = Modifier.width(8.dp))
                                TextButton(onClick = onOpenPairing) {
                                    Text("Connect", fontSize = 12.sp, color = SignalOrange)
                                }
                            }
                        }
                    }

                    // 2. Secondary optional note
                    OutlinedTextField(
                        value = note,
                        onValueChange = { note = it },
                        enabled = !queued,
                        maxLines = 2,
                        label = { Text("Add a note (optional)") },
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(12.dp)
                    )

                    // 1-tap quick tag chips
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        quickTags.forEach { tag ->
                            val isSelected = selectedTags.contains(tag)
                            FilterChip(
                                selected = isSelected,
                                enabled = !queued,
                                onClick = {
                                    selectedTags = if (isSelected) {
                                        selectedTags - tag
                                    } else {
                                        selectedTags + tag
                                    }
                                },
                                label = { Text("#$tag", fontSize = 12.sp) },
                                modifier = Modifier.heightIn(min = 48.dp),
                                colors = FilterChipDefaults.filterChipColors(
                                    selectedContainerColor = Color(0xFFFAF0ED),
                                    selectedLabelColor = SignalOrange,
                                    containerColor = SurfaceWhite,
                                    labelColor = InkSecondary
                                ),
                                border = FilterChipDefaults.filterChipBorder(
                                    enabled = !queued,
                                    selected = isSelected,
                                    borderColor = HairlineBorder,
                                    selectedBorderColor = SignalOrange
                                )
                            )
                        }
                    }

                    // 3. Secondary optional source link (auto-shown if URL detected, else 1-tap toggle)
                    if (showUrlField) {
                        OutlinedTextField(
                            value = sourceUrl,
                            onValueChange = { sourceUrl = it },
                            enabled = !queued,
                            singleLine = true,
                            leadingIcon = {
                                Icon(
                                    imageVector = Icons.Default.Link,
                                    contentDescription = null,
                                    tint = SignalOrange
                                )
                            },
                            label = { Text("Source URL (optional)") },
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(12.dp)
                        )
                    } else if (payload.type == CaptureType.IMAGE && !queued) {
                        TextButton(
                            onClick = { showUrlField = true },
                            modifier = Modifier
                                .align(Alignment.Start)
                                .heightIn(min = 48.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Default.Link,
                                contentDescription = null,
                                modifier = Modifier.size(16.dp),
                                tint = InkSecondary
                            )
                            Spacer(modifier = Modifier.width(6.dp))
                            Text(
                                text = "Add source link (optional)",
                                fontSize = 12.sp,
                                color = InkSecondary
                            )
                        }
                    }
                }

                // Pinned bottom thumb-reachable action bar
                HorizontalDivider(color = HairlineBorder)
                Surface(color = SurfaceWhite, modifier = Modifier.fillMaxWidth()) {
                    if (!queued) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 20.dp, vertical = 12.dp),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            OutlinedButton(
                                onClick = onDismiss,
                                modifier = Modifier
                                    .weight(1f)
                                    .height(48.dp),
                                shape = RoundedCornerShape(14.dp),
                                border = BorderStroke(1.dp, HairlineBorder)
                            ) {
                                Text("Cancel", color = InkPrimary, fontWeight = FontWeight.Medium)
                            }
                            Button(
                                onClick = {
                                    val savedLocal = onSave(
                                        note,
                                        sourceUrl,
                                        selectedTags.joinToString(",")
                                    ) ?: return@Button
                                    haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                    queued = true
                                    val feedback = if (savedLocal.accountId != null) {
                                        "Queued in MindSpace"
                                    } else {
                                        "Stored locally on phone"
                                    }
                                    onShowToast(feedback)
                                    scope.launch {
                                        delay(300)
                                        onDismiss()
                                    }
                                },
                                modifier = Modifier
                                    .weight(2f)
                                    .height(48.dp),
                                shape = RoundedCornerShape(14.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = SignalOrange)
                            ) {
                                Text(
                                    text = "Save to MindSpace",
                                    fontWeight = FontWeight.SemiBold,
                                    fontSize = 14.sp
                                )
                            }
                        }
                    } else {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 20.dp, vertical = 14.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.weight(1f)
                            ) {
                                Icon(
                                    imageVector = Icons.Default.Schedule,
                                    contentDescription = null,
                                    tint = SignalOrange
                                )
                                Spacer(modifier = Modifier.width(10.dp))
                                Text(
                                    text = if (isPaired) {
                                        "Queued — uploading in background"
                                    } else {
                                        "Stored locally on device"
                                    },
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = InkPrimary
                                )
                            }
                            OutlinedButton(
                                onClick = onDismiss,
                                modifier = Modifier.height(48.dp),
                                shape = RoundedCornerShape(12.dp)
                            ) {
                                Text("Done", fontSize = 12.sp)
                            }
                        }
                    }
                }
            }
        }
    }
}

private fun decodeSampledBitmap(path: String, reqWidth: Int, reqHeight: Int): Bitmap? {
    val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(path, opts)
    var inSampleSize = 1
    if (opts.outHeight > reqHeight || opts.outWidth > reqWidth) {
        val halfH = opts.outHeight / 2
        val halfW = opts.outWidth / 2
        while (halfH / inSampleSize >= reqHeight && halfW / inSampleSize >= reqWidth) {
            inSampleSize *= 2
        }
    }
    return BitmapFactory.decodeFile(
        path,
        BitmapFactory.Options().apply { this.inSampleSize = inSampleSize }
    )
}
