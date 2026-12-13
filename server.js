/**
 * CanlıPiyasa - Anlık Piyasa & Veri Toplayıcı Bot Sunucusu (Zero-Ad Prototype)
 * 
 * Kaynaklar:
 * 1. Yahoo Finance v8 Chart API (GC=F, USDTRY=X, EURTRY=X, GBPTRY=X, DX-Y.NYB, ^IXIC, XU100.IS, SI=F, BZ=F, ^GSPC, CHFTRY=X)
 * 2. Truncgil Finans v4 API (Kapalıçarşı / serbest piyasa Gram Altın, Çeyrek Altın, Gümüş TL, Döviz alış/satış)
 * 3. Binance Spot 24hr Ticker & Klines API (Top 50 Kripto Para Birimi anlık + tarihsel grafik/getiri)
 * 4. Otomatik Gram Altın & Gümüş Hesaplama: (Ons * USD/TRY) / 31.1034768
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const PORT = process.env.PORT || 3080;

// Top 50 Kripto Para Tanımı (Binance USDT Çiftleri)
const TOP_50_CRYPTOS = [
  { id: 'BTC_USD', code: 'BTC/USDT', name: 'Bitcoin', binanceSymbol: 'BTCUSDT', decimals: 2, defaultSelected: true },
  { id: 'ETH_USD', code: 'ETH/USDT', name: 'Ethereum', binanceSymbol: 'ETHUSDT', decimals: 2, defaultSelected: true },
  { id: 'BNB_USD', code: 'BNB/USDT', name: 'BNB', binanceSymbol: 'BNBUSDT', decimals: 2, defaultSelected: false },
  { id: 'SOL_USD', code: 'SOL/USDT', name: 'Solana', binanceSymbol: 'SOLUSDT', decimals: 2, defaultSelected: false },
  { id: 'XRP_USD', code: 'XRP/USDT', name: 'Ripple (XRP)', binanceSymbol: 'XRPUSDT', decimals: 4, defaultSelected: false },
  { id: 'DOGE_USD', code: 'DOGE/USDT', name: 'Dogecoin', binanceSymbol: 'DOGEUSDT', decimals: 5, defaultSelected: false },
  { id: 'ADA_USD', code: 'ADA/USDT', name: 'Cardano', binanceSymbol: 'ADAUSDT', decimals: 4, defaultSelected: false },
  { id: 'TRX_USD', code: 'TRX/USDT', name: 'TRON', binanceSymbol: 'TRXUSDT', decimals: 4, defaultSelected: false },
  { id: 'AVAX_USD', code: 'AVAX/USDT', name: 'Avalanche', binanceSymbol: 'AVAXUSDT', decimals: 2, defaultSelected: false },
  { id: 'SHIB_USD', code: 'SHIB/USDT', name: 'Shiba Inu', binanceSymbol: 'SHIBUSDT', decimals: 8, defaultSelected: false },
  { id: 'TON_USD', code: 'TON/USDT', name: 'Toncoin', binanceSymbol: 'TONUSDT', decimals: 3, defaultSelected: false },
  { id: 'LINK_USD', code: 'LINK/USDT', name: 'Chainlink', binanceSymbol: 'LINKUSDT', decimals: 3, defaultSelected: false },
  { id: 'DOT_USD', code: 'DOT/USDT', name: 'Polkadot', binanceSymbol: 'DOTUSDT', decimals: 3, defaultSelected: false },
  { id: 'BCH_USD', code: 'BCH/USDT', name: 'Bitcoin Cash', binanceSymbol: 'BCHUSDT', decimals: 2, defaultSelected: false },
  { id: 'NEAR_USD', code: 'NEAR/USDT', name: 'NEAR Protocol', binanceSymbol: 'NEARUSDT', decimals: 3, defaultSelected: false },
  { id: 'LTC_USD', code: 'LTC/USDT', name: 'Litecoin', binanceSymbol: 'LTCUSDT', decimals: 2, defaultSelected: false },
  { id: 'UNI_USD', code: 'UNI/USDT', name: 'Uniswap', binanceSymbol: 'UNIUSDT', decimals: 3, defaultSelected: false },
  { id: 'ICP_USD', code: 'ICP/USDT', name: 'Internet Computer', binanceSymbol: 'ICPUSDT', decimals: 3, defaultSelected: false },
  { id: 'PEPE_USD', code: 'PEPE/USDT', name: 'Pepe', binanceSymbol: 'PEPEUSDT', decimals: 8, defaultSelected: false },
  { id: 'APT_USD', code: 'APT/USDT', name: 'Aptos', binanceSymbol: 'APTUSDT', decimals: 3, defaultSelected: false },
  { id: 'FET_USD', code: 'FET/USDT', name: 'Artificial Superintelligence', binanceSymbol: 'FETUSDT', decimals: 4, defaultSelected: false },
  { id: 'ETC_USD', code: 'ETC/USDT', name: 'Ethereum Classic', binanceSymbol: 'ETCUSDT', decimals: 2, defaultSelected: false },
  { id: 'XLM_USD', code: 'XLM/USDT', name: 'Stellar', binanceSymbol: 'XLMUSDT', decimals: 4, defaultSelected: false },
  { id: 'SUI_USD', code: 'SUI/USDT', name: 'Sui', binanceSymbol: 'SUIUSDT', decimals: 4, defaultSelected: false },
  { id: 'STX_USD', code: 'STX/USDT', name: 'Stacks', binanceSymbol: 'STXUSDT', decimals: 3, defaultSelected: false },
  { id: 'IMX_USD', code: 'IMX/USDT', name: 'Immutable', binanceSymbol: 'IMXUSDT', decimals: 3, defaultSelected: false },
  { id: 'FIL_USD', code: 'FIL/USDT', name: 'Filecoin', binanceSymbol: 'FILUSDT', decimals: 3, defaultSelected: false },
  { id: 'HBAR_USD', code: 'HBAR/USDT', name: 'Hedera', binanceSymbol: 'HBARUSDT', decimals: 5, defaultSelected: false },
  { id: 'ATOM_USD', code: 'ATOM/USDT', name: 'Cosmos', binanceSymbol: 'ATOMUSDT', decimals: 3, defaultSelected: false },
  { id: 'ARB_USD', code: 'ARB/USDT', name: 'Arbitrum', binanceSymbol: 'ARBUSDT', decimals: 4, defaultSelected: false },
  { id: 'VET_USD', code: 'VET/USDT', name: 'VeChain', binanceSymbol: 'VETUSDT', decimals: 5, defaultSelected: false },
  { id: 'RENDER_USD', code: 'RENDER/USDT', name: 'Render', binanceSymbol: 'RENDERUSDT', decimals: 3, defaultSelected: false },
  { id: 'WIF_USD', code: 'WIF/USDT', name: 'dogwifhat', binanceSymbol: 'WIFUSDT', decimals: 4, defaultSelected: false },
  { id: 'OP_USD', code: 'OP/USDT', name: 'Optimism', binanceSymbol: 'OPUSDT', decimals: 3, defaultSelected: false },
  { id: 'INJ_USD', code: 'INJ/USDT', name: 'Injective', binanceSymbol: 'INJUSDT', decimals: 2, defaultSelected: false },
  { id: 'AAVE_USD', code: 'AAVE/USDT', name: 'Aave', binanceSymbol: 'AAVEUSDT', decimals: 2, defaultSelected: false },
  { id: 'GRT_USD', code: 'GRT/USDT', name: 'The Graph', binanceSymbol: 'GRTUSDT', decimals: 4, defaultSelected: false },
  { id: 'THETA_USD', code: 'THETA/USDT', name: 'Theta Network', binanceSymbol: 'THETAUSDT', decimals: 3, defaultSelected: false },
  { id: 'BONK_USD', code: 'BONK/USDT', name: 'Bonk', binanceSymbol: 'BONKUSDT', decimals: 8, defaultSelected: false },
  { id: 'FLOKI_USD', code: 'FLOKI/USDT', name: 'FLOKI', binanceSymbol: 'FLOKIUSDT', decimals: 7, defaultSelected: false },
  { id: 'ALGO_USD', code: 'ALGO/USDT', name: 'Algorand', binanceSymbol: 'ALGOUSDT', decimals: 4, defaultSelected: false },
  { id: 'SEI_USD', code: 'SEI/USDT', name: 'Sei', binanceSymbol: 'SEIUSDT', decimals: 4, defaultSelected: false },
  { id: 'TIA_USD', code: 'TIA/USDT', name: 'Celestia', binanceSymbol: 'TIAUSDT', decimals: 3, defaultSelected: false },
  { id: 'TAO_USD', code: 'TAO/USDT', name: 'Bittensor', binanceSymbol: 'TAOUSDT', decimals: 2, defaultSelected: false },
  { id: 'ENA_USD', code: 'ENA/USDT', name: 'Ethena', binanceSymbol: 'ENAUSDT', decimals: 4, defaultSelected: false },
  { id: 'JUP_USD', code: 'JUP/USDT', name: 'Jupiter', binanceSymbol: 'JUPUSDT', decimals: 4, defaultSelected: false },
  { id: 'WLD_USD', code: 'WLD/USDT', name: 'Worldcoin', binanceSymbol: 'WLDUSDT', decimals: 3, defaultSelected: false },
  { id: 'PYTH_USD', code: 'PYTH/USDT', name: 'Pyth Network', binanceSymbol: 'PYTHUSDT', decimals: 4, defaultSelected: false },
  { id: 'RUNE_USD', code: 'RUNE/USDT', name: 'THORChain', binanceSymbol: 'RUNEUSDT', decimals: 3, defaultSelected: false },
  { id: 'GALA_USD', code: 'GALA/USDT', name: 'Gala', binanceSymbol: 'GALAUSDT', decimals: 5, defaultSelected: false }
];

// Desteklenen tüm enstrümanların kataloğu
const INSTRUMENT_CATALOG = [
  {
    id: 'ONS_ALTIN',
    code: 'XAU/USD',
    name: 'Ons Altın',
    category: 'Emtia & Altın',
    unit: '$',
    unitPos: 'prefix',
    decimals: 2,
    yahooSymbol: 'GC=F',
    truncgilKey: null,
    feedType: 'LIVE',
    feedNote: 'COMEX Gerçek Zamanlı Vadeli/Spot Akışı',
    defaultSelected: true
  },
  {
    id: 'GRAM_ALTIN',
    code: 'GAU/TRY',
    name: 'Gram Altın',
    category: 'Emtia & Altın',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: null,
    derivedFrom: ['ONS_ALTIN', 'USD_TRY'],
    derivedMultiplier: 1 / 31.1034768,
    truncgilKey: 'GRA',
    feedType: 'LIVE',
    feedNote: 'Anlık Ons × Dolar/TL Hesaplamalı Canlı Kur',
    defaultSelected: true
  },
  {
    id: 'USD_TRY',
    code: 'USD/TRY',
    name: 'ABD Doları',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: 'USDTRY=X',
    truncgilKey: 'USD',
    feedType: 'LIVE',
    feedNote: 'Bankalararası Forex Canlı Akış',
    defaultSelected: true
  },
  {
    id: 'EUR_TRY',
    code: 'EUR/TRY',
    name: 'Euro',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: 'EURTRY=X',
    truncgilKey: 'EUR',
    feedType: 'LIVE',
    feedNote: 'Bankalararası Forex Canlı Akış',
    defaultSelected: true
  },
  {
    id: 'GBP_TRY',
    code: 'GBP/TRY',
    name: 'İngiliz Sterlini',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: 'GBPTRY=X',
    truncgilKey: 'GBP',
    feedType: 'LIVE',
    feedNote: 'Bankalararası Forex Canlı Akış',
    defaultSelected: true
  },
  {
    id: 'DXY',
    code: 'DXY',
    name: 'ABD Dolar Endeksi',
    category: 'Endeks',
    unit: '',
    unitPos: 'suffix',
    decimals: 3,
    yahooSymbol: 'DX-Y.NYB',
    truncgilKey: null,
    feedType: 'LIVE',
    feedNote: 'ICE Gerçek Zamanlı Endeks Akışı',
    defaultSelected: true
  },
  {
    id: 'NASDAQ',
    code: 'IXIC',
    name: 'NASDAQ Composite',
    category: 'Endeks',
    unit: '',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: '^IXIC',
    truncgilKey: null,
    feedType: 'LIVE',
    feedNote: 'NASDAQ Global Endeks Akışı',
    defaultSelected: true
  },
  {
    id: 'BIST100',
    code: 'XU100',
    name: 'BIST 100 Endeksi',
    category: 'Endeks',
    unit: '',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: 'XU100.IS',
    truncgilKey: 'XU100',
    feedType: 'DELAYED_15M',
    feedNote: 'Borsa İstanbul 15 Dk Gecikmeli Standart Yayın',
    defaultSelected: true
  },
  {
    id: 'CEYREK_ALTIN',
    code: 'CEYREK',
    name: 'Çeyrek Altın',
    category: 'Emtia & Altın',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 0,
    yahooSymbol: null,
    derivedFrom: ['ONS_ALTIN', 'USD_TRY'],
    derivedMultiplier: (1 / 31.1034768) * 1.635,
    truncgilKey: 'CEYREKALTIN',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa Canlı Kur',
    defaultSelected: true
  },
  {
    id: 'YARIM_ALTIN',
    code: 'YARIM',
    name: 'Yarım Altın',
    category: 'Emtia & Altın',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 0,
    yahooSymbol: null,
    derivedFrom: ['ONS_ALTIN', 'USD_TRY'],
    derivedMultiplier: (1 / 31.1034768) * 3.27,
    truncgilKey: 'YARIMALTIN',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa Canlı Kur',
    defaultSelected: false
  },
  {
    id: 'TAM_ALTIN',
    code: 'TAM',
    name: 'Tam Altın',
    category: 'Emtia & Altın',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 0,
    yahooSymbol: null,
    derivedFrom: ['ONS_ALTIN', 'USD_TRY'],
    derivedMultiplier: (1 / 31.1034768) * 6.54,
    truncgilKey: 'TAMALTIN',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa Canlı Kur',
    defaultSelected: false
  },
  {
    id: 'CUMHURIYET_ALTINI',
    code: 'CUMHURIYET',
    name: 'Cumhuriyet Altını',
    category: 'Emtia & Altın',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 0,
    yahooSymbol: null,
    derivedFrom: ['ONS_ALTIN', 'USD_TRY'],
    derivedMultiplier: (1 / 31.1034768) * 6.72,
    truncgilKey: 'CUMHURIYETALTINI',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa Canlı Kur',
    defaultSelected: false
  },
  {
    id: 'ONS_GUMUS',
    code: 'XAG/USD',
    name: 'Ons Gümüş',
    category: 'Emtia & Altın',
    unit: '$',
    unitPos: 'prefix',
    decimals: 3,
    yahooSymbol: 'SI=F',
    truncgilKey: null,
    feedType: 'LIVE',
    feedNote: 'COMEX Gerçek Zamanlı Gümüş',
    defaultSelected: true
  },
  {
    id: 'GRAM_GUMUS',
    code: 'XAG/TRY',
    name: 'Gram Gümüş',
    category: 'Emtia & Altın',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: null,
    derivedFrom: ['ONS_GUMUS', 'USD_TRY'],
    derivedMultiplier: 1 / 31.1034768,
    truncgilKey: 'GUMUS',
    feedType: 'LIVE',
    feedNote: 'Anlık Gümüş TL Hesaplamalı Kur',
    defaultSelected: false
  },
  {
    id: 'BRENT',
    code: 'BRENT',
    name: 'Brent Petrol',
    category: 'Emtia & Altın',
    unit: '$',
    unitPos: 'prefix',
    decimals: 2,
    yahooSymbol: 'BZ=F',
    truncgilKey: 'BRENT',
    feedType: 'DELAYED_15M',
    feedNote: 'ICE 15 Dk Gecikmeli Vadeli Kontrat',
    defaultSelected: false
  },
  {
    id: 'SP500',
    code: 'S&P 500',
    name: 'S&P 500 Endeksi',
    category: 'Endeks',
    unit: '',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: '^GSPC',
    truncgilKey: null,
    feedType: 'LIVE',
    feedNote: 'ABD S&P 500 Gerçek Zamanlı Akış',
    defaultSelected: false
  },
  // Genişletilmiş Altın, Kıymetli Maden, Enerji ve Tarım Emtiaları
  {
    id: 'HAS_ALTIN',
    code: 'HAS/TRY',
    name: 'Has Altın',
    category: 'Emtia & Altın',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: null,
    derivedFrom: ['ONS_ALTIN', 'USD_TRY'],
    derivedMultiplier: 1 / 31.1034768,
    truncgilKey: 'HAS',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa Canlı Has Altın Kuru',
    defaultSelected: false
  },
  {
    id: 'ATA_ALTIN',
    code: 'ATA',
    name: 'Ata Altın',
    category: 'Emtia & Altın',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 0,
    yahooSymbol: null,
    derivedFrom: ['ONS_ALTIN', 'USD_TRY'],
    derivedMultiplier: (1 / 31.1034768) * 6.72,
    truncgilKey: 'ATAALTIN',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa Canlı Kur',
    defaultSelected: false
  },
  {
    id: 'RESAT_ALTIN',
    code: 'RESAT',
    name: 'Reşat Altın',
    category: 'Emtia & Altın',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 0,
    yahooSymbol: null,
    derivedFrom: ['ONS_ALTIN', 'USD_TRY'],
    derivedMultiplier: (1 / 31.1034768) * 6.72,
    truncgilKey: 'RESATALTIN',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa Canlı Kur',
    defaultSelected: false
  },
  {
    id: 'HAMIT_ALTIN',
    code: 'HAMIT',
    name: 'Hamit Altın',
    category: 'Emtia & Altın',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 0,
    yahooSymbol: null,
    derivedFrom: ['ONS_ALTIN', 'USD_TRY'],
    derivedMultiplier: (1 / 31.1034768) * 6.72,
    truncgilKey: 'HAMITALTIN',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa Canlı Kur',
    defaultSelected: false
  },
  {
    id: 'GREMSE_ALTIN',
    code: 'GREMSE',
    name: 'Gremse Altın',
    category: 'Emtia & Altın',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 0,
    yahooSymbol: null,
    derivedFrom: ['ONS_ALTIN', 'USD_TRY'],
    derivedMultiplier: (1 / 31.1034768) * 16.35,
    truncgilKey: 'GREMSEALTIN',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa Canlı Kur',
    defaultSelected: false
  },
  {
    id: 'IKIBUCUK_ALTIN',
    code: '2.5 ALTIN',
    name: 'İki Buçuk Altın',
    category: 'Emtia & Altın',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 0,
    yahooSymbol: null,
    derivedFrom: ['ONS_ALTIN', 'USD_TRY'],
    derivedMultiplier: (1 / 31.1034768) * 16.35,
    truncgilKey: 'IKIBUCUKALTIN',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa Canlı Kur',
    defaultSelected: false
  },
  {
    id: 'BESLI_ALTIN',
    code: 'BESLI',
    name: 'Beşli Altın',
    category: 'Emtia & Altın',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 0,
    yahooSymbol: null,
    derivedFrom: ['ONS_ALTIN', 'USD_TRY'],
    derivedMultiplier: (1 / 31.1034768) * 33.6,
    truncgilKey: 'BESLIALTIN',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa Canlı Kur',
    defaultSelected: false
  },
  {
    id: 'ALTIN_22_AYAR',
    code: '22 AYAR',
    name: '22 Ayar Bilezik (Gr)',
    category: 'Emtia & Altın',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: null,
    derivedFrom: ['ONS_ALTIN', 'USD_TRY'],
    derivedMultiplier: (1 / 31.1034768) * 0.916,
    truncgilKey: 'YIA',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa 22 Ayar Gram Kuru',
    defaultSelected: false
  },
  {
    id: 'ALTIN_18_AYAR',
    code: '18 AYAR',
    name: '18 Ayar Altın (Gr)',
    category: 'Emtia & Altın',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: null,
    derivedFrom: ['ONS_ALTIN', 'USD_TRY'],
    derivedMultiplier: (1 / 31.1034768) * 0.75,
    truncgilKey: '18AYARALTIN',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa 18 Ayar Gram Kuru',
    defaultSelected: false
  },
  {
    id: 'ALTIN_14_AYAR',
    code: '14 AYAR',
    name: '14 Ayar Altın (Gr)',
    category: 'Emtia & Altın',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: null,
    derivedFrom: ['ONS_ALTIN', 'USD_TRY'],
    derivedMultiplier: (1 / 31.1034768) * 0.585,
    truncgilKey: '14AYARALTIN',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa 14 Ayar Gram Kuru',
    defaultSelected: false
  },
  {
    id: 'ONS_PLATIN',
    code: 'XPT/USD',
    name: 'Ons Platin',
    category: 'Emtia & Altın',
    unit: '$',
    unitPos: 'prefix',
    decimals: 2,
    yahooSymbol: 'PL=F',
    truncgilKey: null,
    feedType: 'LIVE',
    feedNote: 'NYMEX Gerçek Zamanlı Platin Akışı',
    defaultSelected: false
  },
  {
    id: 'GRAM_PLATIN',
    code: 'XPT/TRY',
    name: 'Gram Platin',
    category: 'Emtia & Altın',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: null,
    derivedFrom: ['ONS_PLATIN', 'USD_TRY'],
    derivedMultiplier: 1 / 31.1034768,
    truncgilKey: 'GPL',
    feedType: 'LIVE',
    feedNote: 'Anlık Ons Platin × Dolar/TL Hesaplamalı Kur',
    defaultSelected: false
  },
  {
    id: 'ONS_PALADYUM',
    code: 'XPD/USD',
    name: 'Ons Paladyum',
    category: 'Emtia & Altın',
    unit: '$',
    unitPos: 'prefix',
    decimals: 2,
    yahooSymbol: 'PA=F',
    truncgilKey: null,
    feedType: 'LIVE',
    feedNote: 'NYMEX Gerçek Zamanlı Paladyum Akışı',
    defaultSelected: false
  },
  {
    id: 'GRAM_PALADYUM',
    code: 'XPD/TRY',
    name: 'Gram Paladyum',
    category: 'Emtia & Altın',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: null,
    derivedFrom: ['ONS_PALADYUM', 'USD_TRY'],
    derivedMultiplier: 1 / 31.1034768,
    truncgilKey: 'PAL',
    feedType: 'LIVE',
    feedNote: 'Anlık Ons Paladyum × Dolar/TL Hesaplamalı Kur',
    defaultSelected: false
  },
  {
    id: 'WTI_PETROL',
    code: 'WTI',
    name: 'ABD Ham Petrolü (WTI)',
    category: 'Emtia & Altın',
    unit: '$',
    unitPos: 'prefix',
    decimals: 2,
    yahooSymbol: 'CL=F',
    truncgilKey: null,
    feedType: 'LIVE',
    feedNote: 'NYMEX Ham Petrol Vadeli Akışı',
    defaultSelected: false
  },
  {
    id: 'DOGALGAZ',
    code: 'NG',
    name: 'Doğalgaz (Henry Hub)',
    category: 'Emtia & Altın',
    unit: '$',
    unitPos: 'prefix',
    decimals: 3,
    yahooSymbol: 'NG=F',
    truncgilKey: null,
    feedType: 'LIVE',
    feedNote: 'NYMEX Doğalgaz Vadeli Akışı',
    defaultSelected: false
  },
  {
    id: 'BENZIN_RBOB',
    code: 'RBOB',
    name: 'RBOB Benzin Kontratı',
    category: 'Emtia & Altın',
    unit: '$',
    unitPos: 'prefix',
    decimals: 4,
    yahooSymbol: 'RB=F',
    truncgilKey: null,
    feedType: 'LIVE',
    feedNote: 'NYMEX Enerji Vadeli Akışı',
    defaultSelected: false
  },
  {
    id: 'KALORIFER_YAKITI',
    code: 'HO',
    name: 'Isınma Yakıtı (Heating Oil)',
    category: 'Emtia & Altın',
    unit: '$',
    unitPos: 'prefix',
    decimals: 4,
    yahooSymbol: 'HO=F',
    truncgilKey: null,
    feedType: 'LIVE',
    feedNote: 'NYMEX Enerji Vadeli Akışı',
    defaultSelected: false
  },
  {
    id: 'BAKIR',
    code: 'HG',
    name: 'Bakır (COMEX)',
    category: 'Emtia & Altın',
    unit: '$',
    unitPos: 'prefix',
    decimals: 4,
    yahooSymbol: 'HG=F',
    truncgilKey: null,
    feedType: 'LIVE',
    feedNote: 'COMEX Endüstriyel Metal Akışı',
    defaultSelected: false
  },
  {
    id: 'ALUMINYUM',
    code: 'ALI',
    name: 'Alüminyum',
    category: 'Emtia & Altın',
    unit: '$',
    unitPos: 'prefix',
    decimals: 2,
    yahooSymbol: 'ALI=F',
    truncgilKey: null,
    feedType: 'DELAYED_15M',
    feedNote: 'COMEX Alüminyum Vadeli Kontratı',
    defaultSelected: false
  },
  {
    id: 'BUGDAY',
    code: 'ZW',
    name: 'Buğday',
    category: 'Emtia & Altın',
    unit: '¢',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: 'ZW=F',
    truncgilKey: null,
    feedType: 'DELAYED_15M',
    feedNote: 'CBOT Tarım Emtia Vadeli Akışı',
    defaultSelected: false
  },
  {
    id: 'MISIR',
    code: 'ZC',
    name: 'Mısır',
    category: 'Emtia & Altın',
    unit: '¢',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: 'ZC=F',
    truncgilKey: null,
    feedType: 'DELAYED_15M',
    feedNote: 'CBOT Tarım Emtia Vadeli Akışı',
    defaultSelected: false
  },
  {
    id: 'SOYA_FASULYESI',
    code: 'ZS',
    name: 'Soya Fasulyesi',
    category: 'Emtia & Altın',
    unit: '¢',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: 'ZS=F',
    truncgilKey: null,
    feedType: 'DELAYED_15M',
    feedNote: 'CBOT Tarım Emtia Vadeli Akışı',
    defaultSelected: false
  },
  {
    id: 'KAHVE',
    code: 'KC',
    name: 'Kahve (Arabica)',
    category: 'Emtia & Altın',
    unit: '¢',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: 'KC=F',
    truncgilKey: null,
    feedType: 'DELAYED_15M',
    feedNote: 'ICE Tarım Emtia Vadeli Akışı',
    defaultSelected: false
  },
  {
    id: 'KAKAO',
    code: 'CC',
    name: 'Kakao',
    category: 'Emtia & Altın',
    unit: '$',
    unitPos: 'prefix',
    decimals: 2,
    yahooSymbol: 'CC=F',
    truncgilKey: null,
    feedType: 'DELAYED_15M',
    feedNote: 'ICE Tarım Emtia Vadeli Akışı',
    defaultSelected: false
  },
  {
    id: 'SEKER',
    code: 'SB',
    name: 'Şeker (#11)',
    category: 'Emtia & Altın',
    unit: '¢',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: 'SB=F',
    truncgilKey: null,
    feedType: 'DELAYED_15M',
    feedNote: 'ICE Tarım Emtia Vadeli Akışı',
    defaultSelected: false
  },
  {
    id: 'PAMUK',
    code: 'CT',
    name: 'Pamuk',
    category: 'Emtia & Altın',
    unit: '¢',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: 'CT=F',
    truncgilKey: null,
    feedType: 'DELAYED_15M',
    feedNote: 'ICE Tarım Emtia Vadeli Akışı',
    defaultSelected: false
  },
  // Genişletilmiş Borsa İstanbul, ABD, Avrupa ve Asya Endeksleri
  {
    id: 'BIST30',
    code: 'XU030',
    name: 'BIST 30 Endeksi',
    category: 'Endeks',
    unit: '',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: 'XU030.IS',
    truncgilKey: null,
    feedType: 'DELAYED_15M',
    feedNote: 'Borsa İstanbul 15 Dk Gecikmeli Standart Yayın',
    defaultSelected: false
  },
  {
    id: 'BIST_BANKA',
    code: 'XBANK',
    name: 'BIST Banka Endeksi',
    category: 'Endeks',
    unit: '',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: 'XBANK.IS',
    truncgilKey: null,
    feedType: 'DELAYED_15M',
    feedNote: 'Borsa İstanbul 15 Dk Gecikmeli Standart Yayın',
    defaultSelected: false
  },
  {
    id: 'BIST_SINAI',
    code: 'XUSIN',
    name: 'BIST Sınai Endeksi',
    category: 'Endeks',
    unit: '',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: 'XUSIN.IS',
    truncgilKey: null,
    feedType: 'DELAYED_15M',
    feedNote: 'Borsa İstanbul 15 Dk Gecikmeli Standart Yayın',
    defaultSelected: false
  },
  {
    id: 'BIST_TEKNOLOJI',
    code: 'XUTEK',
    name: 'BIST Teknoloji Endeksi',
    category: 'Endeks',
    unit: '',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: 'XUTEK.IS',
    truncgilKey: null,
    feedType: 'DELAYED_15M',
    feedNote: 'Borsa İstanbul 15 Dk Gecikmeli Standart Yayın',
    defaultSelected: false
  },
  {
    id: 'DOW_JONES',
    code: 'DJI',
    name: 'Dow Jones Industrial',
    category: 'Endeks',
    unit: '',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: '^DJI',
    truncgilKey: null,
    feedType: 'LIVE',
    feedNote: 'ABD Dow Jones Gerçek Zamanlı Akış',
    defaultSelected: false
  },
  {
    id: 'NASDAQ_100',
    code: 'NDX',
    name: 'NASDAQ 100',
    category: 'Endeks',
    unit: '',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: '^NDX',
    truncgilKey: null,
    feedType: 'LIVE',
    feedNote: 'NASDAQ 100 Teknoloji Endeksi Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'RUSSELL_2000',
    code: 'RUT',
    name: 'Russell 2000',
    category: 'Endeks',
    unit: '',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: '^RUT',
    truncgilKey: null,
    feedType: 'LIVE',
    feedNote: 'ABD Russell 2000 Küçük Ölçekli Şirketler Endeksi',
    defaultSelected: false
  },
  {
    id: 'VIX',
    code: 'VIX',
    name: 'VIX Korku & Volatilite Endeksi',
    category: 'Endeks',
    unit: '',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: '^VIX',
    truncgilKey: null,
    feedType: 'LIVE',
    feedNote: 'CBOE Volatilite Endeksi Akışı',
    defaultSelected: false
  },
  {
    id: 'DAX40',
    code: 'DAX',
    name: 'DAX 40 (Almanya)',
    category: 'Endeks',
    unit: '',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: '^GDAXI',
    truncgilKey: null,
    feedType: 'DELAYED_15M',
    feedNote: 'XETRA Frankfurt 15 Dk Gecikmeli Endeks',
    defaultSelected: false
  },
  {
    id: 'FTSE100',
    code: 'FTSE',
    name: 'FTSE 100 (İngiltere)',
    category: 'Endeks',
    unit: '',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: '^FTSE',
    truncgilKey: null,
    feedType: 'DELAYED_15M',
    feedNote: 'Londra Borsası FTSE 100 Endeksi',
    defaultSelected: false
  },
  {
    id: 'CAC40',
    code: 'CAC 40',
    name: 'CAC 40 (Fransa)',
    category: 'Endeks',
    unit: '',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: '^FCHI',
    truncgilKey: null,
    feedType: 'DELAYED_15M',
    feedNote: 'Euronext Paris 15 Dk Gecikmeli Endeks',
    defaultSelected: false
  },
  {
    id: 'EURO_STOXX50',
    code: 'STOXX50E',
    name: 'Euro Stoxx 50',
    category: 'Endeks',
    unit: '',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: '^STOXX50E',
    truncgilKey: null,
    feedType: 'DELAYED_15M',
    feedNote: 'Euro Bölgesi Mavi Çip Endeksi',
    defaultSelected: false
  },
  {
    id: 'IBEX35',
    code: 'IBEX 35',
    name: 'IBEX 35 (İspanya)',
    category: 'Endeks',
    unit: '',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: '^IBEX',
    truncgilKey: null,
    feedType: 'DELAYED_15M',
    feedNote: 'Madrid Borsası 15 Dk Gecikmeli Endeks',
    defaultSelected: false
  },
  {
    id: 'FTSE_MIB',
    code: 'FTSEMIB',
    name: 'FTSE MIB (İtalya)',
    category: 'Endeks',
    unit: '',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: 'FTSEMIB.MI',
    truncgilKey: null,
    feedType: 'DELAYED_15M',
    feedNote: 'Milano Borsası 15 Dk Gecikmeli Endeks',
    defaultSelected: false
  },
  {
    id: 'AEX_HOLLANDA',
    code: 'AEX',
    name: 'AEX (Hollanda)',
    category: 'Endeks',
    unit: '',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: '^AEX',
    truncgilKey: null,
    feedType: 'DELAYED_15M',
    feedNote: 'Euronext Amsterdam Endeksi',
    defaultSelected: false
  },
  {
    id: 'SMI_ISVICRE',
    code: 'SMI',
    name: 'SMI (İsviçre)',
    category: 'Endeks',
    unit: '',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: '^SSMI',
    truncgilKey: null,
    feedType: 'DELAYED_15M',
    feedNote: 'SIX İsviçre Borsası Endeksi',
    defaultSelected: false
  },
  {
    id: 'NIKKEI225',
    code: 'N225',
    name: 'Nikkei 225 (Japonya)',
    category: 'Endeks',
    unit: '',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: '^N225',
    truncgilKey: null,
    feedType: 'DELAYED_15M',
    feedNote: 'Tokyo Borsası Nikkei 225 Endeksi',
    defaultSelected: false
  },
  {
    id: 'HANG_SENG',
    code: 'HSI',
    name: 'Hang Seng (Hong Kong)',
    category: 'Endeks',
    unit: '',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: '^HSI',
    truncgilKey: null,
    feedType: 'DELAYED_15M',
    feedNote: 'Hong Kong Borsası Hang Seng Endeksi',
    defaultSelected: false
  },
  {
    id: 'SSE_SHANGHAI',
    code: 'SSE',
    name: 'Shanghai Composite (Çin)',
    category: 'Endeks',
    unit: '',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: '000001.SS',
    truncgilKey: null,
    feedType: 'DELAYED_15M',
    feedNote: 'Şanghay Borsası Bileşik Endeksi',
    defaultSelected: false
  },
  {
    id: 'KOSPI',
    code: 'KOSPI',
    name: 'KOSPI (Güney Kore)',
    category: 'Endeks',
    unit: '',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: '^KS11',
    truncgilKey: null,
    feedType: 'DELAYED_15M',
    feedNote: 'Seul Borsası KOSPI Endeksi',
    defaultSelected: false
  },
  {
    id: 'SENSEX',
    code: 'SENSEX',
    name: 'BSE SENSEX (Hindistan)',
    category: 'Endeks',
    unit: '',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: '^BSESN',
    truncgilKey: null,
    feedType: 'DELAYED_15M',
    feedNote: 'Bombay Borsası SENSEX Endeksi',
    defaultSelected: false
  },
  {
    id: 'NIFTY50',
    code: 'NIFTY 50',
    name: 'Nifty 50 (Hindistan)',
    category: 'Endeks',
    unit: '',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: '^NSEI',
    truncgilKey: null,
    feedType: 'DELAYED_15M',
    feedNote: 'Hindistan Ulusal Borsası Nifty 50',
    defaultSelected: false
  },
  {
    id: 'ASX200',
    code: 'ASX 200',
    name: 'S&P/ASX 200 (Avustralya)',
    category: 'Endeks',
    unit: '',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: '^AXJO',
    truncgilKey: null,
    feedType: 'DELAYED_15M',
    feedNote: 'Sidney Borsası ASX 200 Endeksi',
    defaultSelected: false
  },
  {
    id: 'TAIEX',
    code: 'TAIEX',
    name: 'TAIEX (Tayvan)',
    category: 'Endeks',
    unit: '',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: '^TWII',
    truncgilKey: null,
    feedType: 'DELAYED_15M',
    feedNote: 'Tayvan Borsası Teknoloji Ağırlıklı Endeks',
    defaultSelected: false
  },
  {
    id: 'TSX_KANADA',
    code: 'TSX',
    name: 'S&P/TSX Composite (Kanada)',
    category: 'Endeks',
    unit: '',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: '^GSPTSE',
    truncgilKey: null,
    feedType: 'DELAYED_15M',
    feedNote: 'Toronto Borsası Bileşik Endeksi',
    defaultSelected: false
  },
  {
    id: 'BOVESPA',
    code: 'IBOV',
    name: 'Bovespa (Brezilya)',
    category: 'Endeks',
    unit: '',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: '^BVSP',
    truncgilKey: null,
    feedType: 'DELAYED_15M',
    feedNote: 'Sao Paulo Borsası IBOVESPA Endeksi',
    defaultSelected: false
  },
  {
    id: 'IPC_MEKSIKA',
    code: 'IPC',
    name: 'S&P/BMV IPC (Meksika)',
    category: 'Endeks',
    unit: '',
    unitPos: 'suffix',
    decimals: 2,
    yahooSymbol: '^MXX',
    truncgilKey: null,
    feedType: 'DELAYED_15M',
    feedNote: 'Meksika Borsası Ana Endeksi',
    defaultSelected: false
  },
  {
    id: 'CHF_TRY',
    code: 'CHF/TRY',
    name: 'İsviçre Frangı',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: 'CHFTRY=X',
    truncgilKey: 'CHF',
    feedType: 'LIVE',
    feedNote: 'Bankalararası Canlı Akış',
    defaultSelected: false
  },
  // Genişletilmiş Döviz Kurları (TL Kurları + Küresel Majör Pariteler)
  {
    id: 'CAD_TRY',
    code: 'CAD/TRY',
    name: 'Kanada Doları',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: 'CADTRY=X',
    yahooCrossSymbol: 'USDCAD=X',
    truncgilKey: 'CAD',
    feedType: 'LIVE',
    feedNote: 'Bankalararası Forex Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'AUD_TRY',
    code: 'AUD/TRY',
    name: 'Avustralya Doları',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: 'AUDTRY=X',
    yahooCrossMultiplySymbol: 'AUDUSD=X',
    truncgilKey: 'AUD',
    feedType: 'LIVE',
    feedNote: 'Bankalararası Forex Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'JPY_TRY',
    code: 'JPY/TRY',
    name: 'Japon Yeni',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: 'JPYTRY=X',
    yahooCrossSymbol: 'USDJPY=X',
    truncgilKey: 'JPY',
    feedType: 'LIVE',
    feedNote: 'Bankalararası Forex Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'SAR_TRY',
    code: 'SAR/TRY',
    name: 'Suudi Arabistan Riyali',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: null,
    yahooCrossSymbol: 'USDSAR=X',
    truncgilKey: 'SAR',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa & Forex Çapraz Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'AED_TRY',
    code: 'AED/TRY',
    name: 'BAE Dirhemi',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: 'AEDTRY=X',
    yahooCrossSymbol: 'USDAED=X',
    truncgilKey: 'AED',
    feedType: 'LIVE',
    feedNote: 'Bankalararası Forex Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'KWD_TRY',
    code: 'KWD/TRY',
    name: 'Kuveyt Dinarı',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: null,
    yahooCrossSymbol: 'USDKWD=X',
    truncgilKey: 'KWD',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa & Forex Çapraz Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'QAR_TRY',
    code: 'QAR/TRY',
    name: 'Katar Riyali',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: null,
    yahooCrossSymbol: 'USDQAR=X',
    truncgilKey: 'QAR',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa & Forex Çapraz Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'BHD_TRY',
    code: 'BHD/TRY',
    name: 'Bahreyn Dinarı',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: null,
    yahooCrossSymbol: 'USDBHD=X',
    truncgilKey: 'BHD',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa & Forex Çapraz Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'OMR_TRY',
    code: 'OMR/TRY',
    name: 'Umman Riyali',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: null,
    yahooCrossSymbol: 'USDOMR=X',
    truncgilKey: 'OMR',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa & Forex Çapraz Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'AZN_TRY',
    code: 'AZN/TRY',
    name: 'Azerbaycan Manatı',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: null,
    yahooCrossSymbol: 'USDAZN=X',
    truncgilKey: 'AZN',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa & Forex Çapraz Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'RUB_TRY',
    code: 'RUB/TRY',
    name: 'Rus Rublesi',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: null,
    yahooCrossSymbol: 'USDRUB=X',
    truncgilKey: 'RUB',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa & Forex Çapraz Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'CNY_TRY',
    code: 'CNY/TRY',
    name: 'Çin Yuanı',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: null,
    yahooCrossSymbol: 'USDCNY=X',
    truncgilKey: 'CNY',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa & Forex Çapraz Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'SEK_TRY',
    code: 'SEK/TRY',
    name: 'İsveç Kronu',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: null,
    yahooCrossSymbol: 'USDSEK=X',
    truncgilKey: 'SEK',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa & Forex Çapraz Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'NOK_TRY',
    code: 'NOK/TRY',
    name: 'Norveç Kronu',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: null,
    yahooCrossSymbol: 'USDNOK=X',
    truncgilKey: 'NOK',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa & Forex Çapraz Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'DKK_TRY',
    code: 'DKK/TRY',
    name: 'Danimarka Kronu',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: null,
    yahooCrossSymbol: 'USDDKK=X',
    truncgilKey: 'DKK',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa & Forex Çapraz Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'BGN_TRY',
    code: 'BGN/TRY',
    name: 'Bulgar Levası',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: null,
    derivedFrom: ['EUR_TRY'],
    derivedMultiplier: 1 / 1.95583,
    truncgilKey: 'BGN',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'RON_TRY',
    code: 'RON/TRY',
    name: 'Rumen Leyi',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: null,
    yahooCrossSymbol: 'USDRON=X',
    truncgilKey: 'RON',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa & Forex Çapraz Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'PLN_TRY',
    code: 'PLN/TRY',
    name: 'Polonya Zlotisi',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: null,
    yahooCrossSymbol: 'USDPLN=X',
    truncgilKey: 'PLN',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa & Forex Çapraz Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'CZK_TRY',
    code: 'CZK/TRY',
    name: 'Çek Korunası',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: null,
    yahooCrossSymbol: 'USDCZK=X',
    truncgilKey: 'CZK',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa & Forex Çapraz Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'HUF_TRY',
    code: 'HUF/TRY',
    name: 'Macar Forinti',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: null,
    yahooCrossSymbol: 'USDHUF=X',
    truncgilKey: 'HUF',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa & Forex Çapraz Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'SGD_TRY',
    code: 'SGD/TRY',
    name: 'Singapur Doları',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: 'SGDTRY=X',
    yahooCrossSymbol: 'USDSGD=X',
    truncgilKey: 'SGD',
    feedType: 'LIVE',
    feedNote: 'Bankalararası Forex Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'NZD_TRY',
    code: 'NZD/TRY',
    name: 'Yeni Zelanda Doları',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: 'NZDTRY=X',
    yahooCrossMultiplySymbol: 'NZDUSD=X',
    truncgilKey: 'NZD',
    feedType: 'LIVE',
    feedNote: 'Bankalararası Forex Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'HKD_TRY',
    code: 'HKD/TRY',
    name: 'Hong Kong Doları',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: null,
    yahooCrossSymbol: 'USDHKD=X',
    truncgilKey: 'HKD',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa & Forex Çapraz Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'KRW_TRY',
    code: 'KRW/TRY',
    name: 'Güney Kore Wonu',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: null,
    yahooCrossSymbol: 'USDKRW=X',
    truncgilKey: 'KRW',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa & Forex Çapraz Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'INR_TRY',
    code: 'INR/TRY',
    name: 'Hindistan Rupisi',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: null,
    yahooCrossSymbol: 'USDINR=X',
    truncgilKey: 'INR',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa & Forex Çapraz Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'ZAR_TRY',
    code: 'ZAR/TRY',
    name: 'Güney Afrika Randı',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: null,
    yahooCrossSymbol: 'USDZAR=X',
    truncgilKey: 'ZAR',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa & Forex Çapraz Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'MXN_TRY',
    code: 'MXN/TRY',
    name: 'Meksika Pesosu',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: null,
    yahooCrossSymbol: 'USDMXN=X',
    truncgilKey: 'MXN',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa & Forex Çapraz Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'BRL_TRY',
    code: 'BRL/TRY',
    name: 'Brezilya Reali',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: null,
    yahooCrossSymbol: 'USDBRL=X',
    truncgilKey: 'BRL',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa & Forex Çapraz Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'EGP_TRY',
    code: 'EGP/TRY',
    name: 'Mısır Lirası',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: null,
    yahooCrossSymbol: 'USDEGP=X',
    truncgilKey: 'EGP',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa & Forex Çapraz Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'ILS_TRY',
    code: 'ILS/TRY',
    name: 'İsrail Şekeli',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: null,
    yahooCrossSymbol: 'USDILS=X',
    truncgilKey: 'ILS',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa & Forex Çapraz Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'GEL_TRY',
    code: 'GEL/TRY',
    name: 'Gürcistan Larisi',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: null,
    yahooCrossSymbol: 'USDGEL=X',
    truncgilKey: 'GEL',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa & Forex Çapraz Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'KZT_TRY',
    code: 'KZT/TRY',
    name: 'Kazakistan Tengesi',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: null,
    yahooCrossSymbol: 'USDKZT=X',
    truncgilKey: 'KZT',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa & Forex Çapraz Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'UAH_TRY',
    code: 'UAH/TRY',
    name: 'Ukrayna Grivnası',
    category: 'Döviz',
    unit: '₺',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: null,
    yahooCrossSymbol: 'USDUAH=X',
    truncgilKey: 'UAH',
    feedType: 'LIVE',
    feedNote: 'Serbest Piyasa & Forex Çapraz Canlı Akış',
    defaultSelected: false
  },
  // Küresel Majör Pariteler
  {
    id: 'EUR_USD',
    code: 'EUR/USD',
    name: 'Euro / ABD Doları Paritesi',
    category: 'Döviz',
    unit: '$',
    unitPos: 'prefix',
    decimals: 4,
    yahooSymbol: 'EURUSD=X',
    truncgilKey: null,
    feedType: 'LIVE',
    feedNote: 'Küresel Forex Majör Parite Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'GBP_USD',
    code: 'GBP/USD',
    name: 'Sterlin / ABD Doları Paritesi',
    category: 'Döviz',
    unit: '$',
    unitPos: 'prefix',
    decimals: 4,
    yahooSymbol: 'GBPUSD=X',
    truncgilKey: null,
    feedType: 'LIVE',
    feedNote: 'Küresel Forex Majör Parite Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'USD_JPY',
    code: 'USD/JPY',
    name: 'ABD Doları / Japon Yeni',
    category: 'Döviz',
    unit: '¥',
    unitPos: 'prefix',
    decimals: 3,
    yahooSymbol: 'USDJPY=X',
    truncgilKey: null,
    feedType: 'LIVE',
    feedNote: 'Küresel Forex Majör Parite Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'USD_CHF',
    code: 'USD/CHF',
    name: 'ABD Doları / İsviçre Frangı',
    category: 'Döviz',
    unit: 'CHF',
    unitPos: 'suffix',
    decimals: 4,
    yahooSymbol: 'USDCHF=X',
    truncgilKey: null,
    feedType: 'LIVE',
    feedNote: 'Küresel Forex Majör Parite Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'USD_CAD',
    code: 'USD/CAD',
    name: 'ABD Doları / Kanada Doları',
    category: 'Döviz',
    unit: 'CA$',
    unitPos: 'prefix',
    decimals: 4,
    yahooSymbol: 'USDCAD=X',
    truncgilKey: null,
    feedType: 'LIVE',
    feedNote: 'Küresel Forex Majör Parite Canlı Akış',
    defaultSelected: false
  },
  {
    id: 'AUD_USD',
    code: 'AUD/USD',
    name: 'Avustralya Doları / ABD Doları',
    category: 'Döviz',
    unit: '$',
    unitPos: 'prefix',
    decimals: 4,
    yahooSymbol: 'AUDUSD=X',
    truncgilKey: null,
    feedType: 'LIVE',
    feedNote: 'Küresel Forex Majör Parite Canlı Akış',
    defaultSelected: false
  },
  ...TOP_50_CRYPTOS.map((c) => {
    const base = c.binanceSymbol.replace(/USDT$/, '');
    const tvOverride = (base === 'TON' || base === 'VET' || base === 'RUNE')
      ? `BINANCE:${c.binanceSymbol}`
      : `OKX:${c.binanceSymbol}`;
    const cmcOverride = base === 'TON' ? 'GRAM' : base;
    return {
      id: c.id,
      code: c.code,
      name: c.name,
      category: 'Kripto',
      unit: '$',
      unitPos: 'prefix',
      decimals: c.decimals,
      yahooSymbol: null,
      truncgilKey: null,
      tvSymbol: tvOverride,
      cmcSymbol: cmcOverride,
      okxInstId: `${base}-USDT`,
      feedType: 'LIVE',
      feedNote: 'TradingView • CoinMarketCap • OKX 7/24 Canlı Akış',
      defaultSelected: c.defaultSelected
    };
  })
];

// TradingView Global Scanner & Doviz.com Öncelikli Sembol Eşleştirmeleri
// (FX_IDC = Google Finance ile birebir aynı kaynak, TVC = Spot Ons/Endeks, Doviz.com = TR Serbest Piyasa)
const TV_SYMBOL_MAP = {
  ONS_ALTIN: 'TVC:GOLD',
  ONS_GUMUS: 'TVC:SILVER',
  ONS_PLATIN: 'TVC:PLATINUM',
  ONS_PALADYUM: 'TVC:PALLADIUM',
  BRENT: 'TVC:UKOIL',
  WTI_PETROL: 'TVC:USOIL',
  DOGALGAZ: 'NYMEX:NG1!',
  BENZIN_RBOB: 'NYMEX:RB1!',
  KALORIFER_YAKITI: 'NYMEX:HO1!',
  BAKIR: 'COMEX:HG1!',
  ALUMINYUM: 'COMEX:ALI1!',
  BUGDAY: 'CBOT:ZW1!',
  MISIR: 'CBOT:ZC1!',
  SOYA_FASULYESI: 'CBOT:ZS1!',
  KAHVE: 'ICEUS:KC1!',
  KAKAO: 'ICEUS:CC1!',
  SEKER: 'ICEUS:SB1!',
  PAMUK: 'ICEUS:CT1!',
  DXY: 'TVC:DXY',
  NASDAQ: 'NASDAQ:IXIC',
  NASDAQ_100: 'NASDAQ:NDX',
  SP500: 'SP:SPX',
  DOW_JONES: 'DJ:DJI',
  RUSSELL_2000: 'TVC:RUT',
  VIX: 'TVC:VIX',
  BIST100: 'BIST:XU100',
  BIST30: 'BIST:XU030',
  BIST_BANKA: 'BIST:XBANK',
  DAX40: 'XETR:DAX',
  FTSE100: 'TVC:UKX',
  CAC40: 'EURONEXT:PX1',
  EURO_STOXX50: 'TVC:SX5E',
  IBEX35: 'BME:IBC',
  AEX_HOLLANDA: 'EURONEXT:AEX',
  SMI_ISVICRE: 'SIX:SMI',
  NIKKEI225: 'TVC:NI225',
  HANG_SENG: 'TVC:HSI',
  SSE_SHANGHAI: 'SSE:000001',
  KOSPI: 'KRX:KOSPI',
  SENSEX: 'BSE:SENSEX',
  NIFTY50: 'NSE:NIFTY',
  TSX_KANADA: 'TSX:TSX',
  BOVESPA: 'BMFBOVESPA:IBOV',
  IPC_MEKSIKA: 'BMV:ME',
  USD_TRY: 'FX_IDC:USDTRY',
  EUR_TRY: 'FX_IDC:EURTRY',
  GBP_TRY: 'FX_IDC:GBPTRY',
  CHF_TRY: 'FX_IDC:CHFTRY',
  CAD_TRY: 'FX_IDC:CADTRY',
  AUD_TRY: 'FX_IDC:AUDTRY',
  JPY_TRY: 'FX_IDC:JPYTRY',
  AED_TRY: 'FX_IDC:AEDTRY',
  CNY_TRY: 'FX_IDC:CNYTRY',
  SGD_TRY: 'FX_IDC:SGDTRY',
  NZD_TRY: 'FX_IDC:NZDTRY',
  ZAR_TRY: 'FX_IDC:ZARTRY',
  MXN_TRY: 'FX_IDC:MXNTRY',
  EUR_USD: 'FX_IDC:EURUSD',
  GBP_USD: 'FX_IDC:GBPUSD',
  USD_JPY: 'FX_IDC:USDJPY',
  USD_CHF: 'FX_IDC:USDCHF',
  USD_CAD: 'FX_IDC:USDCAD',
  AUD_USD: 'FX_IDC:AUDUSD'
};

const TV_CROSS_MAP = {
  SAR_TRY: 'FX_IDC:USDSAR',
  KWD_TRY: 'FX_IDC:USDKWD',
  QAR_TRY: 'FX_IDC:USDQAR',
  BHD_TRY: 'FX_IDC:USDBHD',
  OMR_TRY: 'FX_IDC:USDOMR',
  AZN_TRY: 'FX_IDC:USDAZN',
  RUB_TRY: 'FX_IDC:USDRUB',
  SEK_TRY: 'FX_IDC:USDSEK',
  NOK_TRY: 'FX_IDC:USDNOK',
  DKK_TRY: 'FX_IDC:USDDKK',
  BGN_TRY: 'FX_IDC:USDBGN',
  RON_TRY: 'FX_IDC:USDRON',
  PLN_TRY: 'FX_IDC:USDPLN',
  CZK_TRY: 'FX_IDC:USDCZK',
  HUF_TRY: 'FX_IDC:USDHUF',
  HKD_TRY: 'FX_IDC:USDHKD',
  KRW_TRY: 'FX_IDC:USDKRW',
  INR_TRY: 'FX_IDC:USDINR',
  BRL_TRY: 'FX_IDC:USDBRL',
  EGP_TRY: 'FX_IDC:USDEGP',
  ILS_TRY: 'FX_IDC:USDILS',
  GEL_TRY: 'FX_IDC:USDGEL',
  KZT_TRY: 'FX_IDC:USDKZT',
  UAH_TRY: 'FX_IDC:USDUAH'
};

const DOVIZ_COM_MAP = {
  // Altın, Gümüş, Platin, Paladyum (altin.doviz.com — Alış/Satış/% Değişim birebir)
  GRAM_ALTIN: 'gram-altin',
  ONS_ALTIN: 'ons',
  CEYREK_ALTIN: 'ceyrek-altin',
  YARIM_ALTIN: 'yarim-altin',
  TAM_ALTIN: 'tam-altin',
  CUMHURIYET_ALTINI: 'cumhuriyet-altini',
  HAS_ALTIN: 'gram-has-altin',
  ATA_ALTIN: 'ata-altin',
  RESAT_ALTIN: 'resat-altin',
  HAMIT_ALTIN: 'hamit-altin',
  GREMSE_ALTIN: 'gremse-altin',
  IKIBUCUK_ALTIN: 'ikibucuk-altin',
  BESLI_ALTIN: 'besli-altin',
  ALTIN_22_AYAR: '22-ayar-bilezik',
  ALTIN_18_AYAR: '18-ayar-altin',
  ALTIN_14_AYAR: '14-ayar-altin',
  GRAM_GUMUS: 'gumus',
  GRAM_PLATIN: 'gram-platin',
  GRAM_PALADYUM: 'gram-paladyum',
  BIST100: 'XU100',
  BRENT: 'BRENT',
  // Tüm TL Döviz Kurları (kur.doviz.com — Alış/Satış/% Değişim birebir)
  USD_TRY: 'USD',
  EUR_TRY: 'EUR',
  GBP_TRY: 'GBP',
  CHF_TRY: 'CHF',
  CAD_TRY: 'CAD',
  AUD_TRY: 'AUD',
  JPY_TRY: 'JPY',
  SAR_TRY: 'SAR',
  AED_TRY: 'AED',
  KWD_TRY: 'KWD',
  QAR_TRY: 'QAR',
  BHD_TRY: 'BHD',
  OMR_TRY: 'OMR',
  AZN_TRY: 'AZN',
  RUB_TRY: 'RUB',
  CNY_TRY: 'CNY',
  SEK_TRY: 'SEK',
  NOK_TRY: 'NOK',
  DKK_TRY: 'DKK',
  BGN_TRY: 'BGN',
  RON_TRY: 'RON',
  PLN_TRY: 'PLN',
  CZK_TRY: 'CZK',
  HUF_TRY: 'HUF',
  SGD_TRY: 'SGD',
  NZD_TRY: 'NZD',
  HKD_TRY: 'HKD',
  KRW_TRY: 'KRW',
  INR_TRY: 'INR',
  ZAR_TRY: 'ZAR',
  MXN_TRY: 'MXN',
  BRL_TRY: 'BRL',
  EGP_TRY: 'EGP',
  ILS_TRY: 'ILS',
  GEL_TRY: 'GEL',
  KZT_TRY: 'KZT',
  UAH_TRY: 'UAH'
};

for (const item of INSTRUMENT_CATALOG) {
  if (!item.tvSymbol && TV_SYMBOL_MAP[item.id]) {
    item.tvSymbol = TV_SYMBOL_MAP[item.id];
  }
  if (!item.tvCrossSymbol && TV_CROSS_MAP[item.id]) {
    item.tvCrossSymbol = TV_CROSS_MAP[item.id];
  }
  if (DOVIZ_COM_MAP[item.id]) {
    item.dovizKey = DOVIZ_COM_MAP[item.id];
  }
}

// Bellekte tutulan son piyasa durumu
let marketState = {
  lastFetchTime: null,
  fetchCount: 0,
  botStatus: 'STARTING',
  sources: {
    tradingview: { ok: false, lastSync: null },
    dovizcom: { ok: false, lastSync: null },
    cmc: { ok: false, lastSync: null },
    okx: { ok: false, lastSync: null },
    truncgil: { ok: false, lastSync: null },
    yahoo: { ok: false, lastSync: null }
  },
  quotes: {}
};

// Tarihsel veri önbelleği (5 dakika TTL)
const historyCache = new Map();
const HISTORY_CACHE_TTL_MS = 5 * 60 * 1000;

for (const item of INSTRUMENT_CATALOG) {
  marketState.quotes[item.id] = {
    ...item,
    price: 0,
    buyPrice: 0,
    sellPrice: 0,
    prevClose: 0,
    change: 0,
    changePercent: 0,
    dayHigh: 0,
    dayLow: 0,
    sparkline: [],
    marketTime: null,
    updatedAt: null
  };
}

async function fetchYahooSymbol(symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=15m&range=1d`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
    signal: AbortSignal.timeout(7000)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const result = data?.chart?.result?.[0];
  if (!result) throw new Error('Empty chart result');

  const meta = result.meta || {};
  const closes = result?.indicators?.quote?.[0]?.close || [];
  const cleanCloses = closes.filter(v => typeof v === 'number' && !isNaN(v));
  const sparkline = cleanCloses.slice(-24);

  const price = meta.regularMarketPrice ?? (cleanCloses.length ? cleanCloses[cleanCloses.length - 1] : 0);
  const prevClose = meta.chartPreviousClose || meta.previousClose || (cleanCloses.length ? cleanCloses[0] : price);
  const change = prevClose ? (price - prevClose) : 0;
  const changePercent = prevClose ? ((price - prevClose) / prevClose) * 100 : (meta.regularMarketChangePercent || 0);

  return {
    price,
    prevClose,
    change,
    changePercent,
    dayHigh: meta.regularMarketDayHigh || (cleanCloses.length ? Math.max(...cleanCloses) : price),
    dayLow: meta.regularMarketDayLow || (cleanCloses.length ? Math.min(...cleanCloses) : price),
    marketTime: meta.regularMarketTime ? meta.regularMarketTime * 1000 : Date.now(),
    sparkline: sparkline.length >= 2 ? sparkline : [prevClose || price, price]
  };
}

async function fetchTruncgilData() {
  const url = 'https://finans.truncgil.com/v4/today.json';
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
    signal: AbortSignal.timeout(7000)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.json();
}

/**
 * 1. TradingView Global Scanner (Tek sorguda Spot Emtia, FX_IDC Döviz, Endeksler ve Top 50 Kripto)
 */
