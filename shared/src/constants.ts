import type { Asset, ChartPreferences, Timeframe, WatchlistItem } from './types.js';

export const CANDLETRACKER_APP_NAME = 'CandleTracker';
export const CANDLETRACKER_APP_TITLE = 'CandleTracker — Market & Quant Terminal';
export const ARIES_APP_NAME = CANDLETRACKER_APP_NAME;
export const ARIES_APP_TITLE = CANDLETRACKER_APP_TITLE;
export const WORKSPACE_SNAPSHOT_VERSION = 1;

export const SUPPORTED_TIMEFRAMES: readonly Timeframe[] = [
  '15m',
  '1h',
  '4h',
  '1D',
  '1W',
  '2W',
  '1M',
] as const;

export const DEFAULT_WATCHLIST_ASSETS: readonly Asset[] = [
  {
    symbol: 'BTCUSDT',
    displayName: 'Bitcoin / TetherUS',
    provider: 'binance',
    upstreamSymbol: 'BTCUSDT',
    category: 'crypto',
    exchange: 'Binance',
    currency: 'USDT',
    baseAsset: 'BTC',
    quoteAsset: 'USDT',
    pricePrecision: 2,
    tickSize: 0.01,
  },
  {
    symbol: 'GOLD',
    displayName: 'Gold Futures',
    provider: 'yahoo',
    upstreamSymbol: 'GC=F',
    category: 'commodity',
    exchange: 'COMEX',
    currency: 'USD',
    pricePrecision: 2,
    tickSize: 0.1,
  },
  {
    symbol: 'USOIL',
    displayName: 'WTI Crude Oil',
    provider: 'yahoo',
    upstreamSymbol: 'CL=F',
    category: 'commodity',
    exchange: 'NYMEX',
    currency: 'USD',
    pricePrecision: 2,
    tickSize: 0.01,
  },
  {
    symbol: 'SP500',
    displayName: 'S&P 500 Index',
    provider: 'yahoo',
    upstreamSymbol: '^GSPC',
    category: 'index',
    exchange: 'INDEX',
    currency: 'USD',
    pricePrecision: 2,
    tickSize: 0.01,
  },
] as const;

export const ARIES_THEME = {
  bgPrimary: '#0B0E14',
  bgSurface: '#131722',
  bgElevated: '#1E222D',
  border: '#2A2E39',
  textPrimary: '#E6EDF3',
  textSecondary: '#8B949E',
  accent: '#2962FF',
  bullish: '#009688',
  bullishAlt: '#26A69A',
  bearish: '#F44336',
  bearishAlt: '#EF5350',
  signalLong: '#00E676',
  signalLongBright: '#00FF00',
  signalShort: '#FF5252',
  signalShortBright: '#FF0000',
} as const;

export function createDefaultWatchlistItems(now = Date.now()): WatchlistItem[] {
  return DEFAULT_WATCHLIST_ASSETS.map((asset, index) => ({
    id: `wl-${asset.symbol.toLowerCase()}`,
    symbol: asset.symbol,
    displayName: asset.displayName,
    provider: asset.provider,
    upstreamSymbol: asset.upstreamSymbol,
    category: asset.category,
    order: index,
    exchange: asset.exchange,
    currency: asset.currency,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  }));
}

export function createDefaultChartPreferences(now = Date.now()): ChartPreferences {
  return {
    id: 'default',
    activeSymbol: 'BTCUSDT',
    timeframe: '4h',
    seriesMode: 'candles',
    priceScaleMode: 'normal',
    autoScaleEnabled: false,
    language: 'en',
    magnetEnabled: false,
    drawingsVisible: true,
    watchlistOpen: true,
    soundAlertsEnabled: true,
    activeIndicators: [],
    updatedAt: now,
    deletedAt: null,
  };
}
