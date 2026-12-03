package com.savelater.android.ui

import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.Base64
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.DeleteOutline
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.ExpandLess
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.Link
import androidx.compose.material.icons.filled.OpenInBrowser
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.collectAsState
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
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.savelater.android.SaveLaterApp
import com.savelater.android.data.AuthPreferences
import com.savelater.android.data.CaptureStatus
import com.savelater.android.data.CaptureType
import com.savelater.android.data.LocalCapture
import com.savelater.android.data.normalizeServerUrl
import com.savelater.android.ui.theme.AmberSurface
import com.savelater.android.ui.theme.AmberWarn
import com.savelater.android.ui.theme.CanvasBg
import com.savelater.android.ui.theme.EmeraldOk
import com.savelater.android.ui.theme.EmeraldSurface
import com.savelater.android.ui.theme.HairlineBorder
import com.savelater.android.ui.theme.InkPrimary
import com.savelater.android.ui.theme.InkSecondary
import com.savelater.android.ui.theme.MindSpaceDotMark
import com.savelater.android.ui.theme.SaveLaterTheme
import com.savelater.android.ui.theme.SignalOrange
import com.savelater.android.ui.theme.SubtleSurface
import com.savelater.android.ui.theme.SurfaceWhite
import com.savelater.android.ui.theme.VermilionSurface
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.security.MessageDigest
import java.security.SecureRandom
import java.text.DateFormat
import java.util.Date