async function fetchTradingViewBatch() {
  const tickers = [...new Set(
    INSTRUMENT_CATALOG.flatMap(i => [i.tvSymbol, i.tvCrossSymbol]).filter(Boolean)
  )];
  if (tickers.length === 0) return {};
  const res = await fetch('https://scanner.tradingview.com/global/scan', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36'
    },
    body: JSON.stringify({
      symbols: { tickers },
      columns: ['close', 'change', 'change_abs', 'high', 'low', 'open']
    }),
    signal: AbortSignal.timeout(7000)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const map = {};
  for (const row of data?.data || []) {
    if (row?.s && Array.isArray(row.d) && typeof row.d[0] === 'number' && row.d[0] > 0) {
      map[row.s] = {
        price: row.d[0],
        changePercent: typeof row.d[1] === 'number' ? row.d[1] : 0,
        change: typeof row.d[2] === 'number' ? row.d[2] : 0,
        dayHigh: typeof row.d[3] === 'number' && row.d[3] > 0 ? row.d[3] : row.d[0],
        dayLow: typeof row.d[4] === 'number' && row.d[4] > 0 ? row.d[4] : row.d[0],
        open: typeof row.d[5] === 'number' && row.d[5] > 0 ? row.d[5] : row.d[0]
      };
    }
  }
  return map;
}

