package com.fluxhub.app.setup

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Color
import com.fluxhub.app.data.CatalogMetadataClient
import com.fluxhub.app.data.IptvRepository
import com.fluxhub.app.data.db.FluxHubDatabase
import com.fluxhub.app.data.providers.ProviderConfigStore
import com.fluxhub.app.model.ProviderProfile
import com.fluxhub.app.model.ServerType
import com.fluxhub.app.model.UserProfile
import com.fluxhub.app.security.CredentialVault
import com.google.zxing.BarcodeFormat
import com.google.zxing.qrcode.QRCodeWriter
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.net.Inet4Address
import java.net.InetAddress
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.net.URLDecoder
import java.security.SecureRandom

/**
 * Lightweight local LAN HTTP companion server for "Scan on Phone & Push to TV".
 * Binds strictly to the TV's local LAN IP, requires a random 6-digit PIN/token,
 * and saves all non-empty credentials encrypted in the active profile's CredentialVault.
 */
class LocalQrSetupServer(
    private val context: Context,
    private val activeProfile: UserProfile,
    private val onConfigPushed: (String) -> Unit
) {

    private var serverSocket: ServerSocket? = null
    private var serverJob: Job? = null
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    val token: String = (100_000 + SecureRandom().nextInt(900_000)).toString()
    var lanIp: String = "127.0.0.1"
        private set
    var boundPort: Int = 8787
        private set

    val setupUrl: String
        get() = "http://$lanIp:$boundPort/?token=$token"

    fun start(): Result<String> = runCatching {
        val lanAddr = findLanIpv4Address() ?: InetAddress.getLocalHost()
        lanIp = lanAddr.hostAddress ?: "127.0.0.1"
        val socket = runCatching { ServerSocket(8787, 8, lanAddr) }
            .getOrElse { ServerSocket(0, 8, lanAddr) }
        serverSocket = socket
        boundPort = socket.localPort

        serverJob = scope.launch {
            while (isActive && !socket.isClosed) {
                val client = runCatching { socket.accept() }.getOrNull() ?: break
                launch { handleClient(client) }
            }
        }
        setupUrl
    }

    fun stop() {
        runCatching { serverSocket?.close() }
        serverSocket = null
        serverJob?.cancel()
        scope.cancel()
    }

    private suspend fun handleClient(client: Socket) {
        client.use { sock ->
            sock.soTimeout = 10_000
            val input = BufferedInputStream(sock.getInputStream())
            val headerBytes = ByteArrayOutputStream()
            var prev = 0
            var cur: Int
            var matchCount = 0
            while (input.read().also { cur = it } != -1) {
                headerBytes.write(cur)
                if ((prev == '\r'.code && cur == '\n'.code) || cur == '\n'.code) {
                    if (headerBytes.toString("UTF-8").endsWith("\r\n\r\n")) break
                }
                prev = cur
                matchCount++
                if (matchCount > 32_768) break
            }

            val headerText = headerBytes.toString("UTF-8")
            val requestLine = headerText.lineSequence().firstOrNull().orEmpty()
            val parts = requestLine.split(" ")
            val method = parts.getOrNull(0).orEmpty()
            val pathAndQuery = parts.getOrNull(1).orEmpty()
            val path = pathAndQuery.substringBefore("?")
            val queryToken = parseQueryParam(pathAndQuery.substringAfter("?", ""), "token")

            if (queryToken != token) {
                writeHttpResponse(sock, 403, "text/html; charset=utf-8", forbiddenHtml())
                return
            }

            if (method == "GET" && (path == "/" || path.isEmpty())) {
                writeHttpResponse(sock, 200, "text/html; charset=utf-8", setupFormHtml())
                return
            }

            if (method == "POST" && path == "/save") {
                val contentLength = headerText.lineSequence()
                    .firstOrNull { it.startsWith("Content-Length:", ignoreCase = true) }
                    ?.substringAfter(":")
                    ?.trim()
                    ?.toIntOrNull()
                    ?.coerceIn(0, 256_000) ?: 0

                val bodyBuf = ByteArray(contentLength)
                var readTotal = 0
                while (readTotal < contentLength) {
                    val r = input.read(bodyBuf, readTotal, contentLength - readTotal)
                    if (r == -1) break
                    readTotal += r
                }
                val formParams = parseUrlEncoded(String(bodyBuf, 0, readTotal, Charsets.UTF_8))
                val summary = applySubmittedConfiguration(formParams)
                writeHttpResponse(sock, 200, "text/html; charset=utf-8", confirmationHtml(summary))
                onConfigPushed(summary)
                return
            }

            writeHttpResponse(sock, 404, "text/plain", "Not Found")
        }
    }

    private suspend fun applySubmittedConfiguration(params: Map<String, String>): String {
        val vault = CredentialVault(context)
        val configStore = ProviderConfigStore(context)
        val db = FluxHubDatabase.getInstance(context)
        val iptvRepo = IptvRepository(db)
        val profileId = activeProfile.id
        val updates = mutableListOf<String>()

        // 1. IPTV M3U or Xtream Codes
        val m3uUrl = params["iptv_m3u"]?.trim().orEmpty()
        if (m3uUrl.isNotBlank()) {
            val count = iptvRepo.syncM3uUrl(m3uUrl, profileId).getOrDefault(0)
            updates.add("IPTV M3U ($count channels)")
        }

        val xtreamUrl = params["xtream_url"]?.trim().orEmpty()
        val xtreamUser = params["xtream_user"]?.trim().orEmpty()
        val xtreamPass = params["xtream_pass"]?.trim().orEmpty()
        if (xtreamUrl.isNotBlank() && xtreamUser.isNotBlank() && xtreamPass.isNotBlank()) {
            vault.saveSecret(profileId, "xtream_pass", xtreamPass)
            val count = iptvRepo.syncXtreamCodes(xtreamUrl, xtreamUser, xtreamPass, profileId).getOrDefault(0)
            updates.add("Xtream IPTV ($count channels)")
        }

        // 2. Stremio Add-ons (newline or comma-separated manifest.json URLs)
        val stremioRaw = params["stremio_urls"]?.trim().orEmpty()
        if (stremioRaw.isNotBlank()) {
            val urls = stremioRaw.split('\n', '\r', ',')
                .map { it.trim() }
                .filter { it.startsWith("https://", ignoreCase = true) }
            urls.forEachIndexed { idx, manifestUrl ->
                val addonId = "stremio-qr-${System.currentTimeMillis()}-$idx"
                configStore.saveProfile(
                    ProviderProfile(
                        id = addonId,
                        name = "Stremio Add-on ${idx + 1}",
                        type = ServerType.STREMIO_ADDON,
                        baseUrl = manifestUrl,
                        enabled = true,
                        statusText = "QR Synced"
                    ),
                    profileId
                )
            }
            if (urls.isNotEmpty()) updates.add("${urls.size} Stremio Add-on(s)")
        }

        // 3. Debrid tokens
        params["rd_token"]?.trim()?.takeIf { it.isNotBlank() }?.let { tokenVal ->
            vault.saveSecret(profileId, "rd-1", tokenVal)
            configStore.setEnabled("rd-1", true, profileId)
            updates.add("Real-Debrid")
        }
        params["torbox_token"]?.trim()?.takeIf { it.isNotBlank() }?.let { tokenVal ->
            vault.saveSecret(profileId, "tb-1", tokenVal)
            configStore.setEnabled("tb-1", true, profileId)
            updates.add("TorBox")
        }
        params["alldebrid_token"]?.trim()?.takeIf { it.isNotBlank() }?.let { tokenVal ->
            vault.saveSecret(profileId, "ad-1", tokenVal)
            configStore.saveProfile(
                ProviderProfile("ad-1", "AllDebrid API", ServerType.ALL_DEBRID, "https://api.alldebrid.com", true, "QR Synced"),
                profileId
            )
            updates.add("AllDebrid")
        }

        // 4. Media Servers
        saveServerIfProvided(params["jellyfin_url"], params["jellyfin_key"], "jellyfin-1", "Home Jellyfin", ServerType.JELLYFIN, profileId, vault, configStore)?.let {
            updates.add(it)
        }
        saveServerIfProvided(params["emby_url"], params["emby_key"], "emby-1", "Emby Theater", ServerType.EMBY, profileId, vault, configStore)?.let {
            updates.add(it)
        }
        saveServerIfProvided(params["webdav_url"], params["webdav_cred"], "webdav-1", "Personal WebDAV", ServerType.WEBDAV, profileId, vault, configStore)?.let {
            updates.add(it)
        }

        // 5. Optional TMDB API Key
        params["tmdb_key"]?.trim()?.takeIf { it.isNotBlank() }?.let { tmdbKey ->
            vault.saveSecret(profileId, CatalogMetadataClient.TMDB_VAULT_KEY, tmdbKey)
            updates.add("TMDB Key")
        }

        return if (updates.isEmpty()) {
            "No non-empty fields were submitted."
        } else {
            "Synced to ${activeProfile.name}: ${updates.joinToString(", ")}"
        }
    }

    private fun saveServerIfProvided(
        rawUrl: String?,
        rawSecret: String?,
        id: String,
        name: String,
        type: ServerType,
        profileId: String,
        vault: CredentialVault,
        configStore: ProviderConfigStore
    ): String? {
        val url = rawUrl?.trim().orEmpty()
        val secret = rawSecret?.trim().orEmpty()
        if (url.isBlank() && secret.isBlank()) return null
        if (secret.isNotBlank()) {
            vault.saveSecret(profileId, id, secret)
        }
        if (url.startsWith("https://", ignoreCase = true)) {
            configStore.saveProfile(
                ProviderProfile(id, name, type, url, enabled = true, statusText = "QR Synced"),
                profileId
            )
        }
        return name
    }

    private fun writeHttpResponse(sock: Socket, statusCode: Int, contentType: String, body: String) {
        val bodyBytes = body.toByteArray(Charsets.UTF_8)
        val statusText = when (statusCode) {
            200 -> "OK"
            403 -> "Forbidden"
            else -> "Not Found"
        }
        val headers = "HTTP/1.1 $statusCode $statusText\r\n" +
            "Content-Type: $contentType\r\n" +
            "Content-Length: ${bodyBytes.size}\r\n" +
            "Connection: close\r\n\r\n"
        sock.getOutputStream().apply {
            write(headers.toByteArray(Charsets.UTF_8))
            write(bodyBytes)
            flush()
        }
    }

    private fun parseQueryParam(query: String, targetKey: String): String? {
        return query.split("&").firstNotNullOfOrNull { pair ->
            val k = pair.substringBefore("=")
            if (k == targetKey) URLDecoder.decode(pair.substringAfter("=", ""), "UTF-8") else null
        }
    }

    private fun parseUrlEncoded(body: String): Map<String, String> {
        if (body.isBlank()) return emptyMap()
        return body.split("&").mapNotNull { pair ->
            val idx = pair.indexOf('=')
            if (idx <= 0) null
            else {
                val k = URLDecoder.decode(pair.substring(0, idx), "UTF-8")
                val v = URLDecoder.decode(pair.substring(idx + 1), "UTF-8")
                k to v
            }
        }.toMap()
    }

    private fun findLanIpv4Address(): InetAddress? {
        val interfaces = NetworkInterface.getNetworkInterfaces() ?: return null
        for (intf in interfaces) {
            if (!intf.isUp || intf.isLoopback) continue
            for (addr in intf.inetAddresses) {
                if (addr is Inet4Address && !addr.isLoopbackAddress && addr.isSiteLocalAddress) {
                    return addr
                }
            }
        }
        return null
    }

    private fun setupFormHtml(): String = """
        <!DOCTYPE html>
        <html lang="en">
        <head>
          <meta charset="UTF-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1.0" />
          <title>FluxHub TV Quick Setup</title>
          <style>
            body { margin:0; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif; background:#070A12; color:#F8FAFC; padding:18px; }
            .card { max-width:560px; margin:0 auto; background:rgba(19,26,43,0.92); border:1px solid rgba(56,189,248,0.35); border-radius:20px; padding:20px; }
            h1 { margin:0 0 4px; font-size:22px; color:#38BDF8; }
            p.sub { margin:0 0 16px; color:#94A3B8; font-size:13px; }
            h2 { margin:18px 0 8px; font-size:14px; color:#10B981; text-transform:uppercase; letter-spacing:0.6px; }
            label { display:block; font-size:12px; color:#CBD5E1; margin:8px 0 4px; }
            input, textarea { width:100%; box-sizing:border-box; padding:10px 12px; border-radius:10px; border:1px solid #334155; background:#0B101D; color:#F8FAFC; font-size:14px; }
            button { margin-top:20px; width:100%; padding:14px; border:none; border-radius:12px; background:#38BDF8; color:#04101A; font-weight:700; font-size:16px; cursor:pointer; }
          </style>
        </head>
        <body>
          <div class="card">
            <h1>FluxHub Mobile Setup</h1>
            <p class="sub">Pushing encrypted credentials to TV profile: <strong>${activeProfile.name}</strong></p>
            <form method="POST" action="/save?token=$token">
              <h2>IPTV / Live TV</h2>
              <label>M3U Playlist URL (http:// or https://)</label>
              <input name="iptv_m3u" placeholder="http://provider.example/playlist.m3u" />
              <label>Xtream Codes Server URL</label>
              <input name="xtream_url" placeholder="http://xtream.example:8080" />
              <label>Xtream Username</label>
              <input name="xtream_user" placeholder="Username" />
              <label>Xtream Password</label>
              <input type="password" name="xtream_pass" placeholder="Password" />

              <h2>Stremio Add-ons</h2>
              <label>manifest.json URLs (one per line)</label>
              <textarea name="stremio_urls" rows="2" placeholder="https://addon.example/manifest.json"></textarea>

              <h2>Debrid API Keys</h2>
              <label>Real-Debrid API Token</label>
              <input type="password" name="rd_token" placeholder="Paste Real-Debrid token" />
              <label>TorBox API Key</label>
              <input type="password" name="torbox_token" placeholder="Paste TorBox key" />
              <label>AllDebrid API Key</label>
              <input type="password" name="alldebrid_token" placeholder="Paste AllDebrid key" />

              <h2>Media Servers (HTTPS)</h2>
              <label>Jellyfin URL</label>
              <input name="jellyfin_url" placeholder="https://jellyfin.yourdomain.com" />
              <label>Jellyfin API Key</label>
              <input type="password" name="jellyfin_key" placeholder="Jellyfin API Key" />
              <label>Emby URL</label>
              <input name="emby_url" placeholder="https://emby.yourdomain.com" />
              <label>Emby API Key</label>
              <input type="password" name="emby_key" placeholder="Emby API Key" />
              <label>WebDAV URL</label>
              <input name="webdav_url" placeholder="https://dav.yourdomain.com" />
              <label>WebDAV Credentials (user:pass)</label>
              <input type="password" name="webdav_cred" placeholder="user:pass" />

              <h2>Metadata</h2>
              <label>Optional TMDB API Key</label>
              <input type="password" name="tmdb_key" placeholder="TMDB v3 API Key" />

              <button type="submit">Push to FluxHub TV</button>
            </form>
          </div>
        </body>
        </html>
    """.trimIndent()

    private fun confirmationHtml(summary: String): String = """
        <!DOCTYPE html>
        <html lang="en">
        <head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>FluxHub Synced</title>
        <style>body{background:#070A12;color:#F8FAFC;font-family:sans-serif;padding:24px;text-align:center}.card{max-width:460px;margin:40px auto;background:#131A2B;border:1px solid #10B981;border-radius:20px;padding:24px}h1{color:#10B981}</style></head>
        <body><div class="card"><h1>Pushed to TV!</h1><p>$summary</p><p style="color:#94A3B8;font-size:13px">You can close this tab and return to FluxHub on your TV.</p></div></body></html>
    """.trimIndent()

    private fun forbiddenHtml(): String = """
        <!DOCTYPE html><html><body style="background:#070A12;color:#F87171;font-family:sans-serif;padding:32px;text-align:center">
        <h2>Invalid or Expired Setup Token</h2><p>Scan the active QR code on your TV screen.</p></body></html>
    """.trimIndent()

    companion object {
        fun generateQrBitmap(content: String, sizePx: Int = 512): Bitmap {
            val matrix = QRCodeWriter().encode(content, BarcodeFormat.QR_CODE, sizePx, sizePx)
            val bitmap = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888)
            for (x in 0 until sizePx) {
                for (y in 0 until sizePx) {
                    bitmap.setPixel(x, y, if (matrix.get(x, y)) Color.BLACK else Color.WHITE)
                }
            }
            return bitmap
        }
    }
}
