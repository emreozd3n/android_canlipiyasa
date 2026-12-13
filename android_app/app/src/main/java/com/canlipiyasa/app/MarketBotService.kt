package com.canlipiyasa.app

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.Callable
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.Future
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.regex.Pattern
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin

/**
 * CanlıPiyasa Native Android Yerleşik Veri Toplayıcı Botu (Kotlin)
 *
 * Yeni Çoklu Kaynak Öncelik Sırası (Binance IP Engeli Yoktur):
 * 1. Doviz.com Canlı Akış (Gram Altın, Ons, USD, EUR, GBP, BIST100, Gram Gümüş, Brent)
 * 2. TradingView Global Scanner (Google Finance ile birebir FX_IDC dövizler, TVC Spot Metaller, Endeksler, Top 50 Kripto)
 * 3. CoinMarketCap + OKX Spot (Kripto 3 katmanlı yedeklilik — kriptolarda asla '--' görünmez)
 * 4. Truncgil Serbest Piyasa (Sarrafiye altınlar ve diğer TL dövizler)
 * 5. Yahoo Finance (Yalnızca TradingView'da olmayan birkaç endeks ve tarihsel grafikler)
 */
class MarketBotService(private val context: Context) {

    private val catalogArray: JSONArray
    private val catalogList = ArrayList<JSONObject>()
    private val quotesMap = ConcurrentHashMap<String, JSONObject>()
    private val historyCache = ConcurrentHashMap<String, Pair<Long, JSONObject>>()

    private val scheduler: ScheduledExecutorService = Executors.newSingleThreadScheduledExecutor()
    private val networkPool: ExecutorService = Executors.newFixedThreadPool(10)
    private val firstSyncLatch = CountDownLatch(1)
    private val isSyncing = AtomicBoolean(false)

    @Volatile private var fetchCount = 0
    @Volatile private var lastFetchTimeIso: String = ""
    @Volatile private var tradingViewOk = false
    @Volatile private var dovizComOk = false
    @Volatile private var cmcOk = false
    @Volatile private var okxOk = false
    @Volatile private var truncgilOk = false
    @Volatile private var yahooOk = false
    @Volatile private var cachedFullMarketJson: String = ""
    @Volatile private var cachedSlimMarketJson: String = ""

    // v3: Fiyat Alarmı Motoru (Android Bildirim Çubuğu Desteği)
    var onAlertTriggered: ((title: String, body: String, notifId: Int) -> Unit)? = null
    private val alertLock = Any()
    private var activeAlerts = ArrayList<JSONObject>()
    private val triggeredAlertIds = ArrayList<String>()

    init {
        loadSavedAlerts()
        val rawCatalog = context.assets.open("catalog.json").bufferedReader().use { it.readText() }
        catalogArray = JSONArray(rawCatalog)

        for (i in 0 until catalogArray.length()) {
            val item = catalogArray.getJSONObject(i)
            catalogList.add(item)
            val id = item.getString("id")
            val copy = JSONObject(item.toString())
            copy.put("price", 0.0)
            copy.put("buyPrice", 0.0)
            copy.put("sellPrice", 0.0)
            copy.put("prevClose", 0.0)
            copy.put("change", 0.0)
            copy.put("changePercent", 0.0)
            copy.put("dayHigh", 0.0)
            copy.put("dayLow", 0.0)
            copy.put("sparkline", JSONArray())
            quotesMap[id] = copy
        }
    }

    fun startPeriodicSync() {
        scheduler.scheduleWithFixedDelay({
            try {
                syncAllSources()
                firstSyncLatch.countDown()
            } catch (_: Exception) {
                firstSyncLatch.countDown()
            }
        }, 0, 6, TimeUnit.SECONDS)
    }

    fun stopPeriodicSync() {
        scheduler.shutdownNow()
        networkPool.shutdownNow()
    }

    fun getMarketJson(force: Boolean, slim: Boolean = false): String {
        if (fetchCount == 0) {
            try {
                firstSyncLatch.await(4500, TimeUnit.MILLISECONDS)
            } catch (_: Exception) {}
        } else if (force) {
            try {
                syncAllSources()
            } catch (_: Exception) {}
        }

        val cached = if (slim) cachedSlimMarketJson else cachedFullMarketJson
        if (cached.isNotEmpty()) {
            return cached
        }
        return buildMarketJsonSnapshot(includeCatalog = !slim)
    }

    private fun buildMarketJsonSnapshot(includeCatalog: Boolean): String {
        val root = JSONObject()
        root.put("ok", true)
        root.put("serverTime", nowIsoString())
        root.put("botStatus", "ACTIVE")
        root.put("lastFetchTime", lastFetchTimeIso)
        root.put("fetchCount", fetchCount)

        val sources = JSONObject()
        sources.put("tradingview", JSONObject().put("ok", tradingViewOk).put("lastSync", lastFetchTimeIso))
        sources.put("dovizcom", JSONObject().put("ok", dovizComOk).put("lastSync", lastFetchTimeIso))
        sources.put("cmc", JSONObject().put("ok", cmcOk).put("lastSync", lastFetchTimeIso))
        sources.put("okx", JSONObject().put("ok", okxOk).put("lastSync", lastFetchTimeIso))
        sources.put("truncgil", JSONObject().put("ok", truncgilOk).put("lastSync", lastFetchTimeIso))
        sources.put("yahoo", JSONObject().put("ok", yahooOk).put("lastSync", lastFetchTimeIso))
        root.put("sources", sources)

        if (includeCatalog) {
            root.put("catalog", catalogArray)
        }

        val quotesObj = JSONObject()
        for ((k, v) in quotesMap) {
            quotesObj.put(k, v)
        }
        root.put("quotes", quotesObj)

        synchronized(alertLock) {
            val trigArr = JSONArray()
            for (tid in triggeredAlertIds) trigArr.put(tid)
            root.put("triggeredAlertIds", trigArr)
        }
        return root.toString()
    }

    private fun refreshCachedMarketPayloads() {
        cachedFullMarketJson = buildMarketJsonSnapshot(includeCatalog = true)
        cachedSlimMarketJson = buildMarketJsonSnapshot(includeCatalog = false)
    }

    fun syncAlertsFromJson(alertsJson: String) {
        synchronized(alertLock) {
            try {
                val arr = JSONArray(alertsJson)
                val list = ArrayList<JSONObject>()
                for (i in 0 until arr.length()) {
                    list.add(arr.getJSONObject(i))
                }
                activeAlerts = list
                context.getSharedPreferences("canlipiyasa_alerts_prefs", Context.MODE_PRIVATE)
                    .edit()
                    .putString("alerts_json", alertsJson)
                    .apply()
            } catch (_: Exception) {}
        }
    }

    private fun loadSavedAlerts() {
        synchronized(alertLock) {
            try {
                val raw = context.getSharedPreferences("canlipiyasa_alerts_prefs", Context.MODE_PRIVATE)
                    .getString("alerts_json", "[]") ?: "[]"
                val arr = JSONArray(raw)
                val list = ArrayList<JSONObject>()
                for (i in 0 until arr.length()) {
                    list.add(arr.getJSONObject(i))
                }
                activeAlerts = list
            } catch (_: Exception) {}
        }
    }