/**
 * 2. Doviz.com Canlı Türkiye Piyasası (Gram Altın, Ons, USD, EUR, GBP, BIST100, Gümüş, Brent)
 */
function parseTurkishNum(str) {
  if (!str) return NaN;
  const cleaned = str.replace(/[^0-9,.-]/g, '').replace(/\./g, '').replace(',', '.');
  return parseFloat(cleaned);
}

function extractDovizSocketMap(html, targetMap) {
  const regex = /data-socket-key="([^"]+)"[^>]*data-socket-attr="(bid|ask|s|c)"[^>]*>([^<]+)</g;
  let m;
  while ((m = regex.exec(html)) !== null) {
    const key = m[1];
    const attr = m[2];
    const val = parseTurkishNum(m[3]);
    if (isNaN(val)) continue;
    if (!targetMap[key]) targetMap[key] = { buyPrice: 0, sellPrice: 0, price: 0, changePercent: null };
    if (attr === 'bid' && val > 0) {
      targetMap[key].buyPrice = val;
    } else if (attr === 'ask' && val > 0) {
      targetMap[key].sellPrice = val;
      targetMap[key].price = val;
    } else if (attr === 's' && val > 0 && targetMap[key].price === 0) {
      targetMap[key].price = val;
      if (targetMap[key].sellPrice === 0) targetMap[key].sellPrice = val;
    } else if (attr === 'c' && targetMap[key].changePercent === null) {
      targetMap[key].changePercent = val;
    }
  }
}

