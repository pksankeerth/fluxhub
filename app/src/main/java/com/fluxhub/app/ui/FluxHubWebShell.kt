package com.fluxhub.app.ui

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color as AndroidColor
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.InputMethodManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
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
    private val appContext: Context,
    private val onCheckUpdates: () -> Unit,
    private val onPlayNative: (String, String, String) -> Unit,
    private val onShowSoftKeyboard: () -> Unit
) {
    @JavascriptInterface
    fun showSoftKeyboard() {
        onShowSoftKeyboard()
    }
    @JavascriptInterface
    fun checkForUpdates() {
        onCheckUpdates()
    }

    @JavascriptInterface
    fun playNative(url: String, title: String) {
        onPlayNative(url, title, "FluxHub Media3")
    }

    @JavascriptInterface
    fun playNative(url: String, title: String, sourceLabel: String) {
        onPlayNative(url, title, sourceLabel.ifBlank { "FluxHub Media3" })
    }

    @JavascriptInterface
    fun getAppVersion(): String {
        return "${BuildConfig.VERSION_NAME} (Build ${BuildConfig.VERSION_CODE})"
    }

    @JavascriptInterface
    fun isMeteredOrSlowConnection(): Boolean {
        return try {
            val cm = appContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
                ?: return false
            if (cm.isActiveNetworkMetered) return true
            val network = cm.activeNetwork ?: return false
            val caps = cm.getNetworkCapabilities(network) ?: return false
            if (caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) return true
            val downKbps = caps.linkDownstreamBandwidthKbps
            downKbps in 1..4999
        } catch (_: Throwable) {
            false
        }
    }
}

private class DpadWebView(
    context: Context,
    private val onMenuKey: () -> Unit
) : WebView(context) {
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        val dir = when (event.keyCode) {
            KeyEvent.KEYCODE_DPAD_UP -> "up"
            KeyEvent.KEYCODE_DPAD_DOWN -> "down"
            KeyEvent.KEYCODE_DPAD_LEFT -> "left"
            KeyEvent.KEYCODE_DPAD_RIGHT -> "right"
            else -> null
        }

        if (dir != null) {
            if (event.action == KeyEvent.ACTION_DOWN) {
                evaluateJavascript(
                    "window.__fluxhubDpadMove && window.__fluxhubDpadMove('$dir');",
                    null
                )
            }
            return true
        }

        if (event.keyCode == KeyEvent.KEYCODE_MENU && event.action == KeyEvent.ACTION_DOWN) {
            onMenuKey()
            return true
        }

        if (event.keyCode == KeyEvent.KEYCODE_DPAD_CENTER || event.keyCode == KeyEvent.KEYCODE_ENTER) {
            if (event.action == KeyEvent.ACTION_DOWN) {
                evaluateJavascript(
                    """
                    (function() {
                      var el = document.activeElement;
                      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) {
                        return 'native';
                      }
                      if (window.__fluxhubDpadSelect) {
                        window.__fluxhubDpadSelect();
                      } else if (el && typeof el.click === 'function') {
                        el.click();
                      }
                      return 'js';
                    })();
                    """.trimIndent()
                ) { result ->
                    if (result != null && result.contains("native")) {
                        post {
                            requestFocus()
                            super.dispatchKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_DPAD_CENTER))
                            val imm = context.getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager
                            imm?.showSoftInput(this, InputMethodManager.SHOW_IMPLICIT)
                        }
                    }
                }
            }
            return true
        }

        return super.dispatchKeyEvent(event)
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun FluxHubWebShell(
    modifier: Modifier = Modifier,
    onCheckUpdates: () -> Unit,
    onPlayNative: (url: String, title: String, sourceLabel: String) -> Unit,
    onWebViewReady: (WebView) -> Unit
) {
    val context = LocalContext.current
    val webViewHolder = remember { arrayOfNulls<WebView>(1) }

    val triggerSoftKeyboard = remember(context) {
        {
            webViewHolder[0]?.let { wv ->
                wv.post {
                    wv.requestFocus()
                    val imm = context.getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager
                    imm?.showSoftInput(wv, InputMethodManager.SHOW_IMPLICIT)
                }
            }
            Unit
        }
    }

    val bridge = remember(context, onCheckUpdates, onPlayNative, triggerSoftKeyboard) {
        FluxHubJsBridge(
            appContext = context.applicationContext,
            onCheckUpdates = onCheckUpdates,
            onPlayNative = onPlayNative,
            onShowSoftKeyboard = triggerSoftKeyboard
        )
    }

    val webView = remember {
        DpadWebView(context, onMenuKey = onCheckUpdates).apply {
            webViewHolder[0] = this
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(AndroidColor.parseColor("#080C16"))
            setLayerType(View.LAYER_TYPE_HARDWARE, null)
            isFocusable = true
            isFocusableInTouchMode = true
            descendantFocusability = ViewGroup.FOCUS_AFTER_DESCENDANTS
            requestFocus()

            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                allowFileAccess = true
                allowContentAccess = true
                mediaPlaybackRequiresUserGesture = false
                mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
                useWideViewPort = true
                loadWithOverviewMode = true
                cacheMode = WebSettings.LOAD_DEFAULT
                userAgentString = "$userAgentString FluxHubTV/${BuildConfig.VERSION_NAME}"
            }

            addJavascriptInterface(bridge, "FluxHubAndroid")
            addJavascriptInterface(bridge, "FluxHubBridge")

            webChromeClient = object : WebChromeClient() {
                private var customView: View? = null
                private var customViewCallback: CustomViewCallback? = null

                override fun getDefaultVideoPoster(): Bitmap {
                    return Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888).apply {
                        eraseColor(AndroidColor.BLACK)
                    }
                }

                override fun onShowCustomView(view: View?, callback: CustomViewCallback?) {
                    if (customView != null) {
                        callback?.onCustomViewHidden()
                        return
                    }
                    val activity = context as? Activity ?: return
                    customView = view
                    customViewCallback = callback
                    val decor = activity.window.decorView as? FrameLayout
                    decor?.addView(
                        view,
                        FrameLayout.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.MATCH_PARENT
                        )
                    )
                }

                override fun onHideCustomView() {
                    val activity = context as? Activity
                    val decor = activity?.window?.decorView as? FrameLayout
                    customView?.let { decor?.removeView(it) }
                    customView = null
                    customViewCallback?.onCustomViewHidden()
                    customViewCallback = null
                }
            }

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
                    view?.requestFocus()
                    // Inject crisp Fire TV / Android TV D-pad focus highlight styling
                    view?.evaluateJavascript(
                        """
                        (function() {
                          if (document.getElementById('fluxhub-tv-dpad-style')) return;
                          var style = document.createElement('style');
                          style.id = 'fluxhub-tv-dpad-style';
                          style.textContent = 'button:focus, a:focus, input:focus, select:focus, [role="button"]:focus, [data-focusable="true"]:focus, [tabindex="0"]:focus { outline: 2.5px solid #00E5FF !important; outline-offset: 2px !important; }';
                          document.head.appendChild(style);
                        })();
                        """.trimIndent(),
                        null
                    )
                }
            }

            loadUrl(LIVE_WEB_URL)
        }
    }

    DisposableEffect(webView) {
        onWebViewReady(webView)
        webView.requestFocus()
        onDispose {
            webView.destroy()
        }
    }

    AndroidView(
        factory = { webView },
        update = { it.requestFocus() },
        modifier = modifier
    )
}
