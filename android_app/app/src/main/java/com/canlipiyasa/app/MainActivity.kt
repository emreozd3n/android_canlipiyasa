package com.canlipiyasa.app

import android.annotation.SuppressLint
import android.graphics.Color
import android.os.Bundle
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import java.io.ByteArrayInputStream

/**
 * CanlıPiyasa — %100 Reklamsız Native Android Uygulaması
 *
 * - Sanal HTTPS kaynağı (https://appassets.androidplatform.net/) üzerinden assets/public
 *   dosyalarını sunar; böylece /logo.png, fetch('/api/market'), fetch('/api/history') ve
 *   localStorage hiçbir file:// kısıtlamasına takılmadan birebir çalışır.
 * - Uygulama içi yerleşik MarketBotService (Kotlin) arka planda paralel olarak
 *   Yahoo Finance, Truncgil Serbest Piyasa ve Binance Top 50 API'lerini tarar.
 */
class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var marketBot: MarketBotService

    companion object {
        private const val VIRTUAL_HOST = "appassets.androidplatform.net"
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        window.statusBarColor = Color.parseColor("#0A0B0E")
        window.navigationBarColor = Color.parseColor("#12141A")

        marketBot = MarketBotService(applicationContext)
        marketBot.startPeriodicSync()

        webView = WebView(this)
        setContentView(webView)

        webView.setBackgroundColor(Color.parseColor("#0A0B0E"))
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            cacheMode = WebSettings.LOAD_DEFAULT
            allowFileAccess = true
            allowContentAccess = true
            mediaPlaybackRequiresUserGesture = false
        }

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                val uri = request?.url ?: return null
                if (uri.host != VIRTUAL_HOST) {
                    return super.shouldInterceptRequest(view, request)
                }

                val path = uri.path ?: "/"

                // 1. Cihaz içi yerleşik veri botu API uç noktaları
                if (path == "/api/market") {
                    val force = uri.getQueryParameter("force") == "1"
                    val jsonBytes = marketBot.getMarketJson(force).toByteArray(Charsets.UTF_8)
                    return WebResourceResponse(
                        "application/json",
                        "UTF-8",
                        200,
                        "OK",
                        mapOf(
                            "Access-Control-Allow-Origin" to "*",
                            "Cache-Control" to "no-store"
                        ),
                        ByteArrayInputStream(jsonBytes)
                    )
                }

                if (path == "/api/history") {
                    val id = uri.getQueryParameter("id") ?: "GRAM_ALTIN"
                    val jsonBytes = marketBot.getHistoryJson(id).toByteArray(Charsets.UTF_8)
                    return WebResourceResponse(
                        "application/json",
                        "UTF-8",
                        200,
                        "OK",
                        mapOf(
                            "Access-Control-Allow-Origin" to "*",
                            "Cache-Control" to "no-store"
                        ),
                        ByteArrayInputStream(jsonBytes)
                    )
                }

                if (path == "/api/calendar") {
                    val force = uri.getQueryParameter("force") == "1"
                    val jsonBytes = marketBot.getCalendarJson(force).toByteArray(Charsets.UTF_8)
                    return WebResourceResponse(
                        "application/json",
                        "UTF-8",
                        200,
                        "OK",
                        mapOf(
                            "Access-Control-Allow-Origin" to "*",
                            "Cache-Control" to "no-store"
                        ),
                        ByteArrayInputStream(jsonBytes)
                    )
                }

                // 2. Statik uygulama dosyaları (index.html, logo.png, manifest.json vb.)
                val assetRelPath = if (path == "/" || path.isEmpty()) "index.html" else path.trimStart('/')
                return try {
                    val stream = assets.open("public/$assetRelPath")
                    val mime = guessMimeType(assetRelPath)
                    val encoding = if (mime.startsWith("text/") || mime.contains("json") || mime.contains("javascript")) "UTF-8" else null
                    WebResourceResponse(mime, encoding, 200, "OK", emptyMap(), stream)
                } catch (_: Exception) {
                    WebResourceResponse(
                        "text/plain",
                        "UTF-8",
                        404,
                        "Not Found",
                        emptyMap(),
                        ByteArrayInputStream("Not Found".toByteArray(Charsets.UTF_8))
                    )
                }
            }
        }

        // Sanal HTTPS origin üzerinden native modda başlat
        webView.loadUrl("https://$VIRTUAL_HOST/index.html?native=1")

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                webView.evaluateJavascript(
                    "(function(){ const open = document.querySelector('.sheet-backdrop.open'); if(open){ closeAllSheets(); return true; } return false; })()"
                ) { result ->
                    if (result != "true") {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                    }
                }
            }
        })
    }

    private fun guessMimeType(path: String): String {
        val lower = path.lowercase()
        return when {
            lower.endsWith(".html") -> "text/html"
            lower.endsWith(".js") -> "application/javascript"
            lower.endsWith(".css") -> "text/css"
            lower.endsWith(".json") -> "application/json"
            lower.endsWith(".png") -> "image/png"
            lower.endsWith(".jpg") || lower.endsWith(".jpeg") -> "image/jpeg"
            lower.endsWith(".svg") -> "image/svg+xml"
            lower.endsWith(".ico") -> "image/x-icon"
            else -> "application/octet-stream"
        }
    }

    override fun onDestroy() {
        marketBot.stopPeriodicSync()
        super.onDestroy()
    }
}