async function fetchDovizComLive() {
  const ts = Date.now();
  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
    'Cache-Control': 'no-cache',
    'Pragma': 'no-cache'
  };
  const [altinRes, kurRes] = await Promise.allSettled([
    fetch(`https://altin.doviz.com/?_t=${ts}`, { headers, signal: AbortSignal.timeout(7000) }).then(r => r.ok ? r.text() : ''),
    fetch(`https://kur.doviz.com/?_t=${ts}`, { headers, signal: AbortSignal.timeout(7000) }).then(r => r.ok ? r.text() : '')
  ]);

  const map = {};
  if (altinRes.status === 'fulfilled' && altinRes.value) extractDovizSocketMap(altinRes.value, map);
  if (kurRes.status === 'fulfilled' && kurRes.value) extractDovizSocketMap(kurRes.value, map);

  for (const key of Object.keys(map)) {
    const entry = map[key];
    if (entry.price === 0 && entry.buyPrice > 0) entry.price = entry.buyPrice;
    if (entry.changePercent === null) entry.changePercent = 0;
  }
  return map;
}

/**
 * 3. CoinMarketCap Public Listing API (Kripto Yedek #1 - Rate limit dostu, IP ban yok)
 */
async function fetchCoinMarketCapTop100() {
  const url = 'https://api.coinmarketcap.com/data-api/v3/cryptocurrency/listing?start=1&limit=120&convert=USD';
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    signal: AbortSignal.timeout(7000)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const map = {};
  for (const coin of data?.data?.cryptoCurrencyList || []) {
    const q = coin?.quotes?.[0];
    if (coin?.symbol && q?.price > 0) {
      if (!map[coin.symbol]) {
        map[coin.symbol] = {
          price: q.price,
          changePercent: typeof q.percentChange24h === 'number' ? q.percentChange24h : 0
        };
      }
    }
  }
  return map;
}