    private fun checkPriceAlerts() {
        val toFire = ArrayList<Triple<String, String, Int>>()
        synchronized(alertLock) {
            var changed = false
            for (a in activeAlerts) {
                val enabled = a.optBoolean("enabled", true)
                val triggered = a.optBoolean("triggered", false)
                if (!enabled || triggered) continue

                val instId = a.optString("instrumentId", "")
                val quote = quotesMap[instId] ?: continue
                val cur = quote.optDouble("price", 0.0)
                if (cur <= 0.0) continue

                val target = a.optDouble("target", 0.0)
                if (target <= 0.0) continue
                val op = a.optString("op", ">=")
                val decimals = a.optInt("decimals", 2)
                val prev = a.optDouble("lastPrice", cur).let { if (it > 0.0) it else cur }

                val hit = when (op) {
                    "<=" -> cur <= target
                    ">=" -> cur >= target
                    "=" -> {
                        val tol = max(10.0.pow(-decimals.toDouble()) * 0.5, target * 0.0002)
                        val exact = abs(cur - target) <= tol
                        val crossed = (prev < target && cur >= target) || (prev > target && cur <= target)
                        exact || crossed
                    }
                    else -> false
                }

                a.put("lastPrice", cur)
                if (hit) {
                    a.put("triggered", true)
                    a.put("enabled", false)
                    changed = true
                    val alertId = a.optString("id", "")
                    if (alertId.isNotEmpty() && !triggeredAlertIds.contains(alertId)) {
                        if (triggeredAlertIds.size >= 100) triggeredAlertIds.removeAt(0)
                        triggeredAlertIds.add(alertId)
                    }
                    val name = a.optString("name", instId)
                    val unit = a.optString("unit", "")
                    val opSym = when (op) { "<=" -> "≤"; ">=" -> "≥"; else -> "=" }
                    val fmtStr = "%.${decimals}f"
                    val curStr = String.format(Locale("tr", "TR"), fmtStr, cur) + (if (unit.isNotEmpty()) " $unit" else "")
                    val tgtStr = String.format(Locale("tr", "TR"), fmtStr, target) + (if (unit.isNotEmpty()) " $unit" else "")
                    val title = "🔔 Fiyat Alarmı: $name"
                    val body = "$name hedefe ulaştı ($opSym $tgtStr). Güncel fiyat: $curStr"
                    toFire.add(Triple(title, body, (alertId.hashCode() and 0x7FFFFFFF)))
                }
            }
            if (changed) {
                val arr = JSONArray()
                for (a in activeAlerts) arr.put(a)
                context.getSharedPreferences("canlipiyasa_alerts_prefs", Context.MODE_PRIVATE)
                    .edit()
                    .putString("alerts_json", arr.toString())
                    .apply()
            }
        }
        for ((t, b, nid) in toFire) {
            try {
                onAlertTriggered?.invoke(t, b, nid)
            } catch (_: Exception) {}
        }
    }

    fun getHistoryJson(id: String): String {
        val root = JSONObject()
        val quote = quotesMap[id]
        if (quote == null) {
            root.put("ok", false)
            root.put("error", "Geçersiz ID")
            return root.toString()
        }

        val cached = historyCache[id]
        val now = System.currentTimeMillis()
        if (cached != null && (now - cached.first) < 5 * 60 * 1000L) {
            root.put("ok", true)
            root.put("id", id)
            root.put("ranges", cached.second)
            return root.toString()
        }

        return try {
            val ranges = buildHistoryForInstrument(quote)
            if (historyCache.size > 45) {
                historyCache.clear()
            }
            historyCache[id] = Pair(now, ranges)
            root.put("ok", true)
            root.put("id", id)
            root.put("ranges", ranges)
            root.toString()
        } catch (e: Exception) {
            root.put("ok", false)
            root.put("error", e.message ?: "History error")
            root.toString()
        }
    }

    @Volatile private var calendarCacheAt = 0L
    @Volatile private var calendarCacheEvents = JSONArray()
    private val trTitleCache = ConcurrentHashMap<String, String>()

    private fun polishTurkishFinanceTitle(str: String): String {
        return str
            .replace(Regex("\\bMoM\\b"), "(Aylık)")
            .replace(Regex("\\bYoY\\b"), "(Yıllık)")
            .replace(Regex("\\bQoQ\\b"), "(Çeyreklik)")
            .replace(Regex("\\bNSA\\b"), "(Mev. Arındırılmamış)")
            .replace(Regex("\\bSA\\b"), "(Mev. Arındırılmış)")
            .replace(Regex("\\bCPI\\b"), "TÜFE")
            .replace(Regex("\\bPPI\\b"), "ÜFE")
            .replace(Regex("\\bGDP\\b"), "GSYH")
            .replace(Regex("Endüstriyel Üretim", RegexOption.IGNORE_CASE), "Sanayi Üretimi")
            .replace(Regex("Müzayedesi", RegexOption.IGNORE_CASE), "İhalesi")
            .replace(Regex("Geç Likidite Pencere Oranı", RegexOption.IGNORE_CASE), "Geç Likidite Penceresi Faiz Oranı")
            .replace(Regex("\\(\\s*\\(([^)]+)\\)\\s*\\)"), "($1)")
            .replace(Regex("\\s+"), " ")
            .trim()
    }

    private fun batchTranslateTitlesToTr(titles: List<String>) {
        val unique = titles.distinct().filter { it.isNotEmpty() && !trTitleCache.containsKey(it) }
        if (unique.isEmpty()) return

        val chunks = unique.chunked(35)
        val futures = chunks.map { chunk ->
            networkPool.submit {
                try {
                    val joined = chunk.joinToString("\n")
                    val url = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=tr&dt=t&q=${URLEncoder.encode(joined, "UTF-8")}"
                    val raw = httpGet(url)
                    val arr = JSONArray(raw).optJSONArray(0) ?: return@submit
                    val sb = StringBuilder()
                    for (i in 0 until arr.length()) {
                        val part = arr.optJSONArray(i)?.optString(0, "") ?: ""
                        sb.append(part)
                    }
                    val lines = sb.toString().split("\n")
                    if (lines.size == chunk.size) {
                        for (i in chunk.indices) {
                            val polished = polishTurkishFinanceTitle(lines[i])
                            if (polished.isNotEmpty()) {
                                if (trTitleCache.size > 1500) trTitleCache.clear()
                                trTitleCache[chunk[i]] = polished
                            }
                        }
                    }
                } catch (_: Exception) {}
            }
        }
        for (f in futures) {
            try { f.get(7, TimeUnit.SECONDS) } catch (_: Exception) {}
        }
    }

    fun getCalendarJson(force: Boolean): String {
        val now = System.currentTimeMillis()
        if (!force && calendarCacheEvents.length() > 0 && (now - calendarCacheAt) < 3 * 60 * 1000L) {
            return JSONObject().apply {
                put("ok", true)
                put("updatedAt", nowIsoString())
                put("events", calendarCacheEvents)
            }.toString()
        }

        return try {
            val sdfUtc = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US)
            sdfUtc.timeZone = TimeZone.getTimeZone("UTC")
            val fromStr = URLEncoder.encode(sdfUtc.format(Date(now - 7L * 86400000L)), "UTF-8")
            val toStr = URLEncoder.encode(sdfUtc.format(Date(now + 21L * 86400000L)), "UTF-8")
            val tvUrl = "https://economic-calendar.tradingview.com/events?from=$fromStr&to=$toStr&countries=TR,US,EU,DE,GB,FR,IT,ES,CH,JP,CN,CA,AU,KR,IN,BR,RU,MX,ZA,SA,SE,NO,ID,AR"

            val tvFuture = networkPool.submit(Callable<JSONArray> {
                val url = URL(tvUrl)
                val conn = url.openConnection() as HttpURLConnection
                try {
                    conn.requestMethod = "GET"
                    conn.connectTimeout = 7000
                    conn.readTimeout = 7000
                    conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36")
                    conn.setRequestProperty("Origin", "https://www.tradingview.com")
                    conn.setRequestProperty("Referer", "https://www.tradingview.com/")
                    if (conn.responseCode !in 200..299) throw RuntimeException("HTTP ${conn.responseCode}")
                    val raw = BufferedReader(InputStreamReader(conn.inputStream, Charsets.UTF_8)).use { it.readText() }
                    JSONObject(raw).optJSONArray("result") ?: JSONArray()
                } finally {
                    conn.disconnect()
                }
            })

            val dovizFuture = networkPool.submit(Callable<Map<String, List<Triple<String, Double, Double>>>> {
                try {
                    parseDovizTitlesLookup(httpGet("https://www.doviz.com/ekonomik-takvim?_t=$now"))
                } catch (_: Exception) {
                    emptyMap()
                }
            })

            val rawTv = try { tvFuture.get(8, TimeUnit.SECONDS) } catch (_: Exception) { JSONArray() }
            val dovizLookup = try { dovizFuture.get(8, TimeUnit.SECONDS) } catch (_: Exception) { emptyMap() }

            val countryNamesTr = mapOf(
                "TR" to "Türkiye", "US" to "ABD", "EU" to "Euro Bölgesi", "DE" to "Almanya",
                "GB" to "İngiltere", "FR" to "Fransa", "IT" to "İtalya", "ES" to "İspanya",
                "CH" to "İsviçre", "JP" to "Japonya", "CN" to "Çin", "CA" to "Kanada",
                "AU" to "Avustralya", "KR" to "Güney Kore", "IN" to "Hindistan", "BR" to "Brezilya",
                "RU" to "Rusya", "MX" to "Meksika", "ZA" to "Güney Afrika", "SA" to "Suudi Arabistan",
                "SE" to "İsveç", "NO" to "Norveç", "ID" to "Endonezya", "AR" to "Arjantin"
            )

            val isoParse = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.US)
            isoParse.timeZone = TimeZone.getTimeZone("UTC")
            val trDateFmt = SimpleDateFormat("yyyy-MM-dd", Locale.US)
            trDateFmt.timeZone = TimeZone.getTimeZone("GMT+03:00")
            val trTimeFmt = SimpleDateFormat("HH:mm", Locale.US)
            trTimeFmt.timeZone = TimeZone.getTimeZone("GMT+03:00")

