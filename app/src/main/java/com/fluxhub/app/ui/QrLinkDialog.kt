package com.fluxhub.app.ui

import android.graphics.Bitmap
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.fluxhub.app.data.FirebaseProfileSyncManager
import com.fluxhub.app.model.UserProfile
import com.fluxhub.app.setup.LocalQrSetupServer
import com.fluxhub.app.ui.theme.FluxAccentCyan
import com.fluxhub.app.ui.theme.FluxLowCoral
import com.fluxhub.app.ui.theme.FluxReadyEmerald

/**
 * Displays a scannable ZXing QR Code + 6-digit pairing PIN on TV so users can
 * paste optional Debrid tokens, manifest.json URLs, plugin repos, or IPTV links
 * from their phone browser in one tap.
 */
@Composable
fun QrLinkDialog(
    activeProfile: UserProfile,
    syncManager: FirebaseProfileSyncManager? = null,
    onConfigPushed: (String) -> Unit,
    onDismiss: () -> Unit
) {
    val context = LocalContext.current
    var setupUrl by remember { mutableStateOf<String?>(null) }
    var qrBitmap by remember { mutableStateOf<Bitmap?>(null) }
    var serverError by remember { mutableStateOf<String?>(null) }
    var pushResult by remember { mutableStateOf<String?>(null) }

    val server = remember(activeProfile.id) {
        LocalQrSetupServer(context, activeProfile) { summary ->
            pushResult = summary
            onConfigPushed(summary)
        }
    }

    DisposableEffect(server) {
        val res = server.start()
        res.onSuccess { url ->
            setupUrl = url
            qrBitmap = LocalQrSetupServer.generateQrBitmap(url, 420)
            syncManager?.registerQrPairingSession(server.token, activeProfile.id)
        }.onFailure { err ->
            serverError = err.message ?: "Unable to start local QR setup server."
        }
        onDispose {
            server.stop()
        }
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Phone QR Setup · ${activeProfile.name}", fontWeight = FontWeight.Bold) },
        text = {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                qrBitmap?.let { bmp ->
                    Image(
                        bitmap = bmp.asImageBitmap(),
                        contentDescription = "FluxHub QR Code",
                        modifier = Modifier
                            .size(210.dp)
                            .clip(RoundedCornerShape(14.dp))
                    )
                }
                setupUrl?.let { url ->
                    Text(url, color = FluxAccentCyan, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    Text("Pairing PIN: ${server.token}", color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                }
                Text(
                    text = "Scan with your phone camera on the same Wi-Fi (Firebase + LAN Link to TV) to push optional Debrid tokens, manifest.json add-ons, or IPTV links.",
                    color = Color(0xFF94A3B8),
                    fontSize = 12.sp
                )
                pushResult?.let { summary ->
                    Text(summary, color = FluxReadyEmerald, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                }
                serverError?.let { err ->
                    Text(err, color = FluxLowCoral, fontSize = 12.sp)
                }
            }
        },
        confirmButton = {
            Button(onClick = onDismiss) { Text("Done") }
        }
    )
}
