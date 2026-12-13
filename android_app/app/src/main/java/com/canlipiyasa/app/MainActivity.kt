package com.canlipiyasa.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import java.io.ByteArrayInputStream

/**
 * CanlıPiyasa v3 — %100 Reklamsız Native Android Uygulaması
 *
 * - Sanal HTTPS kaynağı (https://appassets.androidplatform.net/) üzerinden assets/public
 *   dosyalarını sunar.
 * - Uygulama içi Android Geri Tuşu yığını (önce açık modallar/alt sayfalar/sekmeler geri döner,
 *   ana ekranda 2 kez basılınca çıkar).
 * - Gerçek Android Bildirim Çubuğu fiyat alarmı bildirimi (<=, =, >=).
 */
class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var marketBot: MarketBotService
    private var lastBackPressMs: Long = 0L

    companion object {
        private const val VIRTUAL_HOST = "appassets.androidplatform.net"
        const val ALERT_CHANNEL_ID = "canlipiyasa_price_alerts"
        private const val REQ_POST_NOTIFICATIONS = 1001
    }

    inner class AndroidBridge {
        @JavascriptInterface
        fun syncAlerts(alertsJson: String) {
            marketBot.syncAlertsFromJson(alertsJson)
        }

        @JavascriptInterface
        fun showAlertNotification(title: String, body: String, notifId: Int) {
            sendPriceAlertNotification(applicationContext, title, body, notifId)
        }

        @JavascriptInterface
        fun requestNotificationPermission() {
            runOnUiThread {
                ensureNotificationPermission()
            }
        }

        @JavascriptInterface
        fun showToast(msg: String) {
            runOnUiThread {
                Toast.makeText(this@MainActivity, msg, Toast.LENGTH_SHORT).show()
            }
        }
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                ALERT_CHANNEL_ID,
                "Fiyat Alarmları",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Hedef fiyata ulaşan enstrümanlar için anlık bildirimler"
                enableVibration(true)
            }
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.createNotificationChannel(channel)
        }
    }

    private fun ensureNotificationPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) {
                ActivityCompat.requestPermissions(
                    this,
                    arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                    REQ_POST_NOTIFICATIONS
                )
            }
        }
    }

    private fun sendPriceAlertNotification(ctx: Context, title: String, body: String, notifId: Int) {
        try {
            val launchIntent = Intent(ctx, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
            }
            val pendingFlags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            } else {
                PendingIntent.FLAG_UPDATE_CURRENT
            }
            val pendingIntent = PendingIntent.getActivity(ctx, notifId, launchIntent, pendingFlags)

            val notif = NotificationCompat.Builder(ctx, ALERT_CHANNEL_ID)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(NotificationCompat.BigTextStyle().bigText(body))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setDefaults(NotificationCompat.DEFAULT_ALL)
                .setAutoCancel(true)
                .setContentIntent(pendingIntent)
                .build()

            val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.notify(notifId, notif)
        } catch (_: Exception) {}
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        window.statusBarColor = Color.parseColor("#0A0B0E")
        window.navigationBarColor = Color.parseColor("#12141A")

        createNotificationChannel()
        ensureNotificationPermission()

        marketBot = MarketBotService(applicationContext)
        marketBot.onAlertTriggered = { title, body, notifId ->
            sendPriceAlertNotification(applicationContext, title, body, notifId)
        }
        marketBot.startPeriodicSync()

        webView = WebView(this)
        setContentView(webView)

        webView.setBackgroundColor(Color.parseColor("#0A0B0E"))
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            cacheMode = WebSettings.LOAD_DEFAULT
            allowFileAccess = false
            allowContentAccess = false
            mediaPlaybackRequiresUserGesture = false
        }

        webView.addJavascriptInterface(AndroidBridge(), "AndroidBridge")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val host = request?.url?.host ?: return true
                // AndroidBridge güvenliği: WebView içinde yalnızca sanal uygulama origin'ine izin ver
                return host != VIRTUAL_HOST
            }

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
                    val slim = uri.getQueryParameter("slim") == "1"
                    val jsonBytes = marketBot.getMarketJson(force, slim).toByteArray(Charsets.UTF_8)
                    return WebResourceResponse(
                        "application/json",
                        "UTF-8",
                        200,
                        "OK",
                        mapOf(
                            "Access-Control-Allow-Origin" to "https://$VIRTUAL_HOST",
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

                // 2. Statik uygulama dosyaları (Path Traversal korumalı)
                val assetRelPath = if (path == "/" || path.isEmpty()) "index.html" else path.trimStart('/')
                if (assetRelPath.contains("..") || assetRelPath.contains("\\") || assetRelPath.startsWith("/")) {
                    return WebResourceResponse(
                        "text/plain",
                        "UTF-8",
                        403,
                        "Forbidden",
                        emptyMap(),
                        ByteArrayInputStream("Forbidden".toByteArray(Charsets.UTF_8))
                    )
                }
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
                    "(function(){ return (typeof window.__handleAndroidBack === 'function') ? window.__handleAndroidBack() : false; })()"
                ) { result ->
                    if (result != "true") {
                        val now = System.currentTimeMillis()
                        if (now - lastBackPressMs < 2000L) {
                            finish()
                        } else {
                            lastBackPressMs = now
                            Toast.makeText(
                                this@MainActivity,
                                "Çıkmak için tekrar geri tuşuna basın",
                                Toast.LENGTH_SHORT
                            ).show()
                        }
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
