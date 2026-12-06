package com.canlipiyasa.app

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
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
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/**
 * CanlıPiyasa Native Android Yerleşik Veri Toplayıcı Botu (Kotlin)
 *
 * - 12 iş parçacıklı paralel havuz ile Yahoo Finance, Truncgil Serbest Piyasa ve
 *   Binance Top 50 API'lerini eşzamanlı tarar.
 * - Açılışta önce ana ekran enstrümanları + Binance Top 50 + Truncgil ~1-2 saniyede
 *   yüklenir; ardından diğer enstrümanlar arka planda paralel olarak güncellenir.
 */
class MarketBotService(private val context: Context) {

    private val catalogArray: JSONArray
    private val catalogList = ArrayList<JSONObject>()
    private val quotesMap = ConcurrentHashMap<String, JSONObject>()
    private val historyCache = ConcurrentHashMap<String, Pair<Long, JSONObject>>()

    private val scheduler: ScheduledExecutorService = Executors.newSingleThreadScheduledExecutor()
    private val networkPool: ExecutorService = Executors.newFixedThreadPool(12)
    private val firstSyncLatch = CountDownLatch(1)

    @Volatile private var fetchCount = 0
    @Volatile private var lastFetchTimeIso: String = ""
    @Volatile private var yahooOk = false
    @Volatile private var truncgilOk = false
    @Volatile private var binanceOk = false

