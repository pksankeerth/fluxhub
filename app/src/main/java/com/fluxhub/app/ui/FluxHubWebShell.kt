package com.fluxhub.app.ui

import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.Color as AndroidColor
import android.net.Uri
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView
import com.fluxhub.app.BuildConfig

private const val LIVE_WEB_URL = "https://fluxhub-tv.web.app"
private const val OFFLINE_ORIGIN = "https://fluxhub.local"

private class FluxHubJsBridge(
    private val onCheckUpdates: () -> Unit,
    private val onPlayNative: (String, String) -> Unit
) {
    @JavascriptInterface
    fun checkForUpdates() {
        onCheckUpdates()
    }

    @JavascriptInterface
    fun playNative(url: String, title: String) {
        onPlayNative(url, title)
    }

    @JavascriptInterface
    fun getAppVersion(): String {
        return "${BuildConfig.VERSION_NAME} (Build ${BuildConfig.VERSION_CODE})"
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun FluxHubWebShell(
    modifier: Modifier = Modifier,
    onCheckUpdates: () -> Unit,
    onWebViewReady: (WebView) -> Unit
) {
    val context = LocalContext.current

    val bridge = remember(onCheckUpdates) {
        FluxHubJsBridge(
            onCheckUpdates = onCheckUpdates,
            onPlayNative = { url, title ->
                runCatching {
                    val intent = Intent(Intent.ACTION_VIEW).apply {
                        setDataAndType(Uri.parse(url), "video/*")
                        putExtra("title", title)
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                    context.startActivity(intent)
                }
            }
        )
    }

    val webView = remember {
        WebView(context).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(AndroidColor.parseColor("#080C16"))
            setLayerType(View.LAYER_TYPE_HARDWARE, null)
            isFocusable = true
            isFocusableInTouchMode = true
            requestFocus()

            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                allowFileAccess = true
                allowContentAccess = true
                mediaPlaybackRequiresUserGesture = false
                mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
                useWideViewPort = true
                loadWithOverviewMode = true
                cacheMode = WebSettings.LOAD_DEFAULT
                userAgentString = "$userAgentString FluxHubTV/${BuildConfig.VERSION_NAME}"
            }

            addJavascriptInterface(bridge, "FluxHubAndroid")

            webChromeClient = object : WebChromeClient() {}

            webViewClient = object : WebViewClient() {
                private var fellBackToOffline = false

                override fun shouldInterceptRequest(
                    view: WebView?,
                    request: WebResourceRequest?
                ): WebResourceResponse? {
                    val url = request?.url ?: return null
                    if (url.host == "fluxhub.local") {
                        val rawPath = (url.path ?: "/index.html").trimStart('/')
                        val assetPath = if (rawPath.isBlank()) "web/index.html" else "web/$rawPath"
                        return runCatching {
                            val stream = context.assets.open(assetPath)
                            val mime = when {
                                assetPath.endsWith(".html") -> "text/html"
                                assetPath.endsWith(".js") -> "application/javascript"
                                assetPath.endsWith(".css") -> "text/css"
                                assetPath.endsWith(".svg") -> "image/svg+xml"
                                assetPath.endsWith(".png") -> "image/png"
                                assetPath.endsWith(".ico") -> "image/x-icon"
                                assetPath.endsWith(".json") || assetPath.endsWith(".webmanifest") -> "application/json"
                                else -> "application/octet-stream"
                            }
                            WebResourceResponse(mime, "UTF-8", stream)
                        }.getOrElse {
                            runCatching {
                                WebResourceResponse("text/html", "UTF-8", context.assets.open("web/index.html"))
                            }.getOrNull()
                        }
                    }
                    return super.shouldInterceptRequest(view, request)
                }

                override fun onReceivedError(
                    view: WebView?,
                    request: WebResourceRequest?,
                    error: WebResourceError?
                ) {
                    if (request?.isForMainFrame == true && !fellBackToOffline) {
                        fellBackToOffline = true
                        view?.post { view.loadUrl("$OFFLINE_ORIGIN/index.html") }
                    }
                }

                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    // Inject crisp Fire TV / Android TV D-pad focus highlight styling
                    view?.evaluateJavascript(
                        """
                        (function() {
                          if (document.getElementById('fluxhub-tv-dpad-style')) return;
                          var style = document.createElement('style');
                          style.id = 'fluxhub-tv-dpad-style';
                          style.textContent = 'button:focus, a:focus, input:focus, select:focus, [tabindex]:focus { outline: 2.5px solid #22d3ee !important; outline-offset: 2px !important; }';
                          document.head.appendChild(style);
                        })();
                        """.trimIndent(),
                        null
                    )
                }
            }

            setOnKeyListener { _, keyCode, event ->
                if (event.action == KeyEvent.ACTION_DOWN && keyCode == KeyEvent.KEYCODE_MENU) {
                    onCheckUpdates()
                    true
                } else {
                    false
                }
            }

            loadUrl(LIVE_WEB_URL)
        }
    }

    DisposableEffect(webView) {
        onWebViewReady(webView)
        onDispose {
            webView.destroy()
        }
    }

    AndroidView(
        factory = { webView },
        modifier = modifier
    )
}
