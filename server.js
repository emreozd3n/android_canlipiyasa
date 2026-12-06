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
  ...TOP_50_CRYPTOS.map((c) => ({
    id: c.id,
    code: c.code,
    name: c.name,
    category: 'Kripto',
    unit: '$',
    unitPos: 'prefix',
    decimals: c.decimals,
    yahooSymbol: null,
    truncgilKey: null,
    binanceSymbol: c.binanceSymbol,
    feedType: 'LIVE',
    feedNote: 'Binance 7/24 Gerçek Zamanlı Spot Akışı',
    defaultSelected: c.defaultSelected
  }))
];

// Bellekte tutulan son piyasa durumu
let marketState = {
  lastFetchTime: null,
  fetchCount: 0,
  botStatus: 'STARTING',
  sources: {
    yahoo: { ok: false, lastSync: null },
    truncgil: { ok: false, lastSync: null },
    binance: { ok: false, lastSync: null }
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

async function fetchBinanceTop50() {
  const symbols = TOP_50_CRYPTOS.map(c => c.binanceSymbol);
  const url = `https://api.binance.com/api/v3/ticker/24hr?symbols=${encodeURIComponent(JSON.stringify(symbols))}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    signal: AbortSignal.timeout(7000)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const arr = await res.json();
  const map = {};
  if (Array.isArray(arr)) {
    for (const ticker of arr) {
      map[ticker.symbol] = ticker;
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

async function fetchBinanceKlines(symbol, interval, limit) {
  const url = `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=${interval}&limit=${limit}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    signal: AbortSignal.timeout(7000)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const rows = await res.json();
  return rows.map(r => ({ t: r[0], v: parseFloat(r[4]) })).filter(p => !isNaN(p.v));
}

async function fetchBinanceFullHistory(symbol, currentPrice) {
  const [pts1D, pts1W, daily1Y] = await Promise.all([
    fetchBinanceKlines(symbol, '30m', 48).catch(() => []),
    fetchBinanceKlines(symbol, '2h', 84).catch(() => []),
    fetchBinanceKlines(symbol, '1d', 365).catch(() => [])
  ]);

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
  } else if (item.binanceSymbol) {
    rangesData = await fetchBinanceFullHistory(item.binanceSymbol, quote.price);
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
 */
async function syncMarketData() {
  const nowIso = new Date().toISOString();

  const yahooItems = INSTRUMENT_CATALOG.filter(i => i.yahooSymbol);
  const yahooResults = {};
  let truncgilData = null;
  let binanceMap = null;

  await Promise.allSettled([
    ...yahooItems.map(async (item) => {
      try {
        yahooResults[item.id] = await fetchYahooSymbol(item.yahooSymbol);
      } catch (err) {}
    }),
    (async () => {
      try {
        truncgilData = await fetchTruncgilData();
        marketState.sources.truncgil = { ok: true, lastSync: nowIso };
      } catch (err) {}
    })(),
    (async () => {
      try {
        binanceMap = await fetchBinanceTop50();
        marketState.sources.binance = { ok: true, lastSync: nowIso };
      } catch (err) {}
    })()
  ]);

  if (Object.keys(yahooResults).length > 0) {
    marketState.sources.yahoo = { ok: true, lastSync: nowIso };
  }

  for (const item of INSTRUMENT_CATALOG) {
    const prev = marketState.quotes[item.id];
    const yData = yahooResults[item.id];
    const tData = truncgilData && item.truncgilKey ? truncgilData[item.truncgilKey] : null;
    const bData = binanceMap && item.binanceSymbol ? binanceMap[item.binanceSymbol] : null;

    if (bData && parseFloat(bData.lastPrice) > 0) {
      const price = parseFloat(bData.lastPrice);
      const prevClose = parseFloat(bData.openPrice) || price;
      const change = parseFloat(bData.priceChange) || (price - prevClose);
      const changePercent = parseFloat(bData.priceChangePercent) || 0;
      const dayHigh = parseFloat(bData.highPrice) || price;
      const dayLow = parseFloat(bData.lowPrice) || price;
      const buyPrice = parseFloat(bData.bidPrice) || price;
      const sellPrice = parseFloat(bData.askPrice) || price;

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
        marketTime: bData.closeTime || Date.now(),
        updatedAt: nowIso
      };
    } else if (yData && yData.price > 0) {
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
    } else if (tData && (tData.Selling > 0 || tData.Buying > 0)) {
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

  // Özel Hesaplama: Gram Altın (GAU/TRY) = (Ons Altın * USD/TRY) / 31.1034768
  const onsQuote = marketState.quotes['ONS_ALTIN'];
  const usdQuote = marketState.quotes['USD_TRY'];
  const gramPrev = marketState.quotes['GRAM_ALTIN'];
  const tGram = truncgilData?.GRA;

  if (onsQuote?.price > 0 && usdQuote?.price > 0) {
    const TROY_OUNCE_GRAMS = 31.1034768;
    const calcGram = (onsQuote.price * usdQuote.price) / TROY_OUNCE_GRAMS;
    const calcPrevGram = ((onsQuote.prevClose || onsQuote.price) * (usdQuote.prevClose || usdQuote.price)) / TROY_OUNCE_GRAMS;
    const change = calcGram - calcPrevGram;
    const changePercent = calcPrevGram ? (change / calcPrevGram) * 100 : 0;

    const onsSpark = onsQuote.sparkline || [];
    const usdSpark = usdQuote.sparkline || [];
    const len = Math.min(onsSpark.length, usdSpark.length);
    const gramSpark = [];
    for (let i = 0; i < len; i++) {
      gramSpark.push(Number(((onsSpark[i] * usdSpark[i]) / TROY_OUNCE_GRAMS).toFixed(2)));
    }

    marketState.quotes['GRAM_ALTIN'] = {
      ...gramPrev,
      price: Number(calcGram.toFixed(2)),
      buyPrice: tGram?.Buying > 0 ? tGram.Buying : Number((calcGram * 0.9985).toFixed(2)),
      sellPrice: tGram?.Selling > 0 ? tGram.Selling : Number((calcGram * 1.0015).toFixed(2)),
      prevClose: Number(calcPrevGram.toFixed(2)),
      change: Number(change.toFixed(2)),
      changePercent: Number(changePercent.toFixed(2)),
      dayHigh: Number(((onsQuote.dayHigh * usdQuote.dayHigh) / TROY_OUNCE_GRAMS).toFixed(2)),
      dayLow: Number(((onsQuote.dayLow * usdQuote.dayLow) / TROY_OUNCE_GRAMS).toFixed(2)),
      sparkline: gramSpark.length >= 2 ? gramSpark : [calcPrevGram, calcGram],
      marketTime: Math.max(onsQuote.marketTime || 0, usdQuote.marketTime || 0),
      updatedAt: nowIso
    };
  }

  // Özel Hesaplama: Gram Gümüş, Gram Platin, Gram Paladyum
  for (const [gramId, onsId] of [
    ['GRAM_GUMUS', 'ONS_GUMUS'],
    ['GRAM_PLATIN', 'ONS_PLATIN'],
    ['GRAM_PALADYUM', 'ONS_PALADYUM']
  ]) {
    const onsItem = marketState.quotes[onsId];
    if (onsItem?.price > 0 && usdQuote?.price > 0) {
      const TROY_OUNCE_GRAMS = 31.1034768;
      const calcVal = (onsItem.price * usdQuote.price) / TROY_OUNCE_GRAMS;
      const calcPrevVal = ((onsItem.prevClose || onsItem.price) * (usdQuote.prevClose || usdQuote.price)) / TROY_OUNCE_GRAMS;
      const change = calcVal - calcPrevVal;
      const changePercent = calcPrevVal ? (change / calcPrevVal) * 100 : 0;

      marketState.quotes[gramId] = {
        ...marketState.quotes[gramId],
        price: Number(calcVal.toFixed(2)),
        buyPrice: Number((calcVal * 0.995).toFixed(2)),
        sellPrice: Number((calcVal * 1.005).toFixed(2)),
        prevClose: Number(calcPrevVal.toFixed(2)),
        change: Number(change.toFixed(2)),
        changePercent: Number(changePercent.toFixed(2)),
        dayHigh: Number(((onsItem.dayHigh * usdQuote.dayHigh) / TROY_OUNCE_GRAMS).toFixed(2)),
        dayLow: Number(((onsItem.dayLow * usdQuote.dayLow) / TROY_OUNCE_GRAMS).toFixed(2)),
        sparkline: buildSparklineFromChange(calcVal, changePercent),
        marketTime: Date.now(),
        updatedAt: nowIso
      };
    }
  }

  marketState.lastFetchTime = nowIso;
  marketState.fetchCount += 1;
  marketState.botStatus = 'ACTIVE';
}

syncMarketData().catch(console.error);
setInterval(() => {
  syncMarketData().catch(console.error);
}, 10000);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const parsedUrl = new URL(req.url, `http://localhost:${PORT}`);

  if (parsedUrl.pathname === '/api/market') {
    if (parsedUrl.searchParams.get('force') === '1') {
      await syncMarketData().catch(() => {});
    }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({
      ok: true,
      serverTime: new Date().toISOString(),
      botStatus: marketState.botStatus,
      lastFetchTime: marketState.lastFetchTime,
      fetchCount: marketState.fetchCount,
      sources: marketState.sources,
      catalog: INSTRUMENT_CATALOG,
      quotes: marketState.quotes
    }));
    return;
  }

  // API: Enstrüman Tarihsel Getiri ve Grafik Serisi (1D, 1W, 1M, 6M, YTD, 1Y)
  if (parsedUrl.pathname === '/api/history') {
    const id = parsedUrl.searchParams.get('id');
    if (!id || !marketState.quotes[id]) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: 'Geçersiz enstrüman ID' }));
      return;
    }
    try {
      const history = await getInstrumentHistory(id);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({
        ok: true,
        id,
        ranges: history
      }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return;
  }

  let filePath = parsedUrl.pathname === '/' ? '/index.html' : parsedUrl.pathname;
  const safePath = path.normalize(filePath).replace(/^(\.\.[\/\\])+/, '');
  const fullPath = path.join(__dirname, 'public', safePath);

  fs.readFile(fullPath, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Bulunamadı');
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(content);
  });
});

server.listen(PORT, () => {
  console.log(`CanliPiyasa Bot & Prototype Server calisiyor: http://localhost:${PORT}`);
});