    init {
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
                // İlk turda önce hızlı çekirdek taraması yapıp ana ekranı anında doldur
                if (fetchCount == 0) {
                    syncSources(onlyCoreYahoo = true)
                    firstSyncLatch.countDown()
                    syncSources(onlyCoreYahoo = false)
                } else {
                    syncSources(onlyCoreYahoo = false)
                }
            } catch (_: Exception) {
                firstSyncLatch.countDown()
            }
        }, 0, 12, TimeUnit.SECONDS)
    }

    fun stopPeriodicSync() {
        scheduler.shutdownNow()
        networkPool.shutdownNow()
    }

    fun getMarketJson(force: Boolean): String {
        if (fetchCount == 0) {
            try {
                // İlk çekirdek taramasının bitmesi için en fazla 4.5 sn bekle
                firstSyncLatch.await(4500, TimeUnit.MILLISECONDS)
            } catch (_: Exception) {}
        } else if (force) {
            try {
                syncSources(onlyCoreYahoo = true)
            } catch (_: Exception) {}
        }

        val root = JSONObject()
        root.put("ok", true)
        root.put("serverTime", nowIsoString())
        root.put("botStatus", "ACTIVE")
        root.put("lastFetchTime", lastFetchTimeIso)
        root.put("fetchCount", fetchCount)

        val sources = JSONObject()
        sources.put("yahoo", JSONObject().put("ok", yahooOk).put("lastSync", lastFetchTimeIso))
        sources.put("truncgil", JSONObject().put("ok", truncgilOk).put("lastSync", lastFetchTimeIso))
        sources.put("binance", JSONObject().put("ok", binanceOk).put("lastSync", lastFetchTimeIso))
        root.put("sources", sources)

        root.put("catalog", catalogArray)

        val quotesObj = JSONObject()
        for ((k, v) in quotesMap) {
            quotesObj.put(k, v)
        }
        root.put("quotes", quotesObj)
        return root.toString()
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

    private fun syncSources(onlyCoreYahoo: Boolean) {
        val nowIso = nowIsoString()

        // 1. Truncgil + Binance Top 50 + Yahoo sembollerini PARALEL çek
        val truncgilFuture = networkPool.submit(Callable<JSONObject?> {
            try {
                val res = JSONObject(httpGet("https://finans.truncgil.com/v4/today.json"))
                truncgilOk = true
                res
            } catch (_: Exception) {
                null
            }
        })

        val binanceFuture = networkPool.submit(Callable<Map<String, JSONObject>> {
            val map = HashMap<String, JSONObject>()
            val binanceSymbols = JSONArray()
            for (item in catalogList) {
                val bSym = item.optString("binanceSymbol", "")
                if (bSym.isNotEmpty() && bSym != "null") binanceSymbols.put(bSym)
            }
            if (binanceSymbols.length() > 0) {
                try {
                    val encoded = URLEncoder.encode(binanceSymbols.toString(), "UTF-8")
                    val arr = JSONArray(httpGet("https://api.binance.com/api/v3/ticker/24hr?symbols=$encoded"))
                    for (i in 0 until arr.length()) {
                        val obj = arr.getJSONObject(i)
                        map[obj.getString("symbol")] = obj
                    }
                    binanceOk = true
                } catch (_: Exception) {}
            }
            map
        })

        val yahooItemsToFetch = catalogList.filter { item ->
            val ySym = item.optString("yahooSymbol", "")
            val hasYahoo = ySym.isNotEmpty() && ySym != "null"
            if (!hasYahoo) false
            else if (onlyCoreYahoo) item.optBoolean("defaultSelected", false) || item.getString("id") == "ONS_GUMUS"
            else true
        }

        val yahooResults = ConcurrentHashMap<String, JSONObject>()
        val yahooFutures = yahooItemsToFetch.map { item ->
            networkPool.submit {
                val id = item.getString("id")
                val ySym = item.getString("yahooSymbol")
                try {
                    val yObj = fetchYahooQuote(ySym)
                    yahooResults[id] = yObj
                    yahooOk = true
                } catch (_: Exception) {}
            }
        }

        val truncgilData = try { truncgilFuture.get(7, TimeUnit.SECONDS) } catch (_: Exception) { null }
        val binanceMap = try { binanceFuture.get(7, TimeUnit.SECONDS) } catch (_: Exception) { emptyMap() }
        for (f in yahooFutures) {
            try { f.get(7, TimeUnit.SECONDS) } catch (_: Exception) {}
        }

        // 2. Gelen tüm verileri quotesMap'e işle
        for (item in catalogList) {
            val id = item.getString("id")
            val prev = quotesMap[id] ?: item
            val tKey = item.optString("truncgilKey", "")
            val bSym = item.optString("binanceSymbol", "")

            val tData = if (truncgilData != null && tKey.isNotEmpty() && tKey != "null") truncgilData.optJSONObject(tKey) else null
            val bData = if (bSym.isNotEmpty() && bSym != "null") binanceMap[bSym] else null
            val yObj = yahooResults[id]

            if (bData != null) {
                val price = bData.optDouble("lastPrice", 0.0)
                if (price > 0) {
                    val prevClose = bData.optDouble("openPrice", price)
                    val change = bData.optDouble("priceChange", price - prevClose)
                    val changePct = bData.optDouble("priceChangePercent", 0.0)
                    val high = bData.optDouble("highPrice", price)
                    val low = bData.optDouble("lowPrice", price)

                    val updated = JSONObject(prev.toString())
                    updated.put("price", price)
                    updated.put("buyPrice", bData.optDouble("bidPrice", price))
                    updated.put("sellPrice", bData.optDouble("askPrice", price))
                    updated.put("prevClose", prevClose)
                    updated.put("change", change)
                    updated.put("changePercent", changePct)
                    updated.put("dayHigh", high)
                    updated.put("dayLow", low)
                    updated.put("sparkline", buildSyntheticSparkline(price, changePct, high, low))
                    updated.put("updatedAt", nowIso)
                    quotesMap[id] = updated
                    continue
                }
            }

            if (yObj != null) {
                val price = yObj.getDouble("price")
                if (price > 0) {
                    val buy = if (tData != null && tData.optDouble("Buying", 0.0) > 0) tData.getDouble("Buying") else price * 0.9992
                    val sell = if (tData != null && tData.optDouble("Selling", 0.0) > 0) tData.getDouble("Selling") else price * 1.0008

                    val updated = JSONObject(prev.toString())
                    updated.put("price", price)
                    updated.put("buyPrice", buy)
                    updated.put("sellPrice", sell)
                    updated.put("prevClose", yObj.getDouble("prevClose"))
                    updated.put("change", yObj.getDouble("change"))
                    updated.put("changePercent", yObj.getDouble("changePercent"))
                    updated.put("dayHigh", yObj.getDouble("dayHigh"))
                    updated.put("dayLow", yObj.getDouble("dayLow"))
                    updated.put("sparkline", yObj.getJSONArray("sparkline"))
                    updated.put("updatedAt", nowIso)
                    quotesMap[id] = updated
                    continue
                }
            }

            if (tData != null) {
                val sell = tData.optDouble("Selling", 0.0)
                val buy = tData.optDouble("Buying", 0.0)
                val price = if (sell > 0) sell else buy
                if (price > 0) {
                    val changePct = tData.optDouble("Change", 0.0)
                    val prevClose = price / (1.0 + changePct / 100.0)
                    val change = price - prevClose
                    val high = max(price, prevClose) * 1.003
                    val low = min(price, prevClose) * 0.997

                    val updated = JSONObject(prev.toString())
                    updated.put("price", price)
                    updated.put("buyPrice", if (buy > 0) buy else price)
                    updated.put("sellPrice", if (sell > 0) sell else price)
                    updated.put("prevClose", prevClose)
                    updated.put("change", change)
                    updated.put("changePercent", changePct)
                    updated.put("dayHigh", high)
                    updated.put("dayLow", low)
                    updated.put("sparkline", buildSyntheticSparkline(price, changePct, high, low))
                    updated.put("updatedAt", nowIso)
                    quotesMap[id] = updated
                }
            }
        }

        // 3. Gram Altın, Gram Gümüş, Gram Platin, Gram Paladyum Hesaplaması
        val usdQuote = quotesMap["USD_TRY"]
        val usdPrice = usdQuote?.optDouble("price", 0.0) ?: 0.0
        val usdPrev = usdQuote?.optDouble("prevClose", usdPrice) ?: usdPrice
        val troyOunce = 31.1034768

        val metalPairs = listOf(
            Pair("GRAM_ALTIN", "ONS_ALTIN"),
            Pair("GRAM_GUMUS", "ONS_GUMUS"),
            Pair("GRAM_PLATIN", "ONS_PLATIN"),
            Pair("GRAM_PALADYUM", "ONS_PALADYUM")
        )

        for ((gramId, onsId) in metalPairs) {
            val onsQuote = quotesMap[onsId]
            val onsPrice = onsQuote?.optDouble("price", 0.0) ?: 0.0
            if (onsPrice > 0 && usdPrice > 0) {
                val onsPrev = onsQuote?.optDouble("prevClose", onsPrice) ?: onsPrice
                val calcVal = (onsPrice * usdPrice) / troyOunce
                val calcPrev = (onsPrev * usdPrev) / troyOunce
                val change = calcVal - calcPrev
                val changePct = if (calcPrev > 0) (change / calcPrev) * 100.0 else 0.0

                val gramPrevObj = quotesMap[gramId] ?: continue
                val tGram = if (gramId == "GRAM_ALTIN") truncgilData?.optJSONObject("GRA") else null
                val buyP = if (tGram != null && tGram.optDouble("Buying", 0.0) > 0) tGram.getDouble("Buying") else calcVal * 0.9985
                val sellP = if (tGram != null && tGram.optDouble("Selling", 0.0) > 0) tGram.getDouble("Selling") else calcVal * 1.0015

                val updated = JSONObject(gramPrevObj.toString())
                updated.put("price", calcVal)
                updated.put("buyPrice", buyP)
                updated.put("sellPrice", sellP)
                updated.put("prevClose", calcPrev)
                updated.put("change", change)
                updated.put("changePercent", changePct)
                updated.put("dayHigh", calcVal * 1.004)
                updated.put("dayLow", calcVal * 0.996)
                updated.put("sparkline", buildSyntheticSparkline(calcVal, changePct, calcVal * 1.004, calcVal * 0.996))
                updated.put("updatedAt", nowIso)
                quotesMap[gramId] = updated
            }
        }

        lastFetchTimeIso = nowIso
        fetchCount += 1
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
        val bSym = quote.optString("binanceSymbol", "")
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
                    if (effectiveYahoo.isNotEmpty() && effectiveYahoo != "null") {
                        val encoded = URLEncoder.encode(effectiveYahoo, "UTF-8")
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
                    } else if (bSym.isNotEmpty() && bSym != "null") {
                        val (bInt, bLim) = when (key) {
                            "1D" -> Pair("30m", 48)
                            "1W" -> Pair("2h", 84)
                            "1M" -> Pair("1d", 31)
                            "6M" -> Pair("1d", 183)
                            "YTD" -> Pair("1d", 240)
                            else -> Pair("1d", 365)
                        }
                        val arr = JSONArray(httpGet("https://api.binance.com/api/v3/klines?symbol=$bSym&interval=$bInt&limit=$bLim"))
                        for (i in 0 until arr.length()) {
                            val row = arr.getJSONArray(i)
                            pts.put(JSONObject().put("t", row.getLong(0)).put("v", row.getString(4).toDouble()))
                        }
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
            conn.setRequestProperty("Accept", "application/json")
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