/**
 * 4. OKX Spot Tickers API (Kripto Yedek #2 - Tüm USDT çiftleri tek sorguda)
 */
async function fetchOkxSpotMap() {
  const url = 'https://www.okx.com/api/v5/market/tickers?instType=SPOT';
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    signal: AbortSignal.timeout(7000)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const map = {};
  for (const t of data?.data || []) {
    if (t?.instId && parseFloat(t.last) > 0) {
      const price = parseFloat(t.last);
      const open24h = parseFloat(t.open24h) || price;
      const change = price - open24h;
      const changePercent = open24h ? (change / open24h) * 100 : 0;
      map[t.instId] = {
        price,
        buyPrice: parseFloat(t.bidPx) || price,
        sellPrice: parseFloat(t.askPx) || price,
        prevClose: open24h,
        change,
        changePercent,
        dayHigh: parseFloat(t.high24h) || price,
        dayLow: parseFloat(t.low24h) || price
      };
    }
  }
  return map;
}

function buildSparklineFromChange(currentPrice, changePercent, highPrice, lowPrice) {
  if (!currentPrice) return [0, 0];
  const points = 16;
  const startPrice = currentPrice / (1 + (changePercent || 0) / 100);
  const high = highPrice || Math.max(currentPrice, startPrice) * 1.003;
  const low = lowPrice || Math.min(currentPrice, startPrice) * 0.997;
  const amp = (high - low) * 0.22;
  const arr = [];
  for (let i = 0; i < points; i++) {
    const ratio = i / (points - 1);
    const wave = Math.sin(i * 1.15) * amp;
    const raw = startPrice + (currentPrice - startPrice) * ratio + (i === 0 || i === points - 1 ? 0 : wave);
    const clamped = Math.max(low, Math.min(high, raw));
    arr.push(Number(clamped.toFixed(8)));
  }
  return arr;
}

/**
 * ============================================================================
 * TARİHSEL PERFORMANS & GRAFİK VERİSİ ÇEKİCİ (1G, 1H, 1A, 6A, YTD, 1Y)
 * ============================================================================
 */
async function fetchYahooSeries(symbol, range, interval) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=${interval}&range=${range}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
    signal: AbortSignal.timeout(7000)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const result = data?.chart?.result?.[0];
  if (!result) throw new Error('Empty result');
  const timestamps = result.timestamp || [];
  const closes = result?.indicators?.quote?.[0]?.close || [];
  const meta = result.meta || {};

  const points = [];
  for (let i = 0; i < timestamps.length; i++) {
    const c = closes[i];
    if (typeof c === 'number' && !isNaN(c)) {
      points.push({ t: timestamps[i] * 1000, v: c });
    }
  }
  return { points, prevClose: meta.chartPreviousClose || meta.previousClose || (points[0]?.v ?? 0) };
}

async function fetchYahooFullHistory(symbol, currentPrice) {
  const [intraday1d, intraday5d, daily1y] = await Promise.all([
    fetchYahooSeries(symbol, '1d', '15m').catch(() => ({ points: [], prevClose: currentPrice })),
    fetchYahooSeries(symbol, '5d', '1h').catch(() => ({ points: [], prevClose: currentPrice })),
    fetchYahooSeries(symbol, '1y', '1d').catch(() => ({ points: [], prevClose: currentPrice }))
  ]);

  const dailyPts = daily1y.points;
  const now = Date.now();
  const currentYear = new Date().getFullYear();
  const ytdStartMs = new Date(currentYear, 0, 1).getTime();

  const sliceByDays = (pts, days) => {
    const cutoff = now - days * 24 * 3600 * 1000;
    const filtered = pts.filter(p => p.t >= cutoff);
    return filtered.length >= 2 ? filtered : pts.slice(-Math.max(2, Math.floor(days)));
  };

  const pts1D = intraday1d.points.length >= 2 ? intraday1d.points : sliceByDays(dailyPts, 2);
  const pts1W = intraday5d.points.length >= 2 ? intraday5d.points : sliceByDays(dailyPts, 7);
  const pts1M = sliceByDays(dailyPts, 31);
  const pts6M = sliceByDays(dailyPts, 183);
  const ptsYTD = dailyPts.filter(p => p.t >= ytdStartMs);
  const pts1Y = dailyPts;

  return {
    '1D': buildRangeSummary(pts1D, intraday1d.prevClose, currentPrice),
    '1W': buildRangeSummary(pts1W, pts1W[0]?.v, currentPrice),
    '1M': buildRangeSummary(pts1M, pts1M[0]?.v, currentPrice),
    '6M': buildRangeSummary(pts6M, pts6M[0]?.v, currentPrice),
    'YTD': buildRangeSummary(ptsYTD.length >= 2 ? ptsYTD : pts1Y, (ptsYTD[0] || pts1Y[0])?.v, currentPrice),
    '1Y': buildRangeSummary(pts1Y, pts1Y[0]?.v, currentPrice)
  };
}

