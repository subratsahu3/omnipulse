package com.omnipulse.tui

import android.annotation.SuppressLint
import android.app.DownloadManager
import android.content.Context
import android.content.pm.ActivityInfo
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private var customView: View? = null
    private var customViewCallback: WebChromeClient.CustomViewCallback? = null
    private lateinit var rootContainer: FrameLayout

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        rootContainer = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#09090B"))
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
        }

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#09090B"))
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            )
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                mediaPlaybackRequiresUserGesture = false
                allowFileAccess = true
                mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
                useWideViewPort = true
                loadWithOverviewMode = true
                userAgentString = "$userAgentString OmniPulseTuiAndroid/1.0"
            }

            addJavascriptInterface(AndroidTuiBridge(this@MainActivity), "AndroidTui")

            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(
                    view: WebView?,
                    request: WebResourceRequest?,
                ): Boolean {
                    val uri = request?.url ?: return false
                    val scheme = uri.scheme?.lowercase() ?: return false
                    if (scheme == "file" || scheme == "http" || scheme == "https") {
                        return false
                    }
                    return true
                }
            }

            webChromeClient = object : WebChromeClient() {
                override fun onShowCustomView(view: View?, callback: CustomViewCallback?) {
                    if (customView != null) {
                        callback?.onCustomViewHidden()
                        return
                    }
                    customView = view
                    customViewCallback = callback
                    webView.visibility = View.GONE
                    rootContainer.addView(
                        view,
                        FrameLayout.LayoutParams(
                            FrameLayout.LayoutParams.MATCH_PARENT,
                            FrameLayout.LayoutParams.MATCH_PARENT,
                        ),
                    )
                    requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                }

                override fun onHideCustomView() {
                    val v = customView ?: return
                    rootContainer.removeView(v)
                    customView = null
                    customViewCallback?.onCustomViewHidden()
                    customViewCallback = null
                    webView.visibility = View.VISIBLE
                    requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
                }
            }
        }

        rootContainer.addView(webView)
        setContentView(rootContainer)

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (customView != null) {
                        webView.webChromeClient?.onHideCustomView()
                        return
                    }
                    webView.evaluateJavascript(
                        "window.__tuiHandleBack && window.__tuiHandleBack()",
                    ) { handled ->
                        if (handled != "true") {
                            if (webView.canGoBack()) {
                                webView.goBack()
                            } else {
                                isEnabled = false
                                onBackPressedDispatcher.onBackPressed()
                            }
                        }
                    }
                }
            },
        )

        if (savedInstanceState == null) {
            webView.loadUrl("file:///android_asset/tui/index.html")
        } else {
            webView.restoreState(savedInstanceState)
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        if (customView == null) {
            val mapped = when (keyCode) {
                KeyEvent.KEYCODE_DPAD_UP -> "up"
                KeyEvent.KEYCODE_DPAD_DOWN -> "down"
                KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER -> "enter"
                KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> "play"
                else -> null
            }
            if (mapped != null) {
                webView.evaluateJavascript(
                    "window.__tuiDpad && window.__tuiDpad('$mapped')",
                    null,
                )
                return true
            }
        }
        return super.onKeyDown(keyCode, event)
    }

    override fun onDestroy() {
        webView.destroy()
        super.onDestroy()
    }

    class AndroidTuiBridge(private val context: Context) {
        private val prefs = context.getSharedPreferences("omnipulse_tui_prefs", Context.MODE_PRIVATE)

        @JavascriptInterface
        fun saveState(key: String, value: String) {
            prefs.edit().putString(key, value).apply()
        }

        @JavascriptInterface
        fun loadState(key: String): String {
            return prefs.getString(key, "") ?: ""
        }

        @JavascriptInterface
        fun getDeviceInfo(): String {
            return JSONObject().apply {
                put("model", Build.MODEL ?: "Android")
                put("manufacturer", Build.MANUFACTURER ?: "Generic")
                put("sdk", Build.VERSION.SDK_INT)
            }.toString()
        }

        @JavascriptInterface
        fun fetchUrl(rawUrl: String): String {
            val result = JSONObject()
            if (!TuiCore.isAllowedHttpUrl(rawUrl, allowLan = true)) {
                return result.apply {
                    put("ok", false)
                    put("error", "Invalid HTTP(S) URL")
                }.toString()
            }
            var conn: HttpURLConnection? = null
            return try {
                conn = (URL(rawUrl).openConnection() as HttpURLConnection).apply {
                    connectTimeout = 10_000
                    readTimeout = 12_000
                    requestMethod = "GET"
                    setRequestProperty("User-Agent", "OmniPulseTuiAndroid/1.0")
                }
                val code = conn.responseCode
                val stream = if (code in 200..299) conn.inputStream else conn.errorStream
                val body = stream?.bufferedReader()?.use { it.readText() } ?: ""
                result.apply {
                    put("ok", code in 200..299)
                    put("status", code)
                    put("body", body)
                }.toString()
            } catch (e: Exception) {
                result.apply {
                    put("ok", false)
                    put("error", e.message ?: "Network error")
                }.toString()
            } finally {
                conn?.disconnect()
            }
        }

        @JavascriptInterface
        fun downloadMedia(rawUrl: String, fileName: String): String {
            val result = JSONObject()
            if (!TuiCore.isAllowedHttpUrl(rawUrl, allowLan = true)) {
                return result.apply {
                    put("ok", false)
                    put("error", "Invalid download URL")
                }.toString()
            }
            return try {
                val cleanName = fileName.replace(Regex("[^a-zA-Z0-9._-]"), "_")
                    .ifEmpty { "omnipulse_media.mp4" }
                val dm = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
                val req = DownloadManager.Request(Uri.parse(rawUrl)).apply {
                    setTitle(cleanName)
                    setDescription("OmniPulse TUI Download")
                    setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                    setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, cleanName)
                }
                val id = dm.enqueue(req)
                result.apply {
                    put("ok", true)
                    put("downloadId", id)
                    put("fileName", cleanName)
                }.toString()
            } catch (e: Exception) {
                result.apply {
                    put("ok", false)
                    put("error", e.message ?: "Download failed")
                }.toString()
            }
        }
    }
}