            val pendingToTranslate = ArrayList<String>()
            val prelim = ArrayList<JSONObject>()

            for (i in 0 until rawTv.length()) {
                val e = rawTv.getJSONObject(i)
                val dateStr = e.optString("date", "")
                val rawTitle = e.optString("title", "")
                val country = e.optString("country", "")
                if (dateStr.isEmpty() || rawTitle.isEmpty() || country.isEmpty()) continue

                val parsedDate = try { isoParse.parse(dateStr.take(19)) } catch (_: Exception) { null } ?: continue
                val dateKey = trDateFmt.format(parsedDate)
                val timeStr = trTimeFmt.format(parsedDate)

                val rawImp = e.optInt("importance", 0)
                val imp = when {
                    rawImp >= 1 -> 3
                    rawImp == 0 -> 2
                    else -> 1
                }

                val unit = e.optString("unit", "")
                val scale = e.optString("scale", "")
                val actNum = if (e.isNull("actual")) Double.NaN else e.optDouble("actual", Double.NaN)
                val fcNum = if (e.isNull("forecast")) Double.NaN else e.optDouble("forecast", Double.NaN)
                val prevNum = if (e.isNull("previous")) Double.NaN else e.optDouble("previous", Double.NaN)

                val cleanRaw = rawTitle.replace(Regex("^United States-EIA OIL STOCKS-", RegexOption.IGNORE_CASE), "").replace(Regex("\\*+$"), "").trim()
                var trTitle = exactTitleTr(cleanRaw) ?: ""
                if (trTitle.isEmpty()) {
                    val cands = dovizLookup["$dateKey|$timeStr|$country"]
                    if (!cands.isNullOrEmpty()) {
                        if (cands.size == 1) {
                            trTitle = cands[0].first
                        } else {
                            val matched = cands.find { c ->
                                (!actNum.isNaN() && !c.second.isNaN() && kotlin.math.abs(c.second - actNum) < 0.02) ||
                                (!prevNum.isNaN() && !c.third.isNaN() && kotlin.math.abs(c.third - prevNum) < 0.02)
                            }
                            if (matched != null) trTitle = matched.first
                        }
                    }
                }
                if (trTitle.isEmpty()) {
                    val cachedTr = trTitleCache[cleanRaw]
                    if (cachedTr != null) {
                        trTitle = cachedTr
                    } else {
                        pendingToTranslate.add(cleanRaw)
                    }
                }

                prelim.add(JSONObject().apply {
                    put("id", e.optString("id", "$dateKey|$timeStr|$country|$i"))
                    put("dateKey", dateKey)
                    put("date", dateStr)
                    put("time", timeStr)
                    put("country", country)
                    put("countryName", countryNamesTr[country] ?: country)
                    put("importance", imp)
                    put("_cleanRaw", cleanRaw)
                    put("_trTitle", trTitle)
                    put("actual", formatCalNumTr(actNum, unit, scale))
                    put("forecast", formatCalNumTr(fcNum, unit, scale))
                    put("previous", formatCalNumTr(prevNum, unit, scale))
                })
            }

            if (pendingToTranslate.isNotEmpty()) {
                batchTranslateTitlesToTr(pendingToTranslate)
            }

            val list = ArrayList<JSONObject>()
            for (obj in prelim) {
                val cleanRaw = obj.optString("_cleanRaw", "")
                val matchedTr = obj.optString("_trTitle", "")
                val finalTitle = polishTurkishFinanceTitle(
                    matchedTr.ifEmpty { trTitleCache[cleanRaw] ?: translateEventTitleToTr(cleanRaw) }
                )
                obj.remove("_cleanRaw")
                obj.remove("_trTitle")
                obj.put("title", finalTitle)
                list.add(obj)
            }

            list.sortBy { it.optString("date", "") }
            val outArr = JSONArray()
            for (obj in list) outArr.put(obj)
            if (outArr.length() > 0) {
                calendarCacheEvents = outArr
                calendarCacheAt = now
            }