async function fetchOkxCandles(instId, bar, limit) {
  const url = `https://www.okx.com/api/v5/market/candles?instId=${encodeURIComponent(instId)}&bar=${bar}&limit=${limit}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    signal: AbortSignal.timeout(7000)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const rows = data?.data || [];
  // OKX en yeniden en eskiye döner, kronolojik sıraya çevir
  return rows
    .map(r => ({ t: parseInt(r[0], 10), v: parseFloat(r[4]) }))
    .filter(p => !isNaN(p.t) && !isNaN(p.v))
    .reverse();
}

async function fetchCryptoFullHistory(okxInstId, cmcSymbol, currentPrice) {
  const [pts1D, pts1W, daily1Y] = await Promise.all([
    fetchOkxCandles(okxInstId, '30m', 48).catch(() => []),
    fetchOkxCandles(okxInstId, '2H', 84).catch(() => []),
    fetchOkxCandles(okxInstId, '1D', 300).catch(() => [])
  ]);

  if (daily1Y.length < 2 && cmcSymbol) {
    // OKX'te olmayan nadir coinler için Yahoo Finance (Örn: TON-USD, RUNE-USD) yedeği
    return await fetchYahooFullHistory(`${cmcSymbol}-USD`, currentPrice);
  }

  const currentYear = new Date().getFullYear();
  const ytdStartMs = new Date(currentYear, 0, 1).getTime();

  const pts1M = daily1Y.slice(-31);
  const pts6M = daily1Y.slice(-183);
  const ptsYTD = daily1Y.filter(p => p.t >= ytdStartMs);

  return {
    '1D': buildRangeSummary(pts1D, pts1D[0]?.v, currentPrice),
    '1W': buildRangeSummary(pts1W, pts1W[0]?.v, currentPrice),
    '1M': buildRangeSummary(pts1M, pts1M[0]?.v, currentPrice),
    '6M': buildRangeSummary(pts6M, pts6M[0]?.v, currentPrice),
    'YTD': buildRangeSummary(ptsYTD.length >= 2 ? ptsYTD : daily1Y, (ptsYTD[0] || daily1Y[0])?.v, currentPrice),
    '1Y': buildRangeSummary(daily1Y, daily1Y[0]?.v, currentPrice)
  };
}

function buildRangeSummary(points, startRef, currentPrice) {
  if (!points || points.length === 0) {
    return {
      startPrice: currentPrice || 0,
      endPrice: currentPrice || 0,
      change: 0,
      changePercent: 0,
      high: currentPrice || 0,
      low: currentPrice || 0,
      points: [{ t: Date.now() - 86400000, v: currentPrice || 0 }, { t: Date.now(), v: currentPrice || 0 }]
    };
  }

  // Maksimum 48 noktaya örnekle (grafik akıcılığı için)
  const maxPts = 48;
  let sampled = points;
  if (points.length > maxPts) {
    sampled = [];
    for (let i = 0; i < maxPts; i++) {
      const idx = Math.min(points.length - 1, Math.round((i / (maxPts - 1)) * (points.length - 1)));
      sampled.push(points[idx]);
    }
  }

  const endPrice = currentPrice || sampled[sampled.length - 1].v;
  // Son noktayı güncel anlık fiyatla senkronla
  sampled = [...sampled.slice(0, -1), { t: Date.now(), v: endPrice }];

  const startPrice = startRef || sampled[0].v || endPrice;
  const change = endPrice - startPrice;
  const changePercent = startPrice ? (change / startPrice) * 100 : 0;
  const vals = sampled.map(p => p.v);

  return {
    startPrice,
    endPrice,
    change,
    changePercent,
    high: Math.max(...vals),
    low: Math.min(...vals),
    points: sampled
  };
}

/**
 * Türetilmiş enstrümanlar için (Gram Altın, Çeyrek, Yarım, Tam, Cumhuriyet, Gram Gümüş, Çapraz Döviz)
 * iki seriyi çarparak veya bölerek tarihsel seri üretir
 */
function combineHistories(histA, histB, multiplier, currentTargetPrice, operation = 'multiply') {
  const ranges = ['1D', '1W', '1M', '6M', 'YTD', '1Y'];
  const out = {};
  for (const r of ranges) {
    const a = histA?.[r];
    const b = histB?.[r];
    if (!a || !a.points?.length) {
      out[r] = buildRangeSummary([], currentTargetPrice, currentTargetPrice);
      continue;
    }
    if (operation === 'scale') {
      const scaledPts = a.points.map(p => ({ t: p.t, v: p.v * multiplier }));
      const startRef = a.startPrice ? a.startPrice * multiplier : scaledPts[0]?.v;
      out[r] = buildRangeSummary(scaledPts, startRef, currentTargetPrice);
      continue;
    }
    if (!b || !b.points?.length) {
      out[r] = buildRangeSummary([], currentTargetPrice, currentTargetPrice);
      continue;
    }
    const len = Math.min(a.points.length, b.points.length);
    const combinedPts = [];
    for (let i = 0; i < len; i++) {
      const idxA = Math.floor((i / len) * a.points.length);
      const idxB = Math.floor((i / len) * b.points.length);
      const valA = a.points[idxA].v;
      const valB = b.points[idxB].v || 1;
      const val = operation === 'divide'
        ? (valA / valB) * multiplier
        : (valA * valB) * multiplier;
      combinedPts.push({
        t: a.points[idxA].t,
        v: val
      });
    }
    const startRef = (a.startPrice && b.startPrice)
      ? (operation === 'divide' ? (a.startPrice / b.startPrice) * multiplier : (a.startPrice * b.startPrice) * multiplier)
      : combinedPts[0]?.v;
    out[r] = buildRangeSummary(combinedPts, startRef, currentTargetPrice);
  }
  return out;
}

async function getInstrumentHistory(instrumentId) {
  const cached = historyCache.get(instrumentId);
  if (cached && (Date.now() - cached.fetchedAt < HISTORY_CACHE_TTL_MS)) {
    return cached.data;
  }

  const item = INSTRUMENT_CATALOG.find(i => i.id === instrumentId);
  const quote = marketState.quotes[instrumentId];
  if (!item || !quote) throw new Error('Enstrüman bulunamadı');

  let rangesData = null;

  if (item.yahooCrossSymbol) {
    // Örn: SAR/TRY veya CAD/TRY = (USD/TRY) / (USD/CAD)
    const [histUsdTry, histUsdCross] = await Promise.all([
      getInstrumentHistory('USD_TRY'),
      fetchYahooFullHistory(item.yahooCrossSymbol, 0)
    ]);
    const qUsdTry = marketState.quotes['USD_TRY']?.price || 1;
    const crossEnd = histUsdCross?.['1D']?.endPrice || 1;
    const rawCrossTry = qUsdTry / crossEnd;
    const effectiveMult = (quote.price > 0 && rawCrossTry > 0) ? (quote.price / rawCrossTry) : 1;
    rangesData = combineHistories(histUsdTry, histUsdCross, effectiveMult, quote.price, 'divide');
  } else if (item.yahooCrossMultiplySymbol) {
    // Örn: AUD/TRY = (USD/TRY) * (AUD/USD)
    const [histUsdTry, histCrossUsd] = await Promise.all([
      getInstrumentHistory('USD_TRY'),
      fetchYahooFullHistory(item.yahooCrossMultiplySymbol, 0)
    ]);
    const qUsdTry = marketState.quotes['USD_TRY']?.price || 1;
    const crossEnd = histCrossUsd?.['1D']?.endPrice || 1;
    const rawCrossTry = qUsdTry * crossEnd;
    const effectiveMult = (quote.price > 0 && rawCrossTry > 0) ? (quote.price / rawCrossTry) : 1;
    rangesData = combineHistories(histUsdTry, histCrossUsd, effectiveMult, quote.price, 'multiply');
  } else if (item.yahooSymbol) {
    rangesData = await fetchYahooFullHistory(item.yahooSymbol, quote.price);
  } else if (item.okxInstId) {
    rangesData = await fetchCryptoFullHistory(item.okxInstId, item.cmcSymbol, quote.price);
  } else if (item.derivedFrom && item.derivedFrom.length === 1) {
    const [idA] = item.derivedFrom;
    const histA = await getInstrumentHistory(idA);
    const qA = marketState.quotes[idA]?.price || 1;
    const effectiveMult = quote.price > 0 ? (quote.price / qA) : item.derivedMultiplier;
    rangesData = combineHistories(histA, null, effectiveMult, quote.price, 'scale');
  } else if (item.derivedFrom && item.derivedFrom.length === 2) {
    const [idA, idB] = item.derivedFrom;
    const [histA, histB] = await Promise.all([
      getInstrumentHistory(idA),
      getInstrumentHistory(idB)
    ]);
    // Serbest piyasa çarpanını güncel fiyata göre kalibre et (Örn: Çeyrek altın işçilik/makas farkı)
    const qA = marketState.quotes[idA]?.price || 1;
    const qB = marketState.quotes[idB]?.price || 1;
    const effectiveMult = quote.price > 0 ? (quote.price / (qA * qB)) : item.derivedMultiplier;
    rangesData = combineHistories(histA, histB, effectiveMult, quote.price, 'multiply');
  }

  if (rangesData) {
    historyCache.set(instrumentId, { fetchedAt: Date.now(), data: rangesData });
  }
  return rangesData;
}

/**
 * Ana Bot Döngüsü
 * Öncelik Sırası:
 * 1. Doviz.com (Türkiye canlı referans: Gram Altın, Ons, USD, EUR, GBP, BIST100, Gram Gümüş, Brent)
 * 2. TradingView Global Scanner (Google Finance ile aynı FX_IDC dövizler, TVC Spot Ons, Dünya Endeksleri, Top 50 Kripto)
 * 3. CoinMarketCap + OKX Spot (Kripto 3 katmanlı yedeklilik — sıfır Binance IP engeli!)
 * 4. Truncgil Serbest Piyasa (Sarrafiye altınlar ve diğer TL dövizler)
 * 5. Yahoo Finance (Sadece TradingView'da olmayan birkaç endeks için yedek)
 */
let isSyncing = false;

async function syncMarketData() {
  if (isSyncing) return;
  isSyncing = true;
  try {
  const nowIso = new Date().toISOString();

  // Sadece TradingView'da karşılığı olmayan birkaç Yahoo endeksini çek (5 sembol)
  const yahooOnlyItems = INSTRUMENT_CATALOG.filter(i => i.yahooSymbol && !i.tvSymbol);
  const yahooResults = {};
  let tvMap = {};
  let dovizMap = {};
  let truncgilData = null;
  let cmcMap = {};
  let okxMap = {};

  await Promise.allSettled([
    (async () => {
      try {
        tvMap = await fetchTradingViewBatch();
        if (Object.keys(tvMap).length > 0) {
          marketState.sources.tradingview = { ok: true, lastSync: nowIso };
        }
      } catch (err) {}
    })(),
    (async () => {
      try {
        dovizMap = await fetchDovizComLive();
        if (Object.keys(dovizMap).length > 0) {
          marketState.sources.dovizcom = { ok: true, lastSync: nowIso };
        }
      } catch (err) {}
    })(),
    (async () => {
      try {
        truncgilData = await fetchTruncgilData();
        marketState.sources.truncgil = { ok: true, lastSync: nowIso };
      } catch (err) {}
    })(),
    (async () => {
      try {
        cmcMap = await fetchCoinMarketCapTop100();
        if (Object.keys(cmcMap).length > 0) {
          marketState.sources.cmc = { ok: true, lastSync: nowIso };
        }
      } catch (err) {}
    })(),
    (async () => {
      try {
        okxMap = await fetchOkxSpotMap();
        if (Object.keys(okxMap).length > 0) {
          marketState.sources.okx = { ok: true, lastSync: nowIso };
        }
      } catch (err) {}
    })(),
    ...yahooOnlyItems.map(async (item) => {
      try {
        yahooResults[item.id] = await fetchYahooSymbol(item.yahooSymbol);
      } catch (err) {}
    })
  ]);

  if (Object.keys(yahooResults).length > 0) {
    marketState.sources.yahoo = { ok: true, lastSync: nowIso };
  }

  for (const item of INSTRUMENT_CATALOG) {
    const prev = marketState.quotes[item.id];
    const tvData = item.tvSymbol ? tvMap[item.tvSymbol] : null;
    const dData = item.dovizKey ? dovizMap[item.dovizKey] : null;
    const tData = truncgilData && item.truncgilKey ? truncgilData[item.truncgilKey] : null;
    const cmcData = item.cmcSymbol ? cmcMap[item.cmcSymbol] : null;
    const okxData = item.okxInstId ? okxMap[item.okxInstId] : null;
    const yData = yahooResults[item.id];

    // A) Kripto Para Birimleri: OKX Spot (anlık tick) -> TradingView -> CoinMarketCap
    if (item.category === 'Kripto') {
      const price = okxData?.price || tvData?.price || cmcData?.price || 0;
      if (price > 0) {
        const changePercent = okxData ? okxData.changePercent : (tvData ? tvData.changePercent : (cmcData?.changePercent || 0));
        const prevClose = okxData?.prevClose || tvData?.open || (price / (1 + changePercent / 100));
        const change = okxData ? okxData.change : (tvData ? tvData.change : (price - prevClose));
        const dayHigh = okxData?.dayHigh || tvData?.dayHigh || Math.max(price, prevClose) * 1.01;
        const dayLow = okxData?.dayLow || tvData?.dayLow || Math.min(price, prevClose) * 0.99;
        const buyPrice = okxData?.buyPrice || Number((price * 0.9998).toFixed(item.decimals));
        const sellPrice = okxData?.sellPrice || Number((price * 1.0002).toFixed(item.decimals));
        const sparkline = (prev.sparkline && prev.sparkline.length >= 16)
          ? [...prev.sparkline.slice(1), price]
          : buildSparklineFromChange(price, changePercent, dayHigh, dayLow);

        marketState.quotes[item.id] = {
          ...prev,
          price,
          buyPrice,
          sellPrice,
          prevClose,
          change,
          changePercent,
          dayHigh,
          dayLow,
          sparkline,
          marketTime: Date.now(),
          updatedAt: nowIso
        };
      }
      continue;
    }

    // B) Doviz.com (altin.doviz.com + kur.doviz.com) Öncelikli — Tüm Altın/Gümüş/Platin/Paladyum & 37 TL Döviz Birebir Alış/Satış/% Değişim
    if (dData && dData.price > 0) {
      const price = dData.price;
      const changePercent = dData.changePercent;
      const prevClose = price / (1 + changePercent / 100);
      const change = price - prevClose;
      const spreadFactor = item.category === 'Döviz' ? 0.0006 : 0.0005;
      const buyPrice = dData.buyPrice > 0 ? dData.buyPrice : (tData?.Buying > 0 ? tData.Buying : Number((price * (1 - spreadFactor)).toFixed(item.decimals)));
      const sellPrice = dData.sellPrice > 0 ? dData.sellPrice : (tData?.Selling > 0 ? tData.Selling : Number((price * (1 + spreadFactor)).toFixed(item.decimals)));
      const dayHigh = tvData?.dayHigh > 0 ? Math.max(tvData.dayHigh, price) : Math.max(price, prevClose) * 1.003;
      const dayLow = tvData?.dayLow > 0 ? Math.min(tvData.dayLow, price) : Math.min(price, prevClose) * 0.997;
      const sparkline = (prev.sparkline && prev.sparkline.length >= 16)
        ? [...prev.sparkline.slice(1), price]
        : buildSparklineFromChange(price, changePercent, dayHigh, dayLow);

      marketState.quotes[item.id] = {
        ...prev,
        price,
        buyPrice,
        sellPrice,
        prevClose,
        change,
        changePercent,
        dayHigh,
        dayLow,
        sparkline,
        marketTime: Date.now(),
        updatedAt: nowIso
      };
      continue;
    }

    // C) TradingView Global Scanner (Küresel Endeksler, Enerji/Tarım Emtiaları, Majör Pariteler ve Doviz.com yedeği)
    if (tvData && tvData.price > 0) {
      const price = tvData.price;
      const spreadFactor = item.category === 'Döviz' ? 0.0008 : 0.0004;
      const buyPrice = tData?.Buying > 0 ? tData.Buying : Number((price * (1 - spreadFactor)).toFixed(item.decimals));
      const sellPrice = tData?.Selling > 0 ? tData.Selling : Number((price * (1 + spreadFactor)).toFixed(item.decimals));
      const prevClose = price - tvData.change;
      const sparkline = (prev.sparkline && prev.sparkline.length >= 16)
        ? [...prev.sparkline.slice(1), price]
        : buildSparklineFromChange(price, tvData.changePercent, tvData.dayHigh, tvData.dayLow);

      marketState.quotes[item.id] = {
        ...prev,
        price,
        buyPrice,
        sellPrice,
        prevClose,
        change: tvData.change,
        changePercent: tvData.changePercent,
        dayHigh: tvData.dayHigh,
        dayLow: tvData.dayLow,
        sparkline,
        marketTime: Date.now(),
        updatedAt: nowIso
      };
      continue;
    }

    // D) Yahoo Finance (Sadece TradingView'da olmayan endeksler için)
    if (yData && yData.price > 0) {
      const spreadFactor = item.category === 'Döviz' ? 0.0008 : 0.0004;
      const buyPrice = tData?.Buying > 0 ? tData.Buying : Number((yData.price * (1 - spreadFactor)).toFixed(item.decimals));
      const sellPrice = tData?.Selling > 0 ? tData.Selling : Number((yData.price * (1 + spreadFactor)).toFixed(item.decimals));

      marketState.quotes[item.id] = {
        ...prev,
        price: yData.price,
        buyPrice,
        sellPrice,
        prevClose: yData.prevClose,
        change: yData.change,
        changePercent: yData.changePercent,
        dayHigh: yData.dayHigh,
        dayLow: yData.dayLow,
        sparkline: yData.sparkline,
        marketTime: yData.marketTime,
        updatedAt: nowIso
      };
      continue;
    }

    // E) Truncgil Türkiye Serbest Piyasa (Sarrafiye altınlar ve diğer TL dövizler)
    if (tData && (tData.Selling > 0 || tData.Buying > 0)) {
      const price = tData.Selling || tData.Buying;
      const changePercent = typeof tData.Change === 'number' ? tData.Change : 0;
      const prevClose = price / (1 + changePercent / 100);
      const change = price - prevClose;

      marketState.quotes[item.id] = {
        ...prev,
        price,
        buyPrice: tData.Buying || price,
        sellPrice: tData.Selling || price,
        prevClose,
        change,
        changePercent,
        dayHigh: Math.max(price, prevClose) * 1.003,
        dayLow: Math.min(price, prevClose) * 0.997,
        sparkline: prev.sparkline?.length > 2 ? [...prev.sparkline.slice(1), price] : buildSparklineFromChange(price, changePercent),
        marketTime: Date.now(),
        updatedAt: nowIso
      };
    }
  }

  // F) Gram Altın, Gram Gümüş, Gram Platin, Gram Paladyum + Sarrafiye Altınlar + Çapraz Dövizler
  const usdQuote = marketState.quotes['USD_TRY'];
  const onsAltinQuote = marketState.quotes['ONS_ALTIN'];

  // F1: TradingView FX_IDC Çapraz Dövizler (Sadece Doviz.com'dan gelmeyen TL kurları için yedek)
  if (usdQuote?.price > 0) {
    for (const item of INSTRUMENT_CATALOG) {
      if (!item.tvCrossSymbol) continue;
      if (item.dovizKey && dovizMap[item.dovizKey]?.price > 0) continue;
      const cross = tvMap[item.tvCrossSymbol];
      if (cross && cross.price > 0) {
        const calcPrice = usdQuote.price / cross.price;
        const calcPrev = (usdQuote.prevClose || usdQuote.price) / (cross.open || cross.price);
        const change = calcPrice - calcPrev;
        const changePercent = calcPrev ? (change / calcPrev) * 100 : 0;
        const prev = marketState.quotes[item.id];
        const tData = truncgilData && item.truncgilKey ? truncgilData[item.truncgilKey] : null;
        marketState.quotes[item.id] = {
          ...prev,
          price: Number(calcPrice.toFixed(item.decimals)),
          buyPrice: tData?.Buying > 0 ? tData.Buying : Number((calcPrice * 0.999).toFixed(item.decimals)),
          sellPrice: tData?.Selling > 0 ? tData.Selling : Number((calcPrice * 1.001).toFixed(item.decimals)),
          prevClose: Number(calcPrev.toFixed(item.decimals)),
          change: Number(change.toFixed(item.decimals)),
          changePercent: Number(changePercent.toFixed(2)),
          dayHigh: Math.max(calcPrice, calcPrev) * 1.003,
          dayLow: Math.min(calcPrice, calcPrev) * 0.997,
          sparkline: prev.sparkline?.length >= 16 ? [...prev.sparkline.slice(1), calcPrice] : buildSparklineFromChange(calcPrice, changePercent),
          marketTime: Date.now(),
          updatedAt: nowIso
        };
      }
    }
  }

  // F2: Gram Altın, Gram Gümüş, Gram Platin, Gram Paladyum (Sadece Doviz.com'dan gelmediyse Spot Ons * USD/TRY ile hesapla)
  for (const [gramId, onsId] of [
    ['GRAM_ALTIN', 'ONS_ALTIN'],
    ['GRAM_GUMUS', 'ONS_GUMUS'],
    ['GRAM_PLATIN', 'ONS_PLATIN'],
    ['GRAM_PALADYUM', 'ONS_PALADYUM']
  ]) {
    const existingGram = marketState.quotes[gramId];
    if (existingGram?.dovizKey && dovizMap[existingGram.dovizKey]?.price > 0) continue;
    const onsItem = marketState.quotes[onsId];
    if (onsItem?.price > 0 && usdQuote?.price > 0) {
      const TROY_OUNCE_GRAMS = 31.1034768;
      const calcVal = (onsItem.price * usdQuote.price) / TROY_OUNCE_GRAMS;
      const calcPrevVal = ((onsItem.prevClose || onsItem.price) * (usdQuote.prevClose || usdQuote.price)) / TROY_OUNCE_GRAMS;
      const change = calcVal - calcPrevVal;
      const changePercent = calcPrevVal ? (change / calcPrevVal) * 100 : 0;

      marketState.quotes[gramId] = {
        ...existingGram,
        price: Number(calcVal.toFixed(2)),
        buyPrice: Number((calcVal * 0.9985).toFixed(2)),
        sellPrice: Number((calcVal * 1.0015).toFixed(2)),
        prevClose: Number(calcPrevVal.toFixed(2)),
        change: Number(change.toFixed(2)),
        changePercent: Number(changePercent.toFixed(2)),
        dayHigh: Number(((onsItem.dayHigh * usdQuote.dayHigh) / TROY_OUNCE_GRAMS).toFixed(2)),
        dayLow: Number(((onsItem.dayLow * usdQuote.dayLow) / TROY_OUNCE_GRAMS).toFixed(2)),
        sparkline: existingGram.sparkline?.length >= 16 ? [...existingGram.sparkline.slice(1), calcVal] : buildSparklineFromChange(calcVal, changePercent),
        marketTime: Date.now(),
        updatedAt: nowIso
      };
    }
  }

  // F3: Sarrafiye Altınlar (Sadece Doviz.com ve Truncgil yoksa canlı Spot Ons × Dolar'dan hesapla)
  if (onsAltinQuote?.price > 0 && usdQuote?.price > 0) {
    for (const item of INSTRUMENT_CATALOG) {
      if (!item.derivedFrom || !item.derivedMultiplier) continue;
      if (item.id === 'GRAM_ALTIN' || item.id === 'GRAM_GUMUS' || item.id === 'GRAM_PLATIN' || item.id === 'GRAM_PALADYUM') continue;
      if (item.dovizKey && dovizMap[item.dovizKey]?.price > 0) continue;
      const tData = truncgilData && item.truncgilKey ? truncgilData[item.truncgilKey] : null;
      if (tData && (tData.Selling > 0 || tData.Buying > 0)) continue;
      if (item.derivedFrom[0] === 'ONS_ALTIN' && item.derivedFrom[1] === 'USD_TRY') {
        const calcVal = onsAltinQuote.price * usdQuote.price * item.derivedMultiplier;
        const calcPrevVal = (onsAltinQuote.prevClose || onsAltinQuote.price) * (usdQuote.prevClose || usdQuote.price) * item.derivedMultiplier;
        const change = calcVal - calcPrevVal;
        const changePercent = calcPrevVal ? (change / calcPrevVal) * 100 : 0;
        const prev = marketState.quotes[item.id];
        marketState.quotes[item.id] = {
          ...prev,
          price: Number(calcVal.toFixed(item.decimals)),
          buyPrice: Number((calcVal * 0.992).toFixed(item.decimals)),
          sellPrice: Number((calcVal * 1.008).toFixed(item.decimals)),
          prevClose: Number(calcPrevVal.toFixed(item.decimals)),
          change: Number(change.toFixed(item.decimals)),
          changePercent: Number(changePercent.toFixed(2)),
          dayHigh: Math.max(calcVal, calcPrevVal) * 1.003,
          dayLow: Math.min(calcVal, calcPrevVal) * 0.997,
          sparkline: prev.sparkline?.length >= 16 ? [...prev.sparkline.slice(1), calcVal] : buildSparklineFromChange(calcVal, changePercent),
          marketTime: Date.now(),
          updatedAt: nowIso
        };
      }
    }
  }

  marketState.lastFetchTime = nowIso;
  marketState.fetchCount += 1;
  marketState.botStatus = 'ACTIVE';
  } finally {
    isSyncing = false;
  }
}

// Ekonomik Takvim Önbelleği (3 dakika TTL)
// Hibrit Motor: TradingView Eksiksiz Değerler (Gerçekleşen/Beklenti/Önceki/Birim) + Doviz.com Türkçe Başlık Eşleştirme + Finans Sözlüğü
let calendarCache = { fetchedAt: 0, events: [] };

const CALENDAR_ALL_COUNTRIES = 'TR,US,EU,DE,GB,FR,IT,ES,CH,JP,CN,CA,AU,KR,IN,BR,RU,MX,ZA,SA,SE,NO,ID,AR';

const CAL_COUNTRY_NAMES_TR = {
  TR: 'Türkiye', US: 'ABD', EU: 'Euro Bölgesi', DE: 'Almanya', GB: 'İngiltere',
  FR: 'Fransa', IT: 'İtalya', ES: 'İspanya', CH: 'İsviçre', JP: 'Japonya',
  CN: 'Çin', CA: 'Kanada', AU: 'Avustralya', KR: 'Güney Kore', IN: 'Hindistan',
  BR: 'Brezilya', RU: 'Rusya', MX: 'Meksika', ZA: 'Güney Afrika', SA: 'Suudi Arabistan',
  SE: 'İsveç', NO: 'Norveç', ID: 'Endonezya', AR: 'Arjantin'
};

const TR_MONTHS = {
  'Ocak': 0, 'Şubat': 1, 'Mart': 2, 'Nisan': 3, 'Mayıs': 4, 'Haziran': 5,
  'Temmuz': 6, 'Ağustos': 7, 'Eylül': 8, 'Ekim': 9, 'Kasım': 10, 'Aralık': 11
};

function decodeHtmlEntities(str) {
  if (!str) return '';
  return str
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatCalendarNumberTr(val, unit, scale) {
  if (val === null || val === undefined || val === '' || isNaN(Number(val))) return '';
  const num = Number(val);
  const absNum = Math.abs(num);
  const isNeg = num < 0;
  const maxFrac = absNum >= 100 ? 1 : (absNum >= 10 ? 2 : 3);
  const formattedAbs = absNum.toLocaleString('tr-TR', {
    minimumFractionDigits: unit === '%' && Number.isInteger(absNum) ? 1 : 0,
    maximumFractionDigits: maxFrac
  });
  const sign = isNeg ? '-' : '';
  const sc = scale && scale !== 'null' ? scale : '';
  if (unit === '%') {
    return `${sign}%${formattedAbs}`;
  }
  const suffix = sc || (unit && unit !== 'null' ? unit : '');
  return `${sign}${formattedAbs}${suffix}`;
}

const CAL_TITLE_EXACT_TR = {
  'Interest Rate': 'Faiz Oranı Kararı',
  'Fed Interest Rate Decision': 'Fed Faiz Oranı Kararı',
  'Interest Rate Decision': 'Faiz Oranı Kararı',
  'ECB Interest Rate Decision': 'ECB Faiz Oranı Kararı',
  'BOE Interest Rate Decision': 'BoE Faiz Oranı Kararı',
  'Interest Rate on Reserve Balances': 'Rezerv Bakiyeleri Faiz Oranı',
  'Interest Rate Projection - 1st Yr': 'Faiz Oranı Tahmini - 1. Yıl',
  'Interest Rate Projection - 2nd Yr': 'Faiz Oranı Tahmini - 2. Yıl',
  'Interest Rate Projection - 3rd Yr': 'Faiz Oranı Tahmini - 3. Yıl',
  'Interest Rate Projection - Longer': 'Faiz Oranı Tahmini - Uzun Vadeli',
  'Interest Rate Projection - Current': 'Faiz Oranı Tahmini - Güncel',
  'FOMC Statement': 'FOMC Açıklaması',
  'FOMC Press Conference': 'FOMC Basın Toplantısı',
  'Existing Home Sales': 'İkinci El Konut Satışları',
  'Existing Home Sales MoM': 'İkinci El Konut Satışları (Aylık)',
  'New Home Sales': 'Yeni Konut Satışları',
  'New Home Sales MoM': 'Yeni Konut Satışları (Aylık)',
  'Pending Home Sales MoM': 'Askıdaki Konut Satışları (Aylık)',
  'API Crude Oil Stock Change': 'API Haftalık Ham Petrol Stokları',
  'API Cushing Number': 'API Cushing Ham Petrol Stokları',
  'API Gasoline Stocks': 'API Benzin Stokları',
  'API Distillate Stocks': 'API Distile Yakıt Stokları',
  'API Heating Oil': 'API Isınma Yakıtı Stokları',
  'API Crude Imports': 'API Ham Petrol İthalatı',
  'API Product Imports': 'API Petrol Ürünü İthalatı',
  'API Crude Runs': 'API Rafineri Ham Petrol İşleme',
  'EIA Crude Oil Stocks Change': 'EIA Ham Petrol Stokları',
  'EIA Cushing Crude Oil Stocks Change': 'EIA Cushing Ham Petrol Stokları',
  'EIA Gasoline Stocks Change': 'EIA Benzin Stokları',
  'EIA Distillate Stocks Change': 'EIA Distile Yakıt Stokları',
  'EIA Heating Oil Stocks Change': 'EIA Isınma Yakıtı Stokları',
  'EIA Crude Oil Imports Change': 'EIA Ham Petrol İthalatı',
  'EIA Crude Oil Exports Change': 'EIA Ham Petrol İhracatı',
  'EIA Refinery Crude Runs Change': 'EIA Rafineri Ham Petrol İşleme',
  'EIA Refinery Utilization Change': 'EIA Rafineri Kapasite Kullanımı',
  'EIA Ethanol Production': 'EIA Etanol Üretimi',
  'EIA Ethanol Stocks': 'EIA Etanol Stokları',
  'EIA Gasoline Production Change': 'EIA Benzin Üretimi',
  'EIA Distillate Fuel Production Change': 'EIA Distile Yakıt Üretimi',
  'EIA Product Imports Change': 'EIA Petrol Ürünü İthalatı',
  'Initial Jobless Claims': 'İşsizlik Haklarından Yararlanma Başvuruları',
  'Continuing Jobless Claims': 'Devam Eden İşsizlik Başvuruları',
  'Non Farm Payrolls': 'Tarım Dışı İstihdam',
  'Unemployment Rate': 'İşsizlik Oranı',
  'Inflation Rate YoY': 'Enflasyon Oranı (TÜFE - Yıllık)',
  'Inflation Rate MoM': 'Enflasyon Oranı (TÜFE - Aylık)',
  'Core Inflation Rate YoY': 'Çekirdek Enflasyon (Yıllık)',
  'Core Inflation Rate MoM': 'Çekirdek Enflasyon (Aylık)',
  'CPI': 'Tüketici Fiyat Endeksi (TÜFE)',
  'Core CPI': 'Çekirdek TÜFE',
  'PPI YoY': 'Üretici Fiyat Endeksi (ÜFE - Yıllık)',
  'PPI MoM': 'Üretici Fiyat Endeksi (ÜFE - Aylık)',
  'Core PPI YoY': 'Çekirdek ÜFE (Yıllık)',
  'Core PPI MoM': 'Çekirdek ÜFE (Aylık)',
  'GDP Growth Rate QoQ': 'GSYH Büyüme Oranı (Çeyreklik)',
  'GDP Growth Rate YoY': 'GSYH Büyüme Oranı (Yıllık)',
  'GDP MoM': 'GSYH (Aylık)',
  'Retail Sales MoM': 'Perakende Satışlar (Aylık)',
  'Retail Sales YoY': 'Perakende Satışlar (Yıllık)',
  'Core Retail Sales MoM': 'Çekirdek Perakende Satışlar (Aylık)',
  'Industrial Production MoM': 'Sanayi Üretimi (Aylık)',
  'Industrial Production YoY': 'Sanayi Üretimi (Yıllık)',
  'Trade Balance': 'Dış Ticaret Dengesi',
  'Balance of Trade': 'Dış Ticaret Dengesi',
  'Current Account': 'Cari İşlemler Dengesi',
  'Wholesale Inventories MoM': 'Toptan Stoklar (Aylık)',
  'Wholesale Sales MoM': 'Toptan Satışlar (Aylık)',
  'Consumer Confidence': 'Tüketici Güveni',
  'Michigan Consumer Sentiment': 'Michigan Tüketici Hissiyatı',
  'Manufacturing PMI': 'İmalat PMI',
  'Services PMI': 'Hizmet PMI',
  'Composite PMI': 'Bileşik PMI',
  'Building Permits': 'İnşaat İzinleri',
  'Housing Starts': 'Konut Başlangıçları',
  'Durable Goods Orders MoM': 'Dayanıklı Mal Siparişleri (Aylık)',
  'MBA 30-Year Mortgage Rate': 'MBA 30 Yıllık Mortgage Faizi',
  'MBA Mortgage Applications': 'MBA Mortgage Başvuruları',
  'MBA Purchase Index': 'MBA Konut Satın Alma Endeksi',
  'MBA Mortgage Market Index': 'MBA Mortgage Piyasası Endeksi',
  'MBA Mortgage Refinance Index': 'MBA Yeniden Finansman Endeksi'
};

function translateEventTitleToTr(rawTitle) {
  if (!rawTitle) return '';
  let t = rawTitle.replace(/^United States-EIA OIL STOCKS-/i, '').replace(/\*+$/, '').trim();
  if (CAL_TITLE_EXACT_TR[t]) return CAL_TITLE_EXACT_TR[t];

  // Parçalı finansal terim çevirileri
  const replacements = [
    [/\bMoM\b/g, '(Aylık)'],
    [/\bYoY\b/g, '(Yıllık)'],
    [/\bQoQ\b/g, '(Çeyreklik)'],
    [/\bPrelim\b/gi, '(Öncü)'],
    [/\bFinal\b/gi, '(Nihai)'],
    [/\bFlash\b/gi, '(Öncü)'],
    [/\bInterest Rate Decision\b/gi, 'Faiz Oranı Kararı'],
    [/\bInterest Rate\b/gi, 'Faiz Oranı'],
    [/\bInflation Rate\b/gi, 'Enflasyon Oranı (TÜFE)'],
    [/\bCore Inflation\b/gi, 'Çekirdek Enflasyon'],
    [/\bUnemployment Rate\b/gi, 'İşsizlik Oranı'],
    [/\bIndustrial Production\b/gi, 'Sanayi Üretimi'],
    [/\bRetail Sales\b/gi, 'Perakende Satışlar'],
    [/\bTrade Balance\b/gi, 'Dış Ticaret Dengesi'],
    [/\bBalance of Trade\b/gi, 'Dış Ticaret Dengesi'],
    [/\bCurrent Account\b/gi, 'Cari İşlemler Dengesi'],
    [/\bConsumer Confidence\b/gi, 'Tüketici Güveni'],
    [/\bConsumer Sentiment\b/gi, 'Tüketici Hissiyatı'],
    [/\bBusiness Confidence\b/gi, 'İş Dünyası Güveni'],
    [/\bManufacturing PMI\b/gi, 'İmalat PMI'],
    [/\bServices PMI\b/gi, 'Hizmet PMI'],
    [/\bComposite PMI\b/gi, 'Bileşik PMI'],
    [/\bGDP\b/g, 'GSYH'],
    [/\bCPI\b/g, 'TÜFE'],
    [/\bPPI\b/g, 'ÜFE'],
    [/\bCore\b/gi, 'Çekirdek'],
    [/\bCrude Oil\b/gi, 'Ham Petrol'],
    [/\bGasoline\b/gi, 'Benzin'],
    [/\bStocks Change\b/gi, 'Stok Değişimi'],
    [/\bInventories\b/gi, 'Stokları'],
    [/\bBond Auction\b/gi, 'Tahvil İhalesi'],
    [/\bBill Auction\b/gi, 'Bono İhalesi'],
    [/\bExports\b/gi, 'İhracat'],
    [/\bImports\b/gi, 'İthalat'],
    [/\bBudget Balance\b/gi, 'Bütçe Dengesi'],
    [/\bCentral Bank\b/gi, 'Merkez Bankası'],
    [/\bEmployment Change\b/gi, 'İstihdam Değişimi'],
    [/\bWage Growth\b/gi, 'Ücret Artışı'],
    [/\bAverage Hourly Earnings\b/gi, 'Ortalama Saatlik Kazançlar'],
    [/\bHouse Price Index\b/gi, 'Konut Fiyat Endeksi'],
    [/\bFactory Orders\b/gi, 'Fabrika Siparişleri'],
    [/\bMortgage\b/gi, 'Mortgage'],
    [/\bRate\b/gi, 'Oranı'],
    [/\bIndex\b/gi, 'Endeksi'],
    [/\bChange\b/gi, 'Değişimi'],
    [/\bSales\b/gi, 'Satışları'],
    [/\bProduction\b/gi, 'Üretimi'],
    [/\bSpeech\b/gi, 'Konuşması'],
    [/\bMinutes\b/gi, 'Tutanakları']
  ];

  for (const [regex, tr] of replacements) {
    t = t.replace(regex, tr);
  }
  return t.replace(/\s+/g, ' ').trim();
}

function parseDovizTitlesLookup(html) {
  // Doviz.com'dan (dateKey|time|country -> [{ title, numActual, numPrev }]) haritası çıkar
  const lookup = new Map();
  const dateHeaderRegex = /<div class="text-center mt-8 mb-8 text-bold">([^<]+)<\/div>/g;
  const sections = [];
  let match;
  while ((match = dateHeaderRegex.exec(html)) !== null) {
    sections.push({ dateText: match[1].trim(), startIdx: match.index + match[0].length });
  }

  for (let s = 0; s < sections.length; s++) {
    const sec = sections[s];
    const endIdx = s + 1 < sections.length ? sections[s + 1].startIdx : html.length;
    const chunk = html.slice(sec.startIdx, endIdx);
    const dm = sec.dateText.match(/(\d{1,2})\s+([A-Za-zÇĞİÖŞÜçğıöşü]+)\s+(\d{4})/);
    if (!dm) continue;
    const monthIdx = TR_MONTHS[dm[2]];
    if (monthIdx === undefined) continue;
    const dateKey = `${dm[3]}-${String(monthIdx + 1).padStart(2, '0')}-${String(parseInt(dm[1], 10)).padStart(2, '0')}`;

    const trRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/g;
    let trMatch;
    while ((trMatch = trRegex.exec(chunk)) !== null) {
      const tr = trMatch[1];
      const timeM = tr.match(/<td class="time">([^<]*)<\/td>/);
      const regionM = tr.match(/country_flags\/([a-z]+)\.png"[^>]*>([^<]+)<\/td>/);
      if (!timeM || !regionM) continue;
      const timeStr = timeM[1].trim() || '00:00';
      const countryCode = regionM[1].trim().toUpperCase();
      const tds = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(m =>
        decodeHtmlEntities(m[1].replace(/<[^>]+>/g, ''))
      );
      if (tds.length < 7 || !tds[3]) continue;
      const key = `${dateKey}|${timeStr}|${countryCode}`;
      if (!lookup.has(key)) lookup.set(key, []);
      const numA = parseTurkishNum(tds[4]);
      const numP = parseTurkishNum(tds[6]);
      lookup.get(key).push({ title: tds[3], numA, numP });
    }
  }
  return lookup;
}

const trTitleCache = new Map();

function polishTurkishFinanceTitle(str) {
  if (!str) return '';
  return str
    .replace(/\bMoM\b/g, '(Aylık)')
    .replace(/\bYoY\b/g, '(Yıllık)')
    .replace(/\bQoQ\b/g, '(Çeyreklik)')
    .replace(/\bNSA\b/g, '(Mev. Arındırılmamış)')
    .replace(/\bSA\b/g, '(Mev. Arındırılmış)')
    .replace(/\bCPI\b/g, 'TÜFE')
    .replace(/\bPPI\b/g, 'ÜFE')
    .replace(/\bGDP\b/g, 'GSYH')
    .replace(/Endüstriyel Üretim/gi, 'Sanayi Üretimi')
    .replace(/Müzayedesi/gi, 'İhalesi')
    .replace(/Geç Likidite Pencere Oranı/gi, 'Geç Likidite Penceresi Faiz Oranı')
    .replace(/\(\s*\(([^)]+)\)\s*\)/g, '($1)')
    .replace(/\s+/g, ' ')
    .trim();
}

async function batchTranslateTitlesToTr(titles) {
  const unique = [...new Set(titles.filter(t => t && !trTitleCache.has(t)))];
  if (unique.length === 0) return;

  // 35'erli gruplar halinde paralel çevir (~200ms)
  const chunkSize = 35;
  const chunks = [];
  for (let i = 0; i < unique.length; i += chunkSize) {
    chunks.push(unique.slice(i, i + chunkSize));
  }

  await Promise.allSettled(chunks.map(async (chunk) => {
    try {
      const joined = chunk.join('\n');
      const url = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=tr&dt=t&q=' + encodeURIComponent(joined);
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(7000)
      });
      if (!res.ok) return;
      const data = await res.json();
      const translatedFull = (data?.[0] || []).map(x => x?.[0] || '').join('');
      const lines = translatedFull.split('\n');
      if (lines.length === chunk.length) {
        for (let i = 0; i < chunk.length; i++) {
          const polished = polishTurkishFinanceTitle(lines[i]);
          if (polished) trTitleCache.set(chunk[i], polished);
        }
      }
    } catch (err) {}
  }));
}

async function fetchEconomicCalendar(force = false) {
  const now = Date.now();
  if (!force && calendarCache.events.length > 0 && (now - calendarCache.fetchedAt < 3 * 60 * 1000)) {
    return calendarCache.events;
  }

  const from = new Date(now - 7 * 86400000).toISOString();
  const to = new Date(now + 21 * 86400000).toISOString();
  const tvUrl = `https://economic-calendar.tradingview.com/events?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&countries=${CALENDAR_ALL_COUNTRIES}`;

  const [tvRes, dovizRes] = await Promise.allSettled([
    fetch(tvUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
        'Origin': 'https://www.tradingview.com',
        'Referer': 'https://www.tradingview.com/'
      },
      signal: AbortSignal.timeout(8000)
    }).then(r => r.ok ? r.json() : null),
    fetch(`https://www.doviz.com/ekonomik-takvim?_t=${now}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
        'Accept-Language': 'tr-TR,tr;q=0.9'
      },
      signal: AbortSignal.timeout(8000)
    }).then(r => r.ok ? r.text() : '')
  ]);

  const rawTv = tvRes.status === 'fulfilled' && Array.isArray(tvRes.value?.result) ? tvRes.value.result : [];
  const dovizHtml = dovizRes.status === 'fulfilled' ? (dovizRes.value || '') : '';
  const dovizLookup = dovizHtml ? parseDovizTitlesLookup(dovizHtml) : new Map();

  // Önce tüm benzersiz İngilizce başlıkları tespit et ve tek seferde toplu Türkçeye çevir
  const pendingToTranslate = [];
  const prelim = [];

  for (const e of rawTv) {
    if (!e || !e.date || !e.title || !e.country) continue;
    const dObj = new Date(e.date);
    const trMs = dObj.getTime() + 3 * 3600 * 1000;
    const trDate = new Date(trMs);
    const dateKey = `${trDate.getUTCFullYear()}-${String(trDate.getUTCMonth() + 1).padStart(2, '0')}-${String(trDate.getUTCDate()).padStart(2, '0')}`;
    const timeStr = `${String(trDate.getUTCHours()).padStart(2, '0')}:${String(trDate.getUTCMinutes()).padStart(2, '0')}`;

    const rawImp = typeof e.importance === 'number' ? e.importance : 0;
    const importance = rawImp >= 1 ? 3 : (rawImp === 0 ? 2 : 1);

    const cleanRawTitle = e.title.replace(/^United States-EIA OIL STOCKS-/i, '').replace(/\*+$/, '').trim();
    let trTitle = CAL_TITLE_EXACT_TR[cleanRawTitle] || '';

    if (!trTitle) {
      const candidates = dovizLookup.get(`${dateKey}|${timeStr}|${e.country}`) || [];
      if (candidates.length === 1) {
        trTitle = candidates[0].title;
      } else if (candidates.length > 0) {
        const matched = candidates.find(c =>
          (typeof e.actual === 'number' && !isNaN(c.numA) && Math.abs(c.numA - e.actual) < 0.02) ||
          (typeof e.previous === 'number' && !isNaN(c.numP) && Math.abs(c.numP - e.previous) < 0.02)
        );
        if (matched) trTitle = matched.title;
      }
    }

    if (!trTitle) {
      if (trTitleCache.has(cleanRawTitle)) {
        trTitle = trTitleCache.get(cleanRawTitle);
      } else {
        pendingToTranslate.push(cleanRawTitle);
      }
    }

    prelim.push({ e, dateKey, timeStr, importance, cleanRawTitle, trTitle });
  }

  if (pendingToTranslate.length > 0) {
    await batchTranslateTitlesToTr(pendingToTranslate);
  }

  const events = prelim.map(({ e, dateKey, timeStr, importance, cleanRawTitle, trTitle }) => {
    const finalTitle = polishTurkishFinanceTitle(
      trTitle || trTitleCache.get(cleanRawTitle) || translateEventTitleToTr(cleanRawTitle)
    );
    return {
      id: String(e.id || `${dateKey}|${timeStr}|${e.country}|${finalTitle}`),
      dateKey,
      date: e.date,
      time: timeStr,
      country: e.country,
      countryName: CAL_COUNTRY_NAMES_TR[e.country] || e.country,
      importance,
      title: finalTitle,
      actual: formatCalendarNumberTr(e.actual, e.unit, e.scale),
      forecast: formatCalendarNumberTr(e.forecast, e.unit, e.scale),
      previous: formatCalendarNumberTr(e.previous, e.unit, e.scale)
    };
  });

  events.sort((a, b) => a.date.localeCompare(b.date));
  if (events.length > 0) {
    calendarCache = { fetchedAt: now, events };
  }
  return calendarCache.events;
}

syncMarketData().catch(console.error);
setInterval(() => {
  syncMarketData().catch(console.error);
}, 5000);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

const PUBLIC_ROOT = path.resolve(__dirname, 'public');

// Önceden serileştirilmiş & Gzip'lenmiş yüksek hızlı /api/market önbelleği
let marketPayloadCache = {
  fetchCount: -1,
  fullRaw: null,
  fullGzip: null,
  slimRaw: null,
  slimGzip: null
};

function sendBufferWithGzip(req, res, statusCode, contentType, rawBuffer, preGzippedBuffer = null) {
  const acceptEnc = req.headers['accept-encoding'] || '';
  const headers = {
    'Content-Type': contentType,
    'Vary': 'Accept-Encoding'
  };
  if (acceptEnc.includes('gzip') && rawBuffer.length > 512) {
    const gz = preGzippedBuffer || zlib.gzipSync(rawBuffer, { level: 6 });
    headers['Content-Encoding'] = 'gzip';
    res.writeHead(statusCode, headers);
    res.end(gz);
    return;
  }
  res.writeHead(statusCode, headers);
  res.end(rawBuffer);
}

function sendJsonResponse(req, res, statusCode, obj) {
  const buf = Buffer.from(JSON.stringify(obj), 'utf8');
  sendBufferWithGzip(req, res, statusCode, 'application/json; charset=utf-8', buf);
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(req.url, `http://localhost:${PORT}`);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  if (parsedUrl.pathname === '/api/market') {
    if (parsedUrl.searchParams.get('force') === '1') {
      await syncMarketData().catch(() => {});
    }
    const slim = parsedUrl.searchParams.get('slim') === '1';
    if (marketPayloadCache.fetchCount !== marketState.fetchCount || !marketPayloadCache.fullRaw) {
      const base = {
        ok: true,
        serverTime: new Date().toISOString(),
        botStatus: marketState.botStatus,
        lastFetchTime: marketState.lastFetchTime,
        fetchCount: marketState.fetchCount,
        sources: marketState.sources,
        quotes: marketState.quotes
      };
      const slimBuf = Buffer.from(JSON.stringify(base), 'utf8');
      const fullBuf = Buffer.from(JSON.stringify({ ...base, catalog: INSTRUMENT_CATALOG }), 'utf8');
      marketPayloadCache = {
        fetchCount: marketState.fetchCount,
        fullRaw: fullBuf,
        fullGzip: zlib.gzipSync(fullBuf, { level: 6 }),
        slimRaw: slimBuf,
        slimGzip: zlib.gzipSync(slimBuf, { level: 6 })
      };
    }
    res.setHeader('Cache-Control', 'no-store');
    if (slim) {
      sendBufferWithGzip(req, res, 200, 'application/json; charset=utf-8', marketPayloadCache.slimRaw, marketPayloadCache.slimGzip);
    } else {
      sendBufferWithGzip(req, res, 200, 'application/json; charset=utf-8', marketPayloadCache.fullRaw, marketPayloadCache.fullGzip);
    }
    return;
  }

  // API: Enstrüman Tarihsel Getiri ve Grafik Serisi (1D, 1W, 1M, 6M, YTD, 1Y)
  if (parsedUrl.pathname === '/api/history') {
    const id = parsedUrl.searchParams.get('id');
    if (!id || !Object.prototype.hasOwnProperty.call(marketState.quotes, id)) {
      sendJsonResponse(req, res, 400, { ok: false, error: 'Geçersiz enstrüman ID' });
      return;
    }
    try {
      const history = await getInstrumentHistory(id);
      sendJsonResponse(req, res, 200, { ok: true, id, ranges: history });
    } catch {
      sendJsonResponse(req, res, 500, { ok: false, error: 'Tarihsel veri alınamadı' });
    }
    return;
  }

  // API: Ekonomik Takvim (Investing.com tarzı ülke & önem derecesi filtreli canlı veri)
  if (parsedUrl.pathname === '/api/calendar') {
    const force = parsedUrl.searchParams.get('force') === '1';
    try {
      const events = await fetchEconomicCalendar(force);
      sendJsonResponse(req, res, 200, {
        ok: true,
        updatedAt: new Date(calendarCache.fetchedAt || Date.now()).toISOString(),
        events
      });
    } catch {
      sendJsonResponse(req, res, 500, { ok: false, error: 'Takvim verisi alınamadı', events: calendarCache.events || [] });
    }
    return;
  }

  let decodedPathname;
  try {
    decodedPathname = decodeURIComponent(parsedUrl.pathname === '/' ? '/index.html' : parsedUrl.pathname);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('400 Geçersiz URL');
    return;
  }

  if (decodedPathname.includes('\0')) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('403 Yasak');
    return;
  }

  const relPath = decodedPathname.replace(/^[\/\\]+/, '');
  const fullPath = path.resolve(PUBLIC_ROOT, relPath);
  if (fullPath !== path.join(PUBLIC_ROOT, 'index.html') && !fullPath.startsWith(PUBLIC_ROOT + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('403 Yasak');
    return;
  }

  fs.readFile(fullPath, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Bulunamadı');
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    const mime = MIME_TYPES[ext] || 'application/octet-stream';
    const isCompressible = ext === '.html' || ext === '.js' || ext === '.css' || ext === '.json' || ext === '.svg';
    if (isCompressible) {
      sendBufferWithGzip(req, res, 200, mime, content);
    } else {
      res.writeHead(200, { 'Content-Type': mime });
      res.end(content);
    }
  });
});

server.listen(PORT, () => {
  console.log(`Makrovis Server calisiyor: http://localhost:${PORT}`);
});