class MainActivity : ComponentActivity() {
    private var deepLinkStatus by mutableStateOf<String?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        handleDeepLink(intent)
        renderUi()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleDeepLink(intent)
    }

    private fun handleDeepLink(intent: Intent?) {
        val data = intent?.data ?: return
        val isSupportedScheme = data.scheme == "mindspace" || data.scheme == "savelater"
        if (!isSupportedScheme || data.host != "pair") return
        val code = data.getQueryParameter("code") ?: return
        val server = data.getQueryParameter("server")
        val app = application as SaveLaterApp
        val authPrefs = app.repository.auth as AuthPreferences
        val targetServer = server ?: authPrefs.serverUrl
        val verifier = authPrefs.pendingPkceVerifier

        Thread {
            val res = SaveLaterApiHelper.exchange(
                serverUrl = targetServer,
                code = code,
                codeVerifier = verifier,
                deviceName = "${Build.MANUFACTURER} ${Build.MODEL}".trim()
            )
            runOnUiThread {
                if (res.isSuccess) {
                    val paired = res.getOrThrow()
                    authPrefs.savePairedAccount(
                        serverUrl = paired.serverUrl,
                        token = paired.token,
                        userId = paired.userId,
                        email = paired.email,
                        name = paired.name
                    )
                    deepLinkStatus = "Connected to ${paired.email}"
                    app.repository.refreshCaptures()
                    app.repository.retryPendingOnConnectivityRestored()
                    renderUi()
                } else {
                    deepLinkStatus =
                        "Pairing failed: ${res.exceptionOrNull()?.message ?: "unknown error"}"
                }
            }
        }.start()
    }

    @OptIn(ExperimentalMaterial3Api::class)
    private fun renderUi() {
        val app = application as SaveLaterApp
        val repo = app.repository
        val authPrefs = repo.auth as AuthPreferences

        setContent {
            SaveLaterTheme {
                val scope = rememberCoroutineScope()
                val captures by repo.captures.collectAsState()
                val unassignedCaptures by repo.unassignedCaptures.collectAsState()

                DisposableEffect(this@MainActivity) {
                    val observer = LifecycleEventObserver { _, event ->
                        if (event == Lifecycle.Event.ON_RESUME) {
                            repo.refreshCaptures()
                        }
                    }
                    this@MainActivity.lifecycle.addObserver(observer)
                    onDispose { this@MainActivity.lifecycle.removeObserver(observer) }
                }

                var serverUrl by remember { mutableStateOf(authPrefs.serverUrl) }
                var manualCode by remember { mutableStateOf("") }
                var activeBinding by remember { mutableStateOf(authPrefs.activeBinding()) }
                var statusBanner by remember { mutableStateOf(deepLinkStatus) }
                var showConnectionSettings by remember { mutableStateOf(activeBinding == null) }

                val pairedServer = authPrefs.pairedServerUrl
                val urlChangedFromPaired =
                    !authPrefs.deviceToken.isNullOrBlank() &&
                        pairedServer != null &&
                        normalizeServerUrl(serverUrl) != pairedServer

                Scaffold(
                    containerColor = CanvasBg,
                    topBar = {
                        TopAppBar(
                            colors = TopAppBarDefaults.topAppBarColors(containerColor = CanvasBg),
                            title = {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                                ) {
                                    MindSpaceDotMark(size = 28.dp)
                                    Column {
                                        Text(
                                            "MindSpace",
                                            fontWeight = FontWeight.Bold,
                                            fontSize = 17.sp,
                                            color = InkPrimary
                                        )
                                        Text(
                                            activeBinding?.userEmail ?: "Phone capture companion",
                                            fontSize = 11.sp,
                                            color = InkSecondary,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                }
                            },
                            actions = {
                                IconButton(
                                    onClick = { repo.refreshCaptures() },
                                    modifier = Modifier.size(48.dp)
                                ) {
                                    Icon(
                                        imageVector = Icons.Default.Refresh,
                                        contentDescription = "Refresh queue",
                                        tint = InkPrimary
                                    )
                                }
                            }
                        )
                    }
                ) { padding ->
                    LazyColumn(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(padding)
                            .padding(horizontal = 16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        // 1. Lead with Pairing Status
                        item {
                            Surface(
                                shape = RoundedCornerShape(18.dp),
                                color = SurfaceWhite,
                                border = BorderStroke(1.dp, HairlineBorder),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Column(
                                    modifier = Modifier.padding(16.dp),
                                    verticalArrangement = Arrangement.spacedBy(10.dp)
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween
                                    ) {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                                            modifier = Modifier.weight(1f)
                                        ) {
                                            Surface(
                                                shape = RoundedCornerShape(8.dp),
                                                color = if (activeBinding != null) EmeraldSurface else AmberSurface,
                                                border = BorderStroke(
                                                    1.dp,
                                                    if (activeBinding != null) Color(0xFFD1E7D8) else Color(0xFFEAD7A4)
                                                )
                                            ) {
                                                Text(
                                                    text = if (activeBinding != null) "Paired" else "Not paired",
                                                    fontSize = 11.sp,
                                                    fontWeight = FontWeight.SemiBold,
                                                    color = if (activeBinding != null) EmeraldOk else AmberWarn,
                                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                                                )
                                            }
                                            Text(
                                                text = activeBinding?.serverUrl ?: serverUrl,
                                                fontSize = 12.sp,
                                                color = InkSecondary,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                        }

                                        if (activeBinding != null) {
                                            TextButton(
                                                onClick = { showConnectionSettings = !showConnectionSettings },
                                                modifier = Modifier.heightIn(min = 48.dp)
                                            ) {
                                                Text(
                                                    text = if (showConnectionSettings) "Hide" else "Settings",
                                                    fontSize = 12.sp,
                                                    color = InkPrimary
                                                )
                                                Icon(
                                                    imageVector = if (showConnectionSettings) {
                                                        Icons.Default.ExpandLess
                                                    } else {
                                                        Icons.Default.ExpandMore
                                                    },
                                                    contentDescription = null,
                                                    tint = InkSecondary,
                                                    modifier = Modifier.size(16.dp)
                                                )
                                            }
                                        }
                                    }

                                    if (!statusBanner.isNullOrBlank()) {
                                        Text(
                                            text = statusBanner!!,
                                            fontSize = 12.sp,
                                            color = SignalOrange,
                                            fontWeight = FontWeight.Medium
                                        )
                                    }

                                    if (urlChangedFromPaired) {
                                        Surface(
                                            shape = RoundedCornerShape(10.dp),
                                            color = AmberSurface,
                                            border = BorderStroke(1.dp, Color(0xFFEAD7A4))
                                        ) {
                                            Text(
                                                text = "Backend URL changed from paired server ($pairedServer). Captures from that server are hidden and paused until you restore it or pair here.",
                                                fontSize = 12.sp,
                                                color = AmberWarn,
                                                modifier = Modifier.padding(10.dp)
                                            )
                                        }
                                    }

                                    if (activeBinding != null && !showConnectionSettings) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                                        ) {
                                            OutlinedButton(
                                                onClick = {
                                                    startActivity(
                                                        Intent(Intent.ACTION_VIEW, Uri.parse(serverUrl))
                                                    )
                                                },
                                                modifier = Modifier
                                                    .weight(1f)
                                                    .heightIn(min = 48.dp),
                                                shape = RoundedCornerShape(12.dp),
                                                border = BorderStroke(1.dp, HairlineBorder)
                                            ) {
                                                Text("Open Web Inbox", fontSize = 12.sp, color = InkPrimary)
                                            }
                                        }
                                    }

                                    if (showConnectionSettings || activeBinding == null) {
                                        OutlinedTextField(
                                            value = serverUrl,
                                            onValueChange = {
                                                serverUrl = it
                                                authPrefs.serverUrl = it
                                                activeBinding = authPrefs.activeBinding()
                                                repo.refreshCaptures()
                                            },
                                            singleLine = true,
                                            label = { Text("Backend URL (http://localhost:3000 with adb reverse)") },
                                            modifier = Modifier.fillMaxWidth(),
                                            shape = RoundedCornerShape(12.dp)
                                        )

                                        if (activeBinding != null) {
                                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                                OutlinedButton(
                                                    onClick = {
                                                        authPrefs.signOut()
                                                        activeBinding = null
                                                        showConnectionSettings = true
                                                        repo.refreshCaptures()
                                                        statusBanner = "Disconnected this phone."
                                                    },
                                                    modifier = Modifier.heightIn(min = 48.dp),
                                                    shape = RoundedCornerShape(12.dp),
                                                    border = BorderStroke(1.dp, HairlineBorder)
                                                ) {
                                                    Text("Disconnect", color = InkPrimary, fontSize = 12.sp)
                                                }
                                                OutlinedButton(
                                                    onClick = {
                                                        startActivity(
                                                            Intent(Intent.ACTION_VIEW, Uri.parse(serverUrl))
                                                        )
                                                    },
                                                    modifier = Modifier.heightIn(min = 48.dp),
                                                    shape = RoundedCornerShape(12.dp),
                                                    border = BorderStroke(1.dp, HairlineBorder)
                                                ) {
                                                    Text("Open Web Inbox", color = InkPrimary, fontSize = 12.sp)
                                                }
                                            }
                                        } else {
                                            Button(
                                                onClick = {
                                                    val verifier = generatePkceVerifier()
                                                    val challenge = sha256Base64Url(verifier)
                                                    authPrefs.serverUrl = serverUrl
                                                    authPrefs.pendingPkceVerifier = verifier
                                                    val deviceName = "${Build.MANUFACTURER} ${Build.MODEL}".trim()
                                                    val pairUrl = Uri.parse(serverUrl.trimEnd('/'))
                                                        .buildUpon()
                                                        .path("/pair")
                                                        .appendQueryParameter("redirect", "mindspace://pair")
                                                        .appendQueryParameter("challenge", challenge)
                                                        .appendQueryParameter("device", deviceName)
                                                        .build()
                                                    CustomTabsIntent.Builder().build()
                                                        .launchUrl(this@MainActivity, pairUrl)
                                                },
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .height(48.dp),
                                                shape = RoundedCornerShape(12.dp),
                                                colors = ButtonDefaults.buttonColors(containerColor = SignalOrange)
                                            ) {
                                                Icon(
                                                    imageVector = Icons.Default.OpenInBrowser,
                                                    contentDescription = null,
                                                    modifier = Modifier.size(18.dp)
                                                )
                                                Spacer(modifier = Modifier.width(8.dp))
                                                Text("Sign in via Browser (PKCE)", fontWeight = FontWeight.SemiBold)
                                            }

                                            Text(
                                                text = "Or enter a pairing code from MindSpace Web → Connect Android:",
                                                fontSize = 12.sp,
                                                color = InkSecondary
                                            )

                                            Row(
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                                            ) {
                                                OutlinedTextField(
                                                    value = manualCode,
                                                    onValueChange = { manualCode = it.uppercase() },
                                                    singleLine = true,
                                                    label = { Text("Code (e.g. ABCD-EFGH)") },
                                                    modifier = Modifier.weight(1f),
                                                    shape = RoundedCornerShape(12.dp)
                                                )
                                                Button(
                                                    onClick = {
                                                        val code = manualCode.trim()
                                                        if (code.isBlank()) return@Button
                                                        authPrefs.serverUrl = serverUrl
                                                        scope.launch {
                                                            val res = withContext(Dispatchers.IO) {
                                                                SaveLaterApiHelper.exchange(
                                                                    serverUrl = serverUrl,
                                                                    code = code,
                                                                    codeVerifier = null,
                                                                    deviceName = "${Build.MANUFACTURER} ${Build.MODEL}".trim()
                                                                )
                                                            }
                                                            if (res.isSuccess) {
                                                                val paired = res.getOrThrow()
                                                                authPrefs.savePairedAccount(
                                                                    paired.serverUrl,
                                                                    paired.token,
                                                                    paired.userId,
                                                                    paired.email,
                                                                    paired.name
                                                                )
                                                                activeBinding = authPrefs.activeBinding()
                                                                showConnectionSettings = false
                                                                manualCode = ""
                                                                statusBanner = "Paired to ${paired.email}"
                                                                repo.refreshCaptures()
                                                                repo.retryPendingOnConnectivityRestored()
                                                            } else {
                                                                statusBanner =
                                                                    res.exceptionOrNull()?.message
                                                                        ?: "Code exchange failed"
                                                            }
                                                        }
                                                    },
                                                    modifier = Modifier.height(48.dp),
                                                    shape = RoundedCornerShape(12.dp),
                                                    colors = ButtonDefaults.buttonColors(containerColor = InkPrimary)
                                                ) {
                                                    Text("Pair")
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        // 2. Active Account Queue
                        if (activeBinding != null) {
                            item {
                                val pendingCount = captures.count {
                                    it.status == CaptureStatus.FAILED || it.status == CaptureStatus.QUEUED
                                }
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    Column {
                                        Text(
                                            text = "Captures (${captures.size})",
                                            fontWeight = FontWeight.Bold,
                                            fontSize = 15.sp,
                                            color = InkPrimary
                                        )
                                        if (pendingCount > 0) {
                                            Text(
                                                text = "$pendingCount pending upload",
                                                fontSize = 12.sp,
                                                color = SignalOrange
                                            )
                                        }
                                    }
                                    val retryable = captures.filter {
                                        it.status == CaptureStatus.FAILED || it.status == CaptureStatus.QUEUED
                                    }
                                    if (retryable.isNotEmpty()) {
                                        OutlinedButton(
                                            onClick = {
                                                scope.launch {
                                                    retryable.forEach { cap ->
                                                        repo.retryCapture(cap.id)
                                                        withContext(Dispatchers.IO) {
                                                            repo.performUpload(cap.id)
                                                        }
                                                    }
                                                }
                                            },
                                            modifier = Modifier.heightIn(min = 48.dp),
                                            shape = RoundedCornerShape(12.dp),
                                            border = BorderStroke(1.dp, HairlineBorder)
                                        ) {
                                            Text("Sync pending ($pendingCount)", fontSize = 12.sp, color = InkPrimary)
                                        }
                                    }
                                }
                            }

                            if (captures.isEmpty()) {
                                item {
                                    Surface(
                                        shape = RoundedCornerShape(16.dp),
                                        color = SurfaceWhite,
                                        border = BorderStroke(1.dp, HairlineBorder),
                                        modifier = Modifier.fillMaxWidth()
                                    ) {
                                        Text(
                                            text = "Take a screenshot or tap Share in Instagram/Chrome and choose MindSpace. Items queue here until saved to your inbox.",
                                            fontSize = 13.sp,
                                            color = InkSecondary,
                                            modifier = Modifier.padding(16.dp)
                                        )
                                    }
                                }
                            } else {
                                items(captures, key = { it.id }) { item ->
                                    CaptureQueueRow(
                                        item = item,
                                        onRetry = {
                                            scope.launch {
                                                repo.retryCapture(item.id)
                                                withContext(Dispatchers.IO) {
                                                    repo.performUpload(item.id)
                                                }
                                            }
                                        }
                                    )
                                }
                            }
                        }

                        // 3. Local / Unassigned Captures (never auto-uploaded)
                        if (unassignedCaptures.isNotEmpty()) {
                            item {
                                Text(
                                    text = "Local / Unpaired Captures (${unassignedCaptures.size})",
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 14.sp,
                                    color = InkPrimary
                                )
                            }
                            items(unassignedCaptures, key = { "unassigned_${it.id}" }) { item ->
                                UnassignedCaptureRow(
                                    item = item,
                                    canAssign = activeBinding != null,
                                    activeEmail = activeBinding?.userEmail,
                                    onAssign = {
                                        scope.launch {
                                            val assigned = repo.assignCaptureToActiveAccount(item.id)
                                            if (assigned != null) {
                                                withContext(Dispatchers.IO) {
                                                    repo.performUpload(assigned.id)
                                                }
                                            }
                                        }
                                    },
                                    onDiscard = {
                                        repo.discardCapture(item.id)
                                    }
                                )
                            }
                        }

                        item { Spacer(modifier = Modifier.height(24.dp)) }
                    }
                }
            }
        }
    }
}

private object SaveLaterApiHelper {
    private val api = com.savelater.android.data.SaveLaterApi()
    fun exchange(
        serverUrl: String,
        code: String,
        codeVerifier: String?,
        deviceName: String
    ) = api.exchangePairingCode(serverUrl, code, codeVerifier, deviceName)
}

@Composable
private fun CaptureQueueRow(
    item: LocalCapture,
    onRetry: () -> Unit
) {
    val thumb = remember(item.localFilePath) {
        item.localFilePath?.let { decodeQueueThumbnail(it, 128, 128) }
    }

    Surface(
        shape = RoundedCornerShape(16.dp),
        color = SurfaceWhite,
        border = BorderStroke(1.dp, HairlineBorder),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.Top
            ) {
                if (thumb != null) {
                    Image(
                        bitmap = thumb.asImageBitmap(),
                        contentDescription = "Queued screenshot",
                        modifier = Modifier
                            .size(52.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(SubtleSurface),
                        contentScale = ContentScale.Crop
                    )
                } else {
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = CanvasBg,
                        border = BorderStroke(1.dp, HairlineBorder),
                        modifier = Modifier.size(48.dp)
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            val typeIcon = when (item.type) {
                                CaptureType.IMAGE -> Icons.Default.Image
                                CaptureType.LINK -> Icons.Default.Link
                                CaptureType.TEXT -> Icons.Default.Description
                            }
                            Icon(
                                imageVector = typeIcon,
                                contentDescription = null,
                                tint = if (item.type == CaptureType.TEXT) InkPrimary else SignalOrange,
                                modifier = Modifier.size(20.dp)
                            )
                        }
                    }
                }

                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "${item.type.name} · ${item.id.take(8)}",
                            fontSize = 11.sp,
                            color = InkSecondary,
                            fontWeight = FontWeight.SemiBold
                        )
                        val (icon, tint, bg, label) = when (item.status) {
                            CaptureStatus.SAVED -> Quad(Icons.Default.CheckCircle, EmeraldOk, EmeraldSurface, "Saved")
                            CaptureStatus.FAILED -> Quad(Icons.Default.ErrorOutline, AmberWarn, AmberSurface, "Failed")
                            CaptureStatus.QUEUED,
                            CaptureStatus.UPLOADING -> Quad(Icons.Default.Schedule, SignalOrange, VermilionSurface, "Queued")
                        }
                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = bg
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                            ) {
                                Icon(
                                    imageVector = icon,
                                    contentDescription = null,
                                    tint = tint,
                                    modifier = Modifier.size(14.dp)
                                )
                                Spacer(modifier = Modifier.width(4.dp))
                                Text(text = label, fontSize = 11.sp, color = tint, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }

                    if (item.sourceUrl.isNotBlank()) {
                        Text(
                            text = item.sourceUrl,
                            fontSize = 12.sp,
                            color = SignalOrange,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    if (item.userNote.isNotBlank() || item.rawText.isNotBlank()) {
                        Text(
                            text = item.userNote.ifBlank { item.rawText },
                            fontSize = 13.sp,
                            color = InkPrimary,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    if (item.tags.isNotBlank()) {
                        Text(
                            text = item.tags.split(",").mapNotNull { t ->
                                t.trim().takeIf { it.isNotEmpty() }?.let { "#$it" }
                            }.joinToString(" "),
                            fontSize = 11.sp,
                            color = InkSecondary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    Text(
                        text = DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.SHORT)
                            .format(Date(item.createdAtMs)),
                        fontSize = 11.sp,
                        color = InkSecondary
                    )
                }
            }

            if (!item.lastError.isNullOrBlank() && item.status != CaptureStatus.SAVED) {
                Text(
                    text = item.lastError,
                    fontSize = 11.sp,
                    color = AmberWarn
                )
            }

            if (item.status == CaptureStatus.FAILED || item.status == CaptureStatus.QUEUED) {
                Button(
                    onClick = onRetry,
                    modifier = Modifier.heightIn(min = 48.dp),
                    shape = RoundedCornerShape(12.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = SignalOrange)
                ) {
                    Icon(
                        imageVector = Icons.Default.Refresh,
                        contentDescription = null,
                        modifier = Modifier.size(16.dp)
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        if (item.status == CaptureStatus.FAILED) "Retry upload" else "Upload now",
                        fontSize = 12.sp
                    )
                }
            }
        }
    }
}

private fun decodeQueueThumbnail(path: String, reqWidth: Int, reqHeight: Int): Bitmap? {
    val file = java.io.File(path)
    if (!file.exists()) return null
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

private data class Quad<A, B, C, D>(val first: A, val second: B, val third: C, val fourth: D)

@Composable
private fun UnassignedCaptureRow(
    item: LocalCapture,
    canAssign: Boolean,
    activeEmail: String?,
    onAssign: () -> Unit,
    onDiscard: () -> Unit
) {
    Surface(
        shape = RoundedCornerShape(16.dp),
        color = AmberSurface,
        border = BorderStroke(1.dp, Color(0xFFEAD7A4)),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Text(
                text = "Local only · ${item.type.name} · ${item.id.take(8)}",
                fontSize = 11.sp,
                color = AmberWarn,
                fontWeight = FontWeight.SemiBold
            )
            if (item.userNote.isNotBlank() || item.rawText.isNotBlank() || item.sourceUrl.isNotBlank()) {
                Text(
                    text = item.userNote.ifBlank { item.rawText.ifBlank { item.sourceUrl } },
                    fontSize = 13.sp,
                    color = InkPrimary,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (canAssign && activeEmail != null) {
                    Button(
                        onClick = onAssign,
                        modifier = Modifier.heightIn(min = 48.dp),
                        shape = RoundedCornerShape(12.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = SignalOrange)
                    ) {
                        Text("Sync to $activeEmail", fontSize = 12.sp)
                    }
                }
                OutlinedButton(
                    onClick = onDiscard,
                    modifier = Modifier.heightIn(min = 48.dp),
                    shape = RoundedCornerShape(12.dp),
                    border = BorderStroke(1.dp, HairlineBorder)
                ) {
                    Icon(
                        imageVector = Icons.Default.DeleteOutline,
                        contentDescription = null,
                        modifier = Modifier.size(15.dp)
                    )
                    Spacer(modifier = Modifier.width(4.dp))
                    Text("Discard", fontSize = 12.sp, color = InkPrimary)
                }
            }
        }
    }
}

private fun generatePkceVerifier(): String {
    val bytes = ByteArray(32)
    SecureRandom().nextBytes(bytes)
    return Base64.encodeToString(bytes, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
}

private fun sha256Base64Url(verifier: String): String {
    val digest = MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray(Charsets.UTF_8))
    return Base64.encodeToString(digest, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
}
