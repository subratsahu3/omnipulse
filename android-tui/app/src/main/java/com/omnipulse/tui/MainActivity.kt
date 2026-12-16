package com.omnipulse.tui

import android.annotation.SuppressLint
import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.concurrent.Callable
import java.util.concurrent.ExecutorCompletionService
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

class MainActivity : AppCompatActivity() {

    private var webView: WebView? = null
    private var customView: View? = null
    private var customViewCallback: WebChromeClient.CustomViewCallback? = null
    private lateinit var rootContainer: FrameLayout
    private val bgExecutor: ExecutorService = Executors.newCachedThreadPool()

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, true)

        rootContainer = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#09090B"))
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
        }

        val wv = try {
            WebView(this)
        } catch (err: Throwable) {
            val fallback = TextView(this).apply {
                text = "Android System WebView is unavailable or updating (${err.message ?: "error"}). Please enable/update Android System WebView and reopen OmniPulse."
                setTextColor(Color.WHITE)
                textSize = 15f
                gravity = Gravity.CENTER
                setPadding(48, 48, 48, 48)
            }
            rootContainer.addView(fallback)
            setContentView(rootContainer)
            return
        }

        webView = wv
        wv.apply {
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
                allowContentAccess = true
                mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
                useWideViewPort = true
                loadWithOverviewMode = true
                setSupportMultipleWindows(false)
            }

            CookieManager.getInstance().apply {
                setAcceptCookie(true)
                setAcceptThirdPartyCookies(wv, true)
            }

            addJavascriptInterface(AndroidAppBridge(this@MainActivity, wv, bgExecutor), "AndroidTui")

            webViewClient = createSafeWebViewClient()

            webChromeClient = object : WebChromeClient() {
                override fun onShowCustomView(view: View?, callback: CustomViewCallback?) {
                    if (customView != null) {
                        callback?.onCustomViewHidden()
                        return
                    }
                    customView = view
                    customViewCallback = callback
                    wv.visibility = View.GONE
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
                    wv.visibility = View.VISIBLE
                    requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
                }
            }
        }

        rootContainer.addView(wv)
        setContentView(rootContainer)

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (customView != null) {
                        wv.webChromeClient?.onHideCustomView()
                        return
                    }
                    wv.evaluateJavascript(
                        "window.__tuiHandleBack && window.__tuiHandleBack()",
                    ) { handled ->
                        if (handled != "true") {
                            if (wv.canGoBack()) {
                                wv.goBack()
                            } else {
                                isEnabled = false
                                finish()
                            }
                        }
                    }
                }
            },
        )

        if (savedInstanceState == null) {
            // Use real HTTPS origin so YouTube/Instagram embeds receive valid Referer & never fail with Error 153
            wv.loadUrl("https://appassets.androidplatform.net/tui/index.html")
        } else {
            wv.restoreState(savedInstanceState)
        }
    }

    private fun interceptLocalAssets(request: WebResourceRequest?): WebResourceResponse? {
        val uri = request?.url ?: return null
        if (!uri.scheme.equals("https", ignoreCase = true) ||
            !uri.host.equals("appassets.androidplatform.net", ignoreCase = true)
        ) {
            return null
        }
        val cleanPath = (uri.path ?: "").trimStart('/')
        if (cleanPath.isEmpty() || cleanPath.contains("..")) return null
        val assetPath = if (cleanPath.startsWith("tui/")) cleanPath else "tui/$cleanPath"
        val mime = when {
            assetPath.endsWith(".html") -> "text/html"
            assetPath.endsWith(".js") -> "application/javascript"
            assetPath.endsWith(".css") -> "text/css"
            assetPath.endsWith(".svg") -> "image/svg+xml"
            else -> "application/octet-stream"
        }
        return try {
            val stream = assets.open(assetPath)
            WebResourceResponse(mime, "UTF-8", stream)
        } catch (_: Exception) {
            null
        }
    }

    private fun handleWebNavigation(request: WebResourceRequest?): Boolean {
        val uri = request?.url ?: return false
        val scheme = uri.scheme?.lowercase() ?: return true
        if (scheme == "file" || scheme == "about") {
            return false
        }
        if (scheme == "http" || scheme == "https") {
            val host = uri.host?.lowercase() ?: ""
            if (host == "appassets.androidplatform.net") return false
            if (request.isForMainFrame) {
                if (host.contains("youtube.com") || host.contains("youtu.be") || host.contains("instagram.com")) {
                    return try {
                        startActivity(Intent(Intent.ACTION_VIEW, uri))
                        true
                    } catch (_: Exception) {
                        false
                    }
                }
            }
            return false
        }
        return true
    }

    private fun createSafeWebViewClient(): WebViewClient {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            return Api26WebViewClient()
        }
        return object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?,
            ): WebResourceResponse? = interceptLocalAssets(request)

            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?,
            ): Boolean = handleWebNavigation(request)
        }
    }

    @androidx.annotation.RequiresApi(Build.VERSION_CODES.O)
    private inner class Api26WebViewClient : WebViewClient() {
        override fun shouldInterceptRequest(
            view: WebView?,
            request: WebResourceRequest?,
        ): WebResourceResponse? = interceptLocalAssets(request)

        override fun shouldOverrideUrlLoading(
            view: WebView?,
            request: WebResourceRequest?,
        ): Boolean = handleWebNavigation(request)

        override fun onRenderProcessGone(
            view: WebView?,
            detail: RenderProcessGoneDetail?,
        ): Boolean {
            val parent = view?.parent as? ViewGroup
            parent?.removeView(view)
            view?.destroy()
            webView = null
            recreate()
            return true
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView?.saveState(outState)
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        if (customView == null) {
            val mapped = when (keyCode) {
                KeyEvent.KEYCODE_DPAD_UP -> "up"
                KeyEvent.KEYCODE_DPAD_DOWN -> "down"
                KeyEvent.KEYCODE_DPAD_CENTER -> "enter"
                KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> "play"
                else -> null
            }
            if (mapped != null) {
                webView?.evaluateJavascript(
                    "window.__tuiDpad && window.__tuiDpad('$mapped')",
                    null,
                )
                return true
            }
        }
        return super.onKeyDown(keyCode, event)
    }

    override fun onDestroy() {
        bgExecutor.shutdownNow()
        webView?.destroy()
        webView = null
        super.onDestroy()
    }

    class AndroidAppBridge(
        private val activity: AppCompatActivity,
        private val webView: WebView,
        private val executor: ExecutorService,
    ) {
        private val prefs = activity.getSharedPreferences("omnipulse_tui_prefs", Context.MODE_PRIVATE)

        @Volatile
        private var cachedInstances: List<String> = emptyList()

        @Volatile
        private var cachedAtMs: Long = 0L

        @Volatile
        private var lastFastestInstance: String? = null

        private fun deliverJsResult(fnName: String, requestId: String, jsonPayload: String) {
            val quoted = JSONObject.quote(jsonPayload)
            val reqQuoted = JSONObject.quote(requestId)
            activity.runOnUiThread {
                if (!activity.isFinishing && !activity.isDestroyed) {
                    webView.evaluateJavascript(
                        "window.$fnName && window.$fnName($reqQuoted, $quoted)",
                        null,
                    )
                }
            }
        }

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
            return httpGet(rawUrl, connectTimeoutMs = 7_000, readTimeoutMs = 9_000).toString()
        }

        @JavascriptInterface
        fun searchYouTubeAsync(
            requestId: String,
            query: String,
            format: String,
            page: Int,
            customInstance: String,
        ) {
            executor.submit {
                val payload = try {
                    val started = System.currentTimeMillis()
                    runMultiEngineSearch(query, format, page, customInstance, started).toString()
                } catch (t: Throwable) {
                    JSONObject()
                        .put("ok", false)
                        .put("error", t.message ?: "Search error")
                        .toString()
                }
                deliverJsResult("__omnipulseSearchDone", requestId, payload)
            }
        }

        @JavascriptInterface
        fun resolveYouTubeStreamAsync(requestId: String, videoId: String, customInstance: String) {
            executor.submit {
                val payload = try {
                    resolvePlayableInvidiousStream(videoId, customInstance).toString()
                } catch (t: Throwable) {
                    JSONObject().put("ok", false).put("error", t.message ?: "Stream resolve error").toString()
                }
                deliverJsResult("__omnipulseStreamDone", requestId, payload)
            }
        }

        private fun resolvePlayableInvidiousStream(rawId: String, customInstance: String): JSONObject {
            val cleanId = rawId.trim()
            if (!Regex("""^[A-Za-z0-9_-]{11}$""").matches(cleanId)) {
                return JSONObject().put("ok", false).put("error", "Invalid video ID")
            }
            val nodes = ArrayList<String>()
            val cTrim = customInstance.trim().trimEnd('/')
            if (cTrim.isNotEmpty() && TuiCore.isAllowedHttpUrl(cTrim, allowLan = true)) nodes.add(cTrim)
            lastFastestInstance?.let { if (!nodes.contains(it)) nodes.add(it) }
            for (u in discoverHealthyInvidious()) {
                if (!nodes.contains(u)) nodes.add(u)
            }
            if (nodes.isEmpty()) {
                return JSONObject().put("ok", false).put("error", "No mirror instances reachable")
            }
            val batch = nodes.take(3)
            val pool = Executors.newFixedThreadPool(batch.size)
            try {
                val ecs = ExecutorCompletionService<JSONObject?>(pool)
                for (baseUrl in batch) {
                    ecs.submit(Callable {
                        try {
                            val res = httpGet("$baseUrl/api/v1/videos/$cleanId", 4_500, 6_000)
                            if (!res.optBoolean("ok", false)) return@Callable null
                            val obj = JSONObject(res.optString("body", "{}"))
                            val hls = obj.optString("hlsUrl", "")
                            var mp4 = ""
                            val fmts = obj.optJSONArray("formatStreams")
                            if (fmts != null) {
                                for (i in 0 until fmts.length()) {
                                    val f = fmts.optJSONObject(i) ?: continue
                                    val u = f.optString("url", "")
                                    if (u.isNotEmpty() && (f.optString("container") == "mp4" || mp4.isEmpty())) {
                                        mp4 = u
                                    }
                                }
                            }
                            JSONObject().apply {
                                put("ok", true)
                                put("streamUrl", mp4)
                                put("hlsUrl", hls)
                                put("invidiousEmbedUrl", "$baseUrl/embed/$cleanId?autoplay=1")
                                put("instanceUsed", baseUrl)
                            }
                        } catch (_: Exception) {
                            null
                        }
                    })
                }
                val deadline = System.currentTimeMillis() + 6_500
                repeat(batch.size) {
                    val rem = (deadline - System.currentTimeMillis()).coerceAtLeast(100)
                    val fut = ecs.poll(rem, TimeUnit.MILLISECONDS) ?: return@repeat
                    val found = try { fut.get() } catch (_: Exception) { null }
                    if (found != null) return found
                }
            } finally {
                pool.shutdownNow()
            }
            return JSONObject().apply {
                put("ok", true)
                put("streamUrl", "")
                put("hlsUrl", "")
                put("invidiousEmbedUrl", "${batch[0]}/embed/$cleanId?autoplay=1")
                put("instanceUsed", batch[0])
            }
        }

        @JavascriptInterface
        fun followYouTubeChannelAsync(requestId: String, channelInput: String) {
            executor.submit {
                val payload = try {
                    resolveAndFetchChannelRss(channelInput).toString()
                } catch (t: Throwable) {
                    JSONObject()
                        .put("ok", false)
                        .put("error", t.message ?: "Channel RSS error")
                        .toString()
                }
                deliverJsResult("__omnipulseChannelDone", requestId, payload)
            }
        }

        private fun runMultiEngineSearch(
            query: String,
            format: String,
            page: Int,
            customInstance: String,
            startedMs: Long,
        ): JSONObject {
            val trimmedQ = query.trim()
            if (trimmedQ.isEmpty()) {
                return JSONObject().put("ok", false).put("error", "Enter a search query")
            }

            val customTrim = customInstance.trim().trimEnd('/')
            if (customTrim.isNotEmpty() && TuiCore.isAllowedHttpUrl(customTrim, allowLan = true)) {
                try {
                    val items = querySingleInvidious(customTrim, trimmedQ, format, page)
                    if (items.isNotEmpty()) {
                        lastFastestInstance = customTrim
                        return JSONObject().apply {
                            put("ok", true)
                            put("engine", "invidious")
                            put("instanceUsed", customTrim)
                            put("latencyMs", System.currentTimeMillis() - startedMs)
                            put("results", TuiCore.searchItemsToJsonArray(items))
                        }
                    }
                } catch (_: Exception) {
                    // Fail over automatically to multi-engine parallel race
                }
            }

            val pool = Executors.newFixedThreadPool(4)
            try {
                val ecs = ExecutorCompletionService<Pair<String, List<SearchVideoItem>>?>(pool)
                var taskCount = 0

                lastFastestInstance?.let { fast ->
                    taskCount++
                    ecs.submit(Callable {
                        try {
                            val items = querySingleInvidious(fast, trimmedQ, format, page)
                            if (items.isNotEmpty()) fast to items else null
                        } catch (_: Exception) {
                            null
                        }
                    })
                }

                taskCount++
                ecs.submit(Callable {
                    try {
                        val items = queryDirectYouTubeInnertube(trimmedQ, format)
                        if (items.isNotEmpty()) "https://www.youtube.com" to items else null
                    } catch (_: Exception) {
                        null
                    }
                })

                taskCount++
                ecs.submit(Callable {
                    try {
                        val discovered = discoverHealthyInvidious()
                        if (discovered.isEmpty()) return@Callable null
                        raceInvidiousNodes(discovered.take(3), trimmedQ, format, page)
                    } catch (_: Exception) {
                        null
                    }
                })

                val deadline = System.currentTimeMillis() + 10_000
                repeat(taskCount) {
                    val rem = (deadline - System.currentTimeMillis()).coerceAtLeast(100)
                    val fut = ecs.poll(rem, TimeUnit.MILLISECONDS) ?: return@repeat
                    val pair = try {
                        fut.get()
                    } catch (_: Exception) {
                        null
                    }
                    if (pair != null && pair.second.isNotEmpty()) {
                        val (winnerUrl, items) = pair
                        if (winnerUrl != "https://www.youtube.com") {
                            lastFastestInstance = winnerUrl
                        }
                        return JSONObject().apply {
                            put("ok", true)
                            put("engine", if (winnerUrl == "https://www.youtube.com") "youtube_direct" else "invidious")
                            put("instanceUsed", winnerUrl)
                            put("latencyMs", System.currentTimeMillis() - startedMs)
                            put("results", TuiCore.searchItemsToJsonArray(items))
                        }
                    }
                }
            } finally {
                pool.shutdownNow()
            }

            return JSONObject().apply {
                put("ok", false)
                put("latencyMs", System.currentTimeMillis() - startedMs)
                put("error", "All search engines timed out or unreachable. Check connection and retry.")
            }
        }

        private fun discoverHealthyInvidious(): List<String> {
            val now = System.currentTimeMillis()
            if (cachedInstances.isNotEmpty() && now - cachedAtMs < 15 * 60_000L) {
                return cachedInstances
            }
            return try {
                val res = httpGet("https://api.invidious.io/instances.json?sort_by=health", 6_000, 7_000)
                if (!res.optBoolean("ok", false)) return cachedInstances
                val raw = JSONArray(res.optString("body", "[]"))
                val out = ArrayList<String>()
                for (i in 0 until raw.length()) {
                    val pair = raw.optJSONArray(i) ?: continue
                    val host = pair.optString(0, "")
                    val meta = pair.optJSONObject(1) ?: continue
                    if (!meta.optBoolean("api", false) || meta.optString("type") != "https") continue
                    val uri = meta.optString("uri", "https://$host").trimEnd('/')
                    if (TuiCore.isAllowedHttpUrl(uri)) {
                        out.add(uri)
                    }
                    if (out.size >= 8) break
                }
                if (out.isNotEmpty()) {
                    cachedInstances = out
                    cachedAtMs = now
                }
                out
            } catch (_: Exception) {
                cachedInstances
            }
        }

        private fun raceInvidiousNodes(
            nodes: List<String>,
            query: String,
            format: String,
            page: Int,
        ): Pair<String, List<SearchVideoItem>>? {
            if (nodes.isEmpty()) return null
            val pool = Executors.newFixedThreadPool(nodes.size)
            return try {
                val ecs = ExecutorCompletionService<Pair<String, List<SearchVideoItem>>?>(pool)
                for (node in nodes) {
                    ecs.submit(Callable {
                        try {
                            val items = querySingleInvidious(node, query, format, page)
                            if (items.isNotEmpty()) node to items else null
                        } catch (_: Exception) {
                            null
                        }
                    })
                }
                val deadline = System.currentTimeMillis() + 6_500
                repeat(nodes.size) {
                    val rem = (deadline - System.currentTimeMillis()).coerceAtLeast(100)
                    val fut = ecs.poll(rem, TimeUnit.MILLISECONDS) ?: return@repeat
                    val res = try {
                        fut.get()
                    } catch (_: Exception) {
                        null
                    }
                    if (res != null && res.second.isNotEmpty()) {
                        return res
                    }
                }
                null
            } finally {
                pool.shutdownNow()
            }
        }

        private fun querySingleInvidious(
            baseUrl: String,
            query: String,
            format: String,
            page: Int,
        ): List<SearchVideoItem> {
            val encQ = URLEncoder.encode(if (format == "short") "$query #shorts" else query, "UTF-8")
            val sb = StringBuilder("$baseUrl/api/v1/search?q=$encQ&type=video&page=${page.coerceAtLeast(1)}")
            if (format == "live") sb.append("&features=live")
            else if (format == "short") sb.append("&duration=short")
            val res = httpGet(sb.toString(), connectTimeoutMs = 5_000, readTimeoutMs = 6_000)
            if (!res.optBoolean("ok", false)) return emptyList()
            val body = res.optString("body", "")
            return TuiCore.parseInvidiousSearchJson(body, baseUrl)
        }

        private fun queryDirectYouTubeInnertube(query: String, format: String): List<SearchVideoItem> {
            val q = if (format == "short") "$query #shorts" else query
            val client = JSONObject()
                .put("clientName", "WEB")
                .put("clientVersion", "2.20240726.00.00")
                .put("hl", "en")
                .put("gl", "US")
            val payload = JSONObject()
                .put("context", JSONObject().put("client", client))
                .put("query", q)
            when (format) {
                "video" -> payload.put("params", "EgIQAQ%3D%3D")
                "live" -> payload.put("params", "EgJAAQ%3D%3D")
                "short" -> payload.put("params", "EgIYAQ%3D%3D")
            }
            var conn: HttpURLConnection? = null
            return try {
                conn = (URL("https://www.youtube.com/youtubei/v1/search").openConnection() as HttpURLConnection).apply {
                    connectTimeout = 6_000
                    readTimeout = 8_000
                    requestMethod = "POST"
                    doOutput = true
                    setRequestProperty("Content-Type", "application/json")
                    setRequestProperty(
                        "User-Agent",
                        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
                    )
                }
                conn.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
                val code = conn.responseCode
                if (code !in 200..299) return emptyList()
                val body = conn.inputStream.bufferedReader().use { it.readText() }
                TuiCore.parseYouTubeInnertubeJson(body)
            } catch (_: Exception) {
                emptyList()
            } finally {
                conn?.disconnect()
            }
        }

        private fun resolveAndFetchChannelRss(rawInput: String): JSONObject {
            val cleaned = rawInput.trim()
            if (cleaned.isEmpty()) return JSONObject().put("ok", false).put("error", "Enter @handle or channel URL")
            var channelId: String? = Regex("""(UC[0-9A-Za-z_-]{20,24})""").find(cleaned)?.groupValues?.getOrNull(1)
            if (channelId == null) {
                val targetUrl = when {
                    cleaned.startsWith("http://") || cleaned.startsWith("https://") -> cleaned
                    cleaned.startsWith("@") -> "https://www.youtube.com/$cleaned"
                    else -> "https://www.youtube.com/@$cleaned"
                }
                if (!TuiCore.isAllowedHttpUrl(targetUrl)) {
                    return JSONObject().put("ok", false).put("error", "Invalid channel URL")
                }
                val page = httpGet(
                    targetUrl,
                    connectTimeoutMs = 5_000,
                    readTimeoutMs = 7_000,
                    userAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
                )
                val html = page.optString("body", "")
                channelId = Regex(""""externalId":"(UC[0-9A-Za-z_-]{20,24})"""").find(html)?.groupValues?.getOrNull(1)
                    ?: Regex("""channel/(UC[0-9A-Za-z_-]{20,24})""").find(html)?.groupValues?.getOrNull(1)
            }
            if (channelId == null) {
                return JSONObject().put("ok", false).put("error", "Could not resolve YouTube channel ID")
            }
            val rssUrl = "https://www.youtube.com/feeds/videos.xml?channel_id=$channelId"
            val rss = httpGet(rssUrl, 4_500, 6_000)
            if (!rss.optBoolean("ok", false)) {
                return JSONObject().put("ok", false).put("error", "Could not load channel RSS feed")
            }
            val items = TuiCore.parseYouTubeAtomFeed(rss.optString("body", ""))
            val title = items.firstOrNull()?.channelTitle ?: cleaned
            return JSONObject().apply {
                put("ok", true)
                put("channelId", channelId)
                put("channelTitle", title)
                put("videos", TuiCore.searchItemsToJsonArray(items))
            }
        }

        private fun httpGet(
            rawUrl: String,
            connectTimeoutMs: Int,
            readTimeoutMs: Int,
            userAgent: String = "OmniPulseAndroid/1.1.1",
            cookie: String? = null,
        ): JSONObject {
            val result = JSONObject()
            var conn: HttpURLConnection? = null
            return try {
                conn = (URL(rawUrl).openConnection() as HttpURLConnection).apply {
                    connectTimeout = connectTimeoutMs
                    readTimeout = readTimeoutMs
                    requestMethod = "GET"
                    setRequestProperty("User-Agent", userAgent)
                    setRequestProperty("Accept", "*/*")
                    if (cookie != null) setRequestProperty("Cookie", cookie)
                }
                val code = conn.responseCode
                val stream = if (code in 200..299) conn.inputStream else conn.errorStream
                val body = stream?.bufferedReader()?.use { it.readText() } ?: ""
                result.apply {
                    put("ok", code in 200..299)
                    put("status", code)
                    put("body", body)
                }
            } catch (e: Exception) {
                result.apply {
                    put("ok", false)
                    put("error", e.message ?: "Network error")
                }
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
                val dm = activity.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
                val req = DownloadManager.Request(Uri.parse(rawUrl)).apply {
                    setTitle(cleanName)
                    setDescription("OmniPulse Download")
                    setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                    try {
                        setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, cleanName)
                    } catch (_: SecurityException) {
                        setDestinationInExternalFilesDir(activity, Environment.DIRECTORY_DOWNLOADS, cleanName)
                    }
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