            JSONObject().apply {
                put("ok", true)
                put("updatedAt", nowIsoString())
                put("events", calendarCacheEvents)
            }.toString()
        } catch (e: Exception) {
            JSONObject().apply {
                put("ok", calendarCacheEvents.length() > 0)
                put("error", e.message ?: "Calendar error")
                put("events", calendarCacheEvents)
            }.toString()
        }
    }

    private fun formatCalNumTr(num: Double, unit: String, scale: String): String {
        if (num.isNaN()) return ""
        val absNum = kotlin.math.abs(num)
        val sign = if (num < 0) "-" else ""
        val nf = java.text.NumberFormat.getNumberInstance(Locale("tr", "TR"))
        nf.maximumFractionDigits = if (absNum >= 100) 1 else if (absNum >= 10) 2 else 3
        nf.minimumFractionDigits = if (unit == "%" && absNum % 1.0 == 0.0) 1 else 0
        val formatted = nf.format(absNum)
        val sc = if (scale.isNotEmpty() && scale != "null") scale else ""
        if (unit == "%") return "$sign%$formatted"
        val suffix = sc.ifEmpty { if (unit.isNotEmpty() && unit != "null") unit else "" }
        return "$sign$formatted$suffix"
    }

    private fun exactTitleTr(t: String): String? {
        return when (t.trim()) {
            "Interest Rate", "Interest Rate Decision" -> "Faiz Oranı Kararı"
            "Fed Interest Rate Decision" -> "Fed Faiz Oranı Kararı"
            "ECB Interest Rate Decision" -> "ECB Faiz Oranı Kararı"
            "BOE Interest Rate Decision" -> "BoE Faiz Oranı Kararı"
            "Interest Rate on Reserve Balances" -> "Rezerv Bakiyeleri Faiz Oranı"
            "Interest Rate Projection - 1st Yr" -> "Faiz Oranı Tahmini - 1. Yıl"
            "Interest Rate Projection - 2nd Yr" -> "Faiz Oranı Tahmini - 2. Yıl"
            "Interest Rate Projection - 3rd Yr" -> "Faiz Oranı Tahmini - 3. Yıl"
            "Interest Rate Projection - Longer" -> "Faiz Oranı Tahmini - Uzun Vadeli"
            "Interest Rate Projection - Current" -> "Faiz Oranı Tahmini - Güncel"
            "FOMC Statement" -> "FOMC Açıklaması"
            "FOMC Press Conference" -> "FOMC Basın Toplantısı"
            "Existing Home Sales" -> "İkinci El Konut Satışları"
            "Existing Home Sales MoM" -> "İkinci El Konut Satışları (Aylık)"
            "New Home Sales" -> "Yeni Konut Satışları"
            "API Crude Oil Stock Change" -> "API Haftalık Ham Petrol Stokları"
            "EIA Crude Oil Stocks Change" -> "EIA Ham Petrol Stokları"
            "EIA Cushing Crude Oil Stocks Change" -> "EIA Cushing Ham Petrol Stokları"
            "Initial Jobless Claims" -> "İşsizlik Haklarından Yararlanma Başvuruları"
            "Non Farm Payrolls" -> "Tarım Dışı İstihdam"
            "Unemployment Rate" -> "İşsizlik Oranı"
            "Inflation Rate YoY" -> "Enflasyon Oranı (TÜFE - Yıllık)"
            "Inflation Rate MoM" -> "Enflasyon Oranı (TÜFE - Aylık)"
            "Core Inflation Rate YoY" -> "Çekirdek Enflasyon (Yıllık)"
            "Core Inflation Rate MoM" -> "Çekirdek Enflasyon (Aylık)"
            "Retail Sales MoM" -> "Perakende Satışlar (Aylık)"
            "Industrial Production YoY" -> "Sanayi Üretimi (Yıllık)"
            "Industrial Production MoM" -> "Sanayi Üretimi (Aylık)"
            "Trade Balance", "Balance of Trade" -> "Dış Ticaret Dengesi"
            "Current Account" -> "Cari İşlemler Dengesi"
            else -> null
        }
    }

    private fun translateEventTitleToTr(raw: String): String {
        var t = raw.replace(Regex("^United States-EIA OIL STOCKS-", RegexOption.IGNORE_CASE), "").replace(Regex("\\*+$"), "").trim()
        val reps = listOf(
            Pair("\\bMoM\\b", "(Aylık)"),
            Pair("\\bYoY\\b", "(Yıllık)"),
            Pair("\\bQoQ\\b", "(Çeyreklik)"),
            Pair("(?i)\\bInterest Rate\\b", "Faiz Oranı"),
            Pair("(?i)\\bInflation Rate\\b", "Enflasyon Oranı (TÜFE)"),
            Pair("(?i)\\bUnemployment Rate\\b", "İşsizlik Oranı"),
            Pair("(?i)\\bIndustrial Production\\b", "Sanayi Üretimi"),
            Pair("(?i)\\bRetail Sales\\b", "Perakende Satışlar"),
            Pair("(?i)\\bTrade Balance\\b", "Dış Ticaret Dengesi"),
            Pair("(?i)\\bCurrent Account\\b", "Cari İşlemler Dengesi"),
            Pair("(?i)\\bConsumer Confidence\\b", "Tüketici Güveni"),
            Pair("(?i)\\bManufacturing PMI\\b", "İmalat PMI"),
            Pair("(?i)\\bServices PMI\\b", "Hizmet PMI"),
            Pair("\\bGDP\\b", "GSYH"),
            Pair("\\bCPI\\b", "TÜFE"),
            Pair("\\bPPI\\b", "ÜFE"),
            Pair("(?i)\\bCrude Oil\\b", "Ham Petrol"),
            Pair("(?i)\\bGasoline\\b", "Benzin"),
            Pair("(?i)\\bStocks Change\\b", "Stok Değişimi"),
            Pair("(?i)\\bInventories\\b", "Stokları"),
            Pair("(?i)\\bBond Auction\\b", "Tahvil İhalesi"),
            Pair("(?i)\\bBill Auction\\b", "Bono İhalesi"),
            Pair("(?i)\\bIndex\\b", "Endeksi"),
            Pair("(?i)\\bRate\\b", "Oranı")
        )
        for ((pat, rep) in reps) {
            t = t.replace(Regex(pat), rep)
        }
        return t.replace(Regex("\\s+"), " ").trim()
    }

    private fun decodeHtml(str: String): String {
        return str
            .replace(Regex("<[^>]+>"), "")
            .replace("&amp;", "&")
            .replace("&quot;", "\"")
            .replace("&#39;", "'")
            .replace("&lt;", "<")
            .replace("&gt;", ">")
            .replace("&nbsp;", " ")
            .replace(Regex("\\s+"), " ")
            .trim()
    }

    private fun parseDovizTitlesLookup(html: String): Map<String, List<Triple<String, Double, Double>>> {
        val months = mapOf(
            "Ocak" to 1, "Şubat" to 2, "Mart" to 3, "Nisan" to 4, "Mayıs" to 5, "Haziran" to 6,
            "Temmuz" to 7, "Ağustos" to 8, "Eylül" to 9, "Ekim" to 10, "Kasım" to 11, "Aralık" to 12
        )
        val datePat = Pattern.compile("<div class=\"text-center mt-8 mb-8 text-bold\">([^<]+)</div>")
        val dateMatcher = datePat.matcher(html)
        val sections = ArrayList<Pair<String, Int>>()
        while (dateMatcher.find()) {
            sections.add(Pair(dateMatcher.group(1)?.trim() ?: "", dateMatcher.end()))
        }
        val trPat = Pattern.compile("<tr[^>]*>([\\s\\S]*?)</tr>")
        val timePat = Pattern.compile("<td class=\"time\">([^<]*)</td>")
        val regionPat = Pattern.compile("country_flags/([a-z]+)\\.png\"[^>]*>([^<]+)</td>")
        val tdPat = Pattern.compile("<td[^>]*>([\\s\\S]*?)</td>")
        val dmPat = Pattern.compile("(\\d{1,2})\\s+([A-Za-zÇĞİÖŞÜçğıöşü]+)\\s+(\\d{4})")

        val map = HashMap<String, MutableList<Triple<String, Double, Double>>>()
        for (s in sections.indices) {
            val (dateText, startIdx) = sections[s]
            val endIdx = if (s + 1 < sections.size) sections[s + 1].second else html.length
            val chunk = html.substring(startIdx, endIdx)
            val dm = dmPat.matcher(dateText)
            if (!dm.find()) continue
            val day = dm.group(1)?.toIntOrNull() ?: continue
            val monthNum = months[dm.group(2) ?: ""] ?: continue
            val year = dm.group(3)?.toIntOrNull() ?: continue
            val dateKey = String.format(Locale.US, "%04d-%02d-%02d", year, monthNum, day)

            val trM = trPat.matcher(chunk)
            while (trM.find()) {
                val tr = trM.group(1) ?: continue
                val tM = timePat.matcher(tr)
                val rM = regionPat.matcher(tr)
                if (!tM.find() || !rM.find()) continue
                val timeStr = (tM.group(1) ?: "00:00").trim().ifEmpty { "00:00" }
                val countryCode = (rM.group(1) ?: "").trim().uppercase(Locale.US)
                val tds = ArrayList<String>()
                val tdM = tdPat.matcher(tr)
                while (tdM.find()) tds.add(decodeHtml(tdM.group(1) ?: ""))
                if (tds.size < 7 || tds[3].isEmpty()) continue
                val key = "$dateKey|$timeStr|$countryCode"
                val list = map.getOrPut(key) { ArrayList() }
                list.add(Triple(tds[3], parseTurkishNumber(tds[4]), parseTurkishNumber(tds[6])))
            }
        }
        return map
    }

    private fun <T> awaitFutureSafely(future: Future<T>, timeoutSec: Long, fallback: T): T {
        return try {
            future.get(timeoutSec, TimeUnit.SECONDS)
        } catch (_: Exception) {
            try { future.cancel(true) } catch (_: Exception) {}
            fallback
        }
    }

    private fun awaitVoidFuture(future: Future<*>, timeoutSec: Long) {
        try {
            future.get(timeoutSec, TimeUnit.SECONDS)
        } catch (_: Exception) {
            try { future.cancel(true) } catch (_: Exception) {}
        }
    }

    private fun syncAllSources() {
        if (!isSyncing.compareAndSet(false, true)) return
        try {
            syncAllSourcesInternal()
        } finally {
            isSyncing.set(false)
        }
    }

    private fun syncAllSourcesInternal() {
        val nowIso = nowIsoString()

        // 1. TradingView Global Scanner (tek POST ile ~115 enstrüman)
        val tvFuture = networkPool.submit(Callable<Map<String, JSONObject>> {
            try {
                val res = fetchTradingViewBatch()
                if (res.isNotEmpty()) tradingViewOk = true
                res
            } catch (_: Exception) {
                emptyMap()
            }
        })

        // 2. Doviz.com (altin.doviz.com + kur.doviz.com) canlı TR altın/gümüş & 37 döviz referansları
        val dovizFuture = networkPool.submit(Callable<Map<String, JSONObject>> {
            try {
                val res = fetchDovizComLive()
                if (res.isNotEmpty()) dovizComOk = true
                res
            } catch (_: Exception) {
                emptyMap()
            }
        })

        // 3. CoinMarketCap Top 120 (Kripto Yedek #1)
        val cmcFuture = networkPool.submit(Callable<Map<String, Pair<Double, Double>>> {
            try {
                val res = fetchCoinMarketCapTop100()
                if (res.isNotEmpty()) cmcOk = true
                res
            } catch (_: Exception) {
                emptyMap()
            }
        })

        // 4. OKX Spot Tickers (Kripto Yedek #2)
        val okxFuture = networkPool.submit(Callable<Map<String, JSONObject>> {
            try {
                val res = fetchOkxSpotMap()
                if (res.isNotEmpty()) okxOk = true
                res
            } catch (_: Exception) {
                emptyMap()
            }
        })

        // 5. Truncgil Serbest Piyasa
        val truncgilFuture = networkPool.submit(Callable<JSONObject?> {
            try {
                val res = JSONObject(httpGet("https://finans.truncgil.com/v4/today.json"))
                truncgilOk = true
                res
            } catch (_: Exception) {
                null
            }
        })

        // 6. Sadece TradingView'da olmayan birkaç endeks için Yahoo Finance (~5 sembol)
        val yahooResults = ConcurrentHashMap<String, JSONObject>()
        val yahooOnlyItems = catalogList.filter { item ->
            val ySym = item.optString("yahooSymbol", "")
            val tvSym = item.optString("tvSymbol", "")
            ySym.isNotEmpty() && ySym != "null" && (tvSym.isEmpty() || tvSym == "null")
        }
        val yahooFutures = yahooOnlyItems.map { item ->
            networkPool.submit {
                val id = item.getString("id")
                val ySym = item.getString("yahooSymbol")
                try {
                    yahooResults[id] = fetchYahooQuote(ySym)
                    yahooOk = true
                } catch (_: Exception) {}
            }
        }

        val tvMap: Map<String, JSONObject> = awaitFutureSafely(tvFuture, 7L, emptyMap())
        val dovizMap: Map<String, JSONObject> = awaitFutureSafely(dovizFuture, 7L, emptyMap())
        val cmcMap: Map<String, Pair<Double, Double>> = awaitFutureSafely(cmcFuture, 7L, emptyMap())
        val okxMap: Map<String, JSONObject> = awaitFutureSafely(okxFuture, 7L, emptyMap())
        val truncgilData: JSONObject? = awaitFutureSafely<JSONObject?>(truncgilFuture, 7L, null)
        for (f in yahooFutures) {
            awaitVoidFuture(f, 7L)
        }

        // Birleştir ve quotesMap'e işle (Hata durumunda önceki geçerli fiyatı ASLA 0 yapma!)
        for (item in catalogList) {
            val id = item.getString("id")
            val category = item.optString("category", "")
            val prev = quotesMap[id] ?: item
            val tvSym = item.optString("tvSymbol", "")
            val dKey = item.optString("dovizKey", "")
            val tKey = item.optString("truncgilKey", "")
            val cmcSym = item.optString("cmcSymbol", "")
            val okxId = item.optString("okxInstId", "")

            val tvData = if (tvSym.isNotEmpty() && tvSym != "null") tvMap[tvSym] else null
            val dData = if (dKey.isNotEmpty() && dKey != "null") dovizMap[dKey] else null
            val tData = if (truncgilData != null && tKey.isNotEmpty() && tKey != "null") truncgilData.optJSONObject(tKey) else null
            val cmcData = if (cmcSym.isNotEmpty() && cmcSym != "null") cmcMap[cmcSym] else null
            val okxData = if (okxId.isNotEmpty() && okxId != "null") okxMap[okxId] else null
            val yData = yahooResults[id]

            // A) Kripto: OKX Spot (anlık tick) -> TradingView -> CoinMarketCap
            if (category == "Kripto") {
                val price = when {
                    okxData != null && okxData.optDouble("price", 0.0) > 0 -> okxData.getDouble("price")
                    tvData != null && tvData.optDouble("price", 0.0) > 0 -> tvData.getDouble("price")
                    cmcData != null && cmcData.first > 0 -> cmcData.first
                    else -> 0.0
                }
                if (price > 0) {
                    val chgPct = when {
                        okxData != null -> okxData.optDouble("changePercent", 0.0)
                        tvData != null -> tvData.optDouble("changePercent", 0.0)
                        cmcData != null -> cmcData.second
                        else -> 0.0
                    }
                    val prevClose = when {
                        okxData != null && okxData.optDouble("prevClose", 0.0) > 0 -> okxData.getDouble("prevClose")
                        tvData != null && tvData.optDouble("open", 0.0) > 0 -> tvData.getDouble("open")
                        else -> price / (1.0 + chgPct / 100.0)
                    }
                    val change = if (okxData != null) okxData.optDouble("change", price - prevClose) else (if (tvData != null) tvData.optDouble("change", price - prevClose) else (price - prevClose))
                    val high = when {
                        okxData != null && okxData.optDouble("dayHigh", 0.0) > 0 -> okxData.getDouble("dayHigh")
                        tvData != null && tvData.optDouble("dayHigh", 0.0) > 0 -> tvData.getDouble("dayHigh")
                        else -> max(price, prevClose) * 1.01
                    }
                    val low = when {
                        okxData != null && okxData.optDouble("dayLow", 0.0) > 0 -> okxData.getDouble("dayLow")
                        tvData != null && tvData.optDouble("dayLow", 0.0) > 0 -> tvData.getDouble("dayLow")
                        else -> min(price, prevClose) * 0.99
                    }
                    val buyP = okxData?.optDouble("buyPrice", price * 0.9998) ?: (price * 0.9998)
                    val sellP = okxData?.optDouble("sellPrice", price * 1.0002) ?: (price * 1.0002)

                    val updated = JSONObject(prev.toString())
                    updated.put("price", price)
                    updated.put("buyPrice", buyP)
                    updated.put("sellPrice", sellP)
                    updated.put("prevClose", prevClose)
                    updated.put("change", change)
                    updated.put("changePercent", chgPct)
                    updated.put("dayHigh", high)
                    updated.put("dayLow", low)
                    updated.put("sparkline", buildSyntheticSparkline(price, chgPct, high, low))
                    updated.put("updatedAt", nowIso)
                    quotesMap[id] = updated
                }
                continue
            }

            // B) Doviz.com (altin.doviz.com + kur.doviz.com) Öncelikli — Tüm Altın/Gümüş/Platin/Paladyum & 37 TL Döviz Birebir Alış/Satış/% Değişim
            if (dData != null && dData.optDouble("price", 0.0) > 0) {
                val price = dData.getDouble("price")
                val chgPct = dData.optDouble("changePercent", 0.0)
                val prevClose = price / (1.0 + chgPct / 100.0)
                val change = price - prevClose
                val dBuy = dData.optDouble("buyPrice", 0.0)
                val dSell = dData.optDouble("sellPrice", 0.0)
                val buyP = if (dBuy > 0) dBuy else if (tData != null && tData.optDouble("Buying", 0.0) > 0) tData.getDouble("Buying") else price * 0.9994
                val sellP = if (dSell > 0) dSell else if (tData != null && tData.optDouble("Selling", 0.0) > 0) tData.getDouble("Selling") else price * 1.0006
                val high = if (tvData != null && tvData.optDouble("dayHigh", 0.0) > 0) max(tvData.getDouble("dayHigh"), price) else max(price, prevClose) * 1.003
                val low = if (tvData != null && tvData.optDouble("dayLow", 0.0) > 0) min(tvData.getDouble("dayLow"), price) else min(price, prevClose) * 0.997

                val updated = JSONObject(prev.toString())
                updated.put("price", price)
                updated.put("buyPrice", buyP)
                updated.put("sellPrice", sellP)
                updated.put("prevClose", prevClose)
                updated.put("change", change)
                updated.put("changePercent", chgPct)
                updated.put("dayHigh", high)
                updated.put("dayLow", low)
                updated.put("sparkline", buildSyntheticSparkline(price, chgPct, high, low))
                updated.put("updatedAt", nowIso)
                quotesMap[id] = updated
                continue
            }

            // C) TradingView Global Scanner (Küresel Endeksler, Enerji/Tarım Emtiaları, Majör Pariteler ve Doviz.com yedeği)
            if (tvData != null && tvData.optDouble("price", 0.0) > 0) {
                val price = tvData.getDouble("price")
                val change = tvData.optDouble("change", 0.0)
                val chgPct = tvData.optDouble("changePercent", 0.0)
                val prevClose = price - change
                val high = tvData.optDouble("dayHigh", price)
                val low = tvData.optDouble("dayLow", price)
                val buyP = if (tData != null && tData.optDouble("Buying", 0.0) > 0) tData.getDouble("Buying") else price * 0.9992
                val sellP = if (tData != null && tData.optDouble("Selling", 0.0) > 0) tData.getDouble("Selling") else price * 1.0008

                val updated = JSONObject(prev.toString())
                updated.put("price", price)
                updated.put("buyPrice", buyP)
                updated.put("sellPrice", sellP)
                updated.put("prevClose", prevClose)
                updated.put("change", change)
                updated.put("changePercent", chgPct)
                updated.put("dayHigh", high)
                updated.put("dayLow", low)
                updated.put("sparkline", buildSyntheticSparkline(price, chgPct, high, low))
                updated.put("updatedAt", nowIso)
                quotesMap[id] = updated
                continue
            }

            // D) Yahoo Finance Yedeği
            if (yData != null && yData.optDouble("price", 0.0) > 0) {
                val price = yData.getDouble("price")
                val updated = JSONObject(prev.toString())
                updated.put("price", price)
                updated.put("buyPrice", price * 0.9992)
                updated.put("sellPrice", price * 1.0008)
                updated.put("prevClose", yData.getDouble("prevClose"))
                updated.put("change", yData.getDouble("change"))
                updated.put("changePercent", yData.getDouble("changePercent"))
                updated.put("dayHigh", yData.getDouble("dayHigh"))
                updated.put("dayLow", yData.getDouble("dayLow"))
                updated.put("sparkline", yData.getJSONArray("sparkline"))
                updated.put("updatedAt", nowIso)
                quotesMap[id] = updated
                continue
            }

            // E) Truncgil Türkiye Serbest Piyasa (Sarrafiye altınlar ve diğer TL dövizler)
            if (tData != null) {
                val sell = tData.optDouble("Selling", 0.0)
                val buy = tData.optDouble("Buying", 0.0)
                val price = if (sell > 0) sell else buy
                if (price > 0) {
                    val chgPct = tData.optDouble("Change", 0.0)
                    val prevClose = price / (1.0 + chgPct / 100.0)
                    val change = price - prevClose
                    val high = max(price, prevClose) * 1.003
                    val low = min(price, prevClose) * 0.997

                    val updated = JSONObject(prev.toString())
                    updated.put("price", price)
                    updated.put("buyPrice", if (buy > 0) buy else price)
                    updated.put("sellPrice", if (sell > 0) sell else price)
                    updated.put("prevClose", prevClose)
                    updated.put("change", change)
                    updated.put("changePercent", chgPct)
                    updated.put("dayHigh", high)
                    updated.put("dayLow", low)
                    updated.put("sparkline", buildSyntheticSparkline(price, chgPct, high, low))
                    updated.put("updatedAt", nowIso)
                    quotesMap[id] = updated
                }
            }
        }

        // F) Çapraz Dövizler, Gram Kıymetli Madenler ve Sarrafiye Altınlar
        val usdQuote = quotesMap["USD_TRY"]
        val usdPrice = usdQuote?.optDouble("price", 0.0) ?: 0.0
        val usdPrev = usdQuote?.optDouble("prevClose", usdPrice) ?: usdPrice
        val troyOunce = 31.1034768

        // F1: TradingView FX_IDC Çapraz Dövizler (Sadece Doviz.com'dan gelmeyen TL kurları için yedek)
        if (usdPrice > 0) {
            for (item in catalogList) {
                val tvCross = item.optString("tvCrossSymbol", "")
                if (tvCross.isEmpty() || tvCross == "null") continue
                val dKey = item.optString("dovizKey", "")
                if (dKey.isNotEmpty() && (dovizMap[dKey]?.optDouble("price", 0.0) ?: 0.0) > 0) continue
                val cross = tvMap[tvCross] ?: continue
                val crossPrice = cross.optDouble("price", 0.0)
                if (crossPrice > 0) {
                    val id = item.getString("id")
                    val crossOpen = cross.optDouble("open", crossPrice).let { if (it > 0) it else crossPrice }
                    val calcPrice = usdPrice / crossPrice
                    val calcPrev = usdPrev / crossOpen
                    val change = calcPrice - calcPrev
                    val chgPct = if (calcPrev > 0) (change / calcPrev) * 100.0 else 0.0
                    val prevObj = quotesMap[id] ?: item
                    val tKey = item.optString("truncgilKey", "")
                    val tData = if (truncgilData != null && tKey.isNotEmpty() && tKey != "null") truncgilData.optJSONObject(tKey) else null
                    val buyP = if (tData != null && tData.optDouble("Buying", 0.0) > 0) tData.getDouble("Buying") else calcPrice * 0.999
                    val sellP = if (tData != null && tData.optDouble("Selling", 0.0) > 0) tData.getDouble("Selling") else calcPrice * 1.001

                    val updated = JSONObject(prevObj.toString())
                    updated.put("price", calcPrice)
                    updated.put("buyPrice", buyP)
                    updated.put("sellPrice", sellP)
                    updated.put("prevClose", calcPrev)
                    updated.put("change", change)
                    updated.put("changePercent", chgPct)
                    updated.put("dayHigh", max(calcPrice, calcPrev) * 1.003)
                    updated.put("dayLow", min(calcPrice, calcPrev) * 0.997)
                    updated.put("sparkline", buildSyntheticSparkline(calcPrice, chgPct, max(calcPrice, calcPrev) * 1.003, min(calcPrice, calcPrev) * 0.997))
                    updated.put("updatedAt", nowIso)
                    quotesMap[id] = updated
                }
            }
        }

        // F2: Gram Altın, Gram Gümüş, Gram Platin, Gram Paladyum (Sadece Doviz.com'dan gelmediyse Spot Ons * USD/TRY)
        for ((gramId, onsId) in listOf(
            Pair("GRAM_ALTIN", "ONS_ALTIN"),
            Pair("GRAM_GUMUS", "ONS_GUMUS"),
            Pair("GRAM_PLATIN", "ONS_PLATIN"),
            Pair("GRAM_PALADYUM", "ONS_PALADYUM")
        )) {
            val gramObj = quotesMap[gramId] ?: continue
            val dKey = gramObj.optString("dovizKey", "")
            if (dKey.isNotEmpty() && (dovizMap[dKey]?.optDouble("price", 0.0) ?: 0.0) > 0) continue
            val onsQuote = quotesMap[onsId]
            val onsPrice = onsQuote?.optDouble("price", 0.0) ?: 0.0
            if (onsPrice > 0 && usdPrice > 0) {
                val onsPrev = onsQuote?.optDouble("prevClose", onsPrice) ?: onsPrice
                val calcVal = (onsPrice * usdPrice) / troyOunce
                val calcPrev = (onsPrev * usdPrev) / troyOunce
                val change = calcVal - calcPrev
                val chgPct = if (calcPrev > 0) (change / calcPrev) * 100.0 else 0.0

                val updated = JSONObject(gramObj.toString())
                updated.put("price", calcVal)
                updated.put("buyPrice", calcVal * 0.998)
                updated.put("sellPrice", calcVal * 1.002)
                updated.put("prevClose", calcPrev)
                updated.put("change", change)
                updated.put("changePercent", chgPct)
                updated.put("dayHigh", calcVal * 1.004)
                updated.put("dayLow", calcVal * 0.996)
                updated.put("sparkline", buildSyntheticSparkline(calcVal, chgPct, calcVal * 1.004, calcVal * 0.996))
                updated.put("updatedAt", nowIso)
                quotesMap[gramId] = updated
            }
        }

        // F3: Sarrafiye Altınlar (Truncgil gelmediyse canlı Spot Ons * USD/TRY * çarpan yedeği)
        val onsAltinQuote = quotesMap["ONS_ALTIN"]
        val onsAltinPrice = onsAltinQuote?.optDouble("price", 0.0) ?: 0.0
        val onsAltinPrev = onsAltinQuote?.optDouble("prevClose", onsAltinPrice) ?: onsAltinPrice
        if (onsAltinPrice > 0 && usdPrice > 0) {
            for (item in catalogList) {
                val id = item.getString("id")
                if (id == "GRAM_ALTIN" || id == "GRAM_GUMUS" || id == "GRAM_PLATIN" || id == "GRAM_PALADYUM") continue
                val mult = item.optDouble("derivedMultiplier", 0.0)
                val derived = item.optJSONArray("derivedFrom") ?: continue
                if (mult <= 0 || derived.length() < 2) continue
                if (derived.optString(0) != "ONS_ALTIN" || derived.optString(1) != "USD_TRY") continue
                val dKey = item.optString("dovizKey", "")
                if (dKey.isNotEmpty() && (dovizMap[dKey]?.optDouble("price", 0.0) ?: 0.0) > 0) continue
                val tKey = item.optString("truncgilKey", "")
                val tData = if (truncgilData != null && tKey.isNotEmpty() && tKey != "null") truncgilData.optJSONObject(tKey) else null
                if (tData != null && (tData.optDouble("Selling", 0.0) > 0 || tData.optDouble("Buying", 0.0) > 0)) continue

                val calcVal = onsAltinPrice * usdPrice * mult
                val calcPrev = onsAltinPrev * usdPrev * mult
                val change = calcVal - calcPrev
                val chgPct = if (calcPrev > 0) (change / calcPrev) * 100.0 else 0.0
                val prevObj = quotesMap[id] ?: item
                val updated = JSONObject(prevObj.toString())
                updated.put("price", calcVal)
                updated.put("buyPrice", calcVal * 0.992)
                updated.put("sellPrice", calcVal * 1.008)
                updated.put("prevClose", calcPrev)
                updated.put("change", change)
                updated.put("changePercent", chgPct)
                updated.put("dayHigh", max(calcVal, calcPrev) * 1.003)
                updated.put("dayLow", min(calcVal, calcPrev) * 0.997)
                updated.put("sparkline", buildSyntheticSparkline(calcVal, chgPct, max(calcVal, calcPrev) * 1.003, min(calcVal, calcPrev) * 0.997))
                updated.put("updatedAt", nowIso)
                quotesMap[id] = updated
            }
        }

        lastFetchTimeIso = nowIso
        fetchCount += 1
        checkPriceAlerts()
        refreshCachedMarketPayloads()
    }

    private fun fetchTradingViewBatch(): Map<String, JSONObject> {
        val tickers = JSONArray()
        val seen = HashSet<String>()
        for (item in catalogList) {
            val tvSym = item.optString("tvSymbol", "")
            if (tvSym.isNotEmpty() && tvSym != "null" && seen.add(tvSym)) {
                tickers.put(tvSym)
            }
            val tvCross = item.optString("tvCrossSymbol", "")
            if (tvCross.isNotEmpty() && tvCross != "null" && seen.add(tvCross)) {
                tickers.put(tvCross)
            }
        }
        if (tickers.length() == 0) return emptyMap()

        val payload = JSONObject()
        payload.put("symbols", JSONObject().put("tickers", tickers))
        payload.put("columns", JSONArray().put("close").put("change").put("change_abs").put("high").put("low").put("open"))

        val raw = httpPostJson("https://scanner.tradingview.com/global/scan", payload.toString())
        val data = JSONObject(raw).optJSONArray("data") ?: return emptyMap()
        val map = HashMap<String, JSONObject>()

        for (i in 0 until data.length()) {
            val row = data.getJSONObject(i)
            val s = row.optString("s", "")
            val d = row.optJSONArray("d") ?: continue
            if (s.isNotEmpty() && d.length() >= 6 && !d.isNull(0)) {
                val close = d.optDouble(0, 0.0)
                if (close > 0) {
                    val obj = JSONObject()
                    obj.put("price", close)
                    obj.put("changePercent", if (!d.isNull(1)) d.optDouble(1, 0.0) else 0.0)
                    obj.put("change", if (!d.isNull(2)) d.optDouble(2, 0.0) else 0.0)
                    obj.put("dayHigh", if (!d.isNull(3) && d.optDouble(3, 0.0) > 0) d.getDouble(3) else close)
                    obj.put("dayLow", if (!d.isNull(4) && d.optDouble(4, 0.0) > 0) d.getDouble(4) else close)
                    obj.put("open", if (!d.isNull(5) && d.optDouble(5, 0.0) > 0) d.getDouble(5) else close)
                    map[s] = obj
                }
            }
        }
        return map
    }

    private fun parseTurkishNumber(str: String?): Double {
        if (str.isNullOrBlank()) return Double.NaN
        val cleaned = str.replace(Regex("[^0-9,.-]"), "").replace(".", "").replace(",", ".")
        return cleaned.toDoubleOrNull() ?: Double.NaN
    }

    private fun extractDovizSocketMap(html: String, targetMap: HashMap<String, JSONObject>) {
        val pat = Pattern.compile("data-socket-key=\"([^\"]+)\"[^>]*data-socket-attr=\"(bid|ask|s|c)\"[^>]*>([^<]+)<")
        val m = pat.matcher(html)
        while (m.find()) {
            val key = m.group(1) ?: continue
            val attr = m.group(2) ?: continue
            val valNum = parseTurkishNumber(m.group(3))
            if (valNum.isNaN()) continue
            val obj = targetMap.getOrPut(key) {
                JSONObject().apply {
                    put("buyPrice", 0.0)
                    put("sellPrice", 0.0)
                    put("price", 0.0)
                    put("hasChange", false)
                    put("changePercent", 0.0)
                }
            }
            when (attr) {
                "bid" -> if (valNum > 0) obj.put("buyPrice", valNum)
                "ask" -> if (valNum > 0) {
                    obj.put("sellPrice", valNum)
                    obj.put("price", valNum)
                }
                "s" -> if (valNum > 0 && obj.optDouble("price", 0.0) == 0.0) {
                    obj.put("price", valNum)
                    if (obj.optDouble("sellPrice", 0.0) == 0.0) obj.put("sellPrice", valNum)
                }
                "c" -> if (!obj.optBoolean("hasChange", false)) {
                    obj.put("changePercent", valNum)
                    obj.put("hasChange", true)
                }
            }
        }
    }

    private fun fetchDovizComLive(): Map<String, JSONObject> {
        val ts = System.currentTimeMillis()
        val altinF = networkPool.submit(Callable<String> {
            try { httpGet("https://altin.doviz.com/?_t=$ts") } catch (_: Exception) { "" }
        })
        val kurF = networkPool.submit(Callable<String> {
            try { httpGet("https://kur.doviz.com/?_t=$ts") } catch (_: Exception) { "" }
        })
        val altinHtml = try { altinF.get(7, TimeUnit.SECONDS) } catch (_: Exception) { "" }
        val kurHtml = try { kurF.get(7, TimeUnit.SECONDS) } catch (_: Exception) { "" }

        val map = HashMap<String, JSONObject>()
        if (altinHtml.isNotEmpty()) extractDovizSocketMap(altinHtml, map)
        if (kurHtml.isNotEmpty()) extractDovizSocketMap(kurHtml, map)
        for ((_, obj) in map) {
            if (obj.optDouble("price", 0.0) == 0.0 && obj.optDouble("buyPrice", 0.0) > 0.0) {
                obj.put("price", obj.getDouble("buyPrice"))
            }
        }
        return map
    }

    private fun fetchCoinMarketCapTop100(): Map<String, Pair<Double, Double>> {
        val raw = httpGet("https://api.coinmarketcap.com/data-api/v3/cryptocurrency/listing?start=1&limit=120&convert=USD")
        val list = JSONObject(raw).optJSONObject("data")?.optJSONArray("cryptoCurrencyList") ?: return emptyMap()
        val map = HashMap<String, Pair<Double, Double>>()
        for (i in 0 until list.length()) {
            val coin = list.getJSONObject(i)
            val sym = coin.optString("symbol", "")
            val quotes = coin.optJSONArray("quotes")
            if (sym.isNotEmpty() && quotes != null && quotes.length() > 0 && !map.containsKey(sym)) {
                val q = quotes.getJSONObject(0)
                val price = q.optDouble("price", 0.0)
                val chg = q.optDouble("percentChange24h", 0.0)
                if (price > 0) {
                    map[sym] = Pair(price, chg)
                }
            }
        }
        return map
    }

    private fun fetchOkxSpotMap(): Map<String, JSONObject> {
        val raw = httpGet("https://www.okx.com/api/v5/market/tickers?instType=SPOT")
        val arr = JSONObject(raw).optJSONArray("data") ?: return emptyMap()
        val map = HashMap<String, JSONObject>()
        for (i in 0 until arr.length()) {
            val t = arr.getJSONObject(i)
            val instId = t.optString("instId", "")
            val price = t.optString("last", "0").toDoubleOrNull() ?: 0.0
            if (instId.isNotEmpty() && price > 0) {
                val open = t.optString("open24h", "0").toDoubleOrNull() ?: price
                val change = price - open
                val chgPct = if (open > 0) (change / open) * 100.0 else 0.0
                val obj = JSONObject()
                obj.put("price", price)
                obj.put("buyPrice", t.optString("bidPx", "0").toDoubleOrNull() ?: price)
                obj.put("sellPrice", t.optString("askPx", "0").toDoubleOrNull() ?: price)
                obj.put("prevClose", open)
                obj.put("change", change)
                obj.put("changePercent", chgPct)
                obj.put("dayHigh", t.optString("high24h", "0").toDoubleOrNull() ?: price)
                obj.put("dayLow", t.optString("low24h", "0").toDoubleOrNull() ?: price)
                map[instId] = obj
            }
        }
        return map
    }

    private fun fetchYahooQuote(symbol: String): JSONObject {
        val encoded = URLEncoder.encode(symbol, "UTF-8")
        val raw = httpGet("https://query1.finance.yahoo.com/v8/finance/chart/$encoded?interval=15m&range=1d")
        val data = JSONObject(raw)
        val result = data.getJSONObject("chart").getJSONArray("result").getJSONObject(0)
        val meta = result.getJSONObject("meta")
        val closes = result.getJSONObject("indicators").getJSONArray("quote").getJSONObject(0).optJSONArray("close")

        val spark = JSONArray()
        var lastClose = 0.0
        if (closes != null) {
            val clean = ArrayList<Double>()
            for (i in 0 until closes.length()) {
                if (!closes.isNull(i)) {
                    val v = closes.optDouble(i, Double.NaN)
                    if (!v.isNaN() && v > 0) clean.add(v)
                }
            }
            val startIdx = max(0, clean.size - 24)
            for (i in startIdx until clean.size) {
                spark.put(clean[i])
                lastClose = clean[i]
            }
        }

        val price = meta.optDouble("regularMarketPrice", lastClose)
        val prevClose = meta.optDouble("chartPreviousClose", meta.optDouble("previousClose", price))
        val change = price - prevClose
        val changePct = if (prevClose > 0) (change / prevClose) * 100.0 else 0.0

        val out = JSONObject()
        out.put("price", price)
        out.put("prevClose", prevClose)
        out.put("change", change)
        out.put("changePercent", changePct)
        out.put("dayHigh", meta.optDouble("regularMarketDayHigh", price))
        out.put("dayLow", meta.optDouble("regularMarketDayLow", price))
        if (spark.length() < 2) {
            spark.put(prevClose)
            spark.put(price)
        }
        out.put("sparkline", spark)
        return out
    }

    private fun buildHistoryForInstrument(quote: JSONObject): JSONObject {
        val currentPrice = quote.optDouble("price", 0.0)
        val ySym = quote.optString("yahooSymbol", "")
        val yCross = quote.optString("yahooCrossSymbol", "")
        val okxId = quote.optString("okxInstId", "")
        val cmcSym = quote.optString("cmcSymbol", "")
        val derivedFrom = quote.optJSONArray("derivedFrom")

        val effectiveYahoo = when {
            ySym.isNotEmpty() && ySym != "null" -> ySym
            yCross.isNotEmpty() && yCross != "null" -> yCross
            derivedFrom != null && derivedFrom.length() > 0 -> {
                val baseId = derivedFrom.optString(0, "")
                quotesMap[baseId]?.optString("yahooSymbol", "") ?: ""
            }
            else -> ""
        }

        val rangeDefs = listOf(
            Triple("1D", "1d", "15m"),
            Triple("1W", "5d", "1h"),
            Triple("1M", "1mo", "1d"),
            Triple("6M", "6mo", "1d"),
            Triple("YTD", "ytd", "1d"),
            Triple("1Y", "1y", "1d")
        )

        val futures = rangeDefs.map { (key, yRange, yInterval) ->
            Pair(key, networkPool.submit(Callable<JSONObject> {
                val pts = JSONArray()
                try {
                    if (okxId.isNotEmpty() && okxId != "null") {
                        // Kripto geçmişi için OKX Candles (Binance kullanılmaz!)
                        val (bar, lim) = when (key) {
                            "1D" -> Pair("30m", 48)
                            "1W" -> Pair("2H", 84)
                            "1M" -> Pair("1D", 31)
                            "6M" -> Pair("1D", 183)
                            "YTD" -> Pair("1D", 240)
                            else -> Pair("1D", 300)
                        }
                        val arr = JSONObject(httpGet("https://www.okx.com/api/v5/market/candles?instId=${URLEncoder.encode(okxId, "UTF-8")}&bar=$bar&limit=$lim")).optJSONArray("data")
                        if (arr != null && arr.length() >= 2) {
                            for (i in arr.length() - 1 downTo 0) {
                                val row = arr.getJSONArray(i)
                                pts.put(JSONObject().put("t", row.getString(0).toLong()).put("v", row.getString(4).toDouble()))
                            }
                        } else if (cmcSym.isNotEmpty() && cmcSym != "null") {
                            fetchYahooPointsInto("${cmcSym}-USD", yRange, yInterval, currentPrice, pts)
                        }
                    } else if (effectiveYahoo.isNotEmpty() && effectiveYahoo != "null") {
                        fetchYahooPointsInto(effectiveYahoo, yRange, yInterval, currentPrice, pts)
                    }
                } catch (_: Exception) {}

                if (pts.length() < 2) {
                    val changePct = quote.optDouble("changePercent", 0.0)
                    val startP = currentPrice / (1.0 + changePct / 100.0)
                    pts.put(JSONObject().put("t", System.currentTimeMillis() - 86400000L).put("v", startP))
                    pts.put(JSONObject().put("t", System.currentTimeMillis()).put("v", currentPrice))
                }

                val startVal = pts.getJSONObject(0).getDouble("v")
                val endVal = if (currentPrice > 0) currentPrice else pts.getJSONObject(pts.length() - 1).getDouble("v")
                val diff = endVal - startVal
                val pct = if (startVal > 0) (diff / startVal) * 100.0 else 0.0

                var high = endVal
                var low = endVal
                for (i in 0 until pts.length()) {
                    val v = pts.getJSONObject(i).getDouble("v")
                    if (v > high) high = v
                    if (v < low) low = v
                }

                JSONObject().apply {
                    put("startPrice", startVal)
                    put("endPrice", endVal)
                    put("change", diff)
                    put("changePercent", pct)
                    put("high", high)
                    put("low", low)
                    put("points", pts)
                }
            }))
        }

        val rangesOut = JSONObject()
        for ((key, fut) in futures) {
            try {
                rangesOut.put(key, fut.get(8, TimeUnit.SECONDS))
            } catch (_: Exception) {}
        }
        return rangesOut
    }

    private fun fetchYahooPointsInto(symbol: String, yRange: String, yInterval: String, currentPrice: Double, pts: JSONArray) {
        val encoded = URLEncoder.encode(symbol, "UTF-8")
        val raw = httpGet("https://query1.finance.yahoo.com/v8/finance/chart/$encoded?interval=$yInterval&range=$yRange")
        val res = JSONObject(raw).getJSONObject("chart").getJSONArray("result").getJSONObject(0)
        val ts = res.optJSONArray("timestamp")
        val closes = res.getJSONObject("indicators").getJSONArray("quote").getJSONObject(0).optJSONArray("close")
        if (ts != null && closes != null) {
            val rawList = ArrayList<Pair<Long, Double>>()
            for (i in 0 until ts.length()) {
                if (!closes.isNull(i)) {
                    val v = closes.optDouble(i, Double.NaN)
                    if (!v.isNaN() && v > 0) {
                        rawList.add(Pair(ts.getLong(i) * 1000L, v))
                    }
                }
            }
            if (rawList.isNotEmpty()) {
                val lastRaw = rawList.last().second
                val scale = if (currentPrice > 0 && lastRaw > 0) currentPrice / lastRaw else 1.0
                for ((t, v) in rawList) {
                    pts.put(JSONObject().put("t", t).put("v", v * scale))
                }
            }
        }
    }

    private fun buildSyntheticSparkline(currentPrice: Double, changePercent: Double, high: Double, low: Double): JSONArray {
        val arr = JSONArray()
        if (currentPrice <= 0) {
            arr.put(0.0)
            arr.put(0.0)
            return arr
        }
        val points = 16
        val startPrice = currentPrice / (1.0 + changePercent / 100.0)
        val amp = (high - low) * 0.22
        for (i in 0 until points) {
            val ratio = i.toDouble() / (points - 1).toDouble()
            val wave = sin(i * 1.15) * amp
            val raw = startPrice + (currentPrice - startPrice) * ratio + if (i == 0 || i == points - 1) 0.0 else wave
            val clamped = max(low, min(high, raw))
            arr.put(clamped)
        }
        return arr
    }

    private fun httpGet(urlStr: String): String {
        val url = URL(urlStr)
        val conn = url.openConnection() as HttpURLConnection
        try {
            conn.requestMethod = "GET"
            conn.connectTimeout = 6000
            conn.readTimeout = 6000
            conn.setRequestProperty(
                "User-Agent",
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
            )
            conn.setRequestProperty("Accept", "application/json, text/html, */*")
            if (conn.responseCode !in 200..299) {
                throw RuntimeException("HTTP ${conn.responseCode}")
            }
            return BufferedReader(InputStreamReader(conn.inputStream, Charsets.UTF_8)).use { it.readText() }
        } finally {
            conn.disconnect()
        }
    }

    private fun httpPostJson(urlStr: String, jsonBody: String): String {
        val url = URL(urlStr)
        val conn = url.openConnection() as HttpURLConnection
        try {
            conn.requestMethod = "POST"
            conn.doOutput = true
            conn.connectTimeout = 6000
            conn.readTimeout = 6000
            conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8")
            conn.setRequestProperty(
                "User-Agent",
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
            )
            OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { it.write(jsonBody) }
            if (conn.responseCode !in 200..299) {
                throw RuntimeException("HTTP ${conn.responseCode}")
            }
            return BufferedReader(InputStreamReader(conn.inputStream, Charsets.UTF_8)).use { it.readText() }
        } finally {
            conn.disconnect()
        }
    }

    private fun nowIsoString(): String {
        val sdf = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US)
        sdf.timeZone = TimeZone.getTimeZone("UTC")
        return sdf.format(Date())
    }
}
