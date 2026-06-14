'use strict';

const axios = require('axios');

/**
 * Market Data Provider
 * Supports: Alpaca, Alpha Vantage, Yahoo Finance (fallback, no key needed)
 * Generates realistic synthetic data for paper trading when no API key is set.
 */

class MarketDataProvider {
  constructor(config = {}) {
    this.alpacaKey = config.alpacaKey || process.env.ALPACA_API_KEY;
    this.alpacaSecret = config.alpacaSecret || process.env.ALPACA_SECRET_KEY;
    this.alpacaBase = config.alpacaBase || process.env.ALPACA_BASE_URL || 'https://paper-api.alpaca.markets';
    this.alpacaDataBase = 'https://data.alpaca.markets';
    this.avKey = config.avKey || process.env.ALPHA_VANTAGE_KEY;
    this.cache = new Map();
    this.cacheTTL = 60000; // 1 minute
  }

  // ─── Cache helper ──────────────────────────────────────────────────────────
  _cached(key, fn) {
    const now = Date.now();
    if (this.cache.has(key)) {
      const { ts, data } = this.cache.get(key);
      if (now - ts < this.cacheTTL) return Promise.resolve(data);
    }
    return fn().then(data => {
      this.cache.set(key, { ts: now, data });
      return data;
    });
  }

  // ─── Alpaca: Get bars ──────────────────────────────────────────────────────
  async getAlpacaBars(symbol, timeframe = '5Min', limit = 200) {
    if (!this.alpacaKey) return null;
    try {
      const resp = await axios.get(`${this.alpacaDataBase}/v2/stocks/${symbol}/bars`, {
        headers: {
          'APCA-API-KEY-ID': this.alpacaKey,
          'APCA-API-SECRET-KEY': this.alpacaSecret
        },
        params: { timeframe, limit, adjustment: 'raw' }
      });
      return this._normalizeBars(resp.data.bars || []);
    } catch (e) {
      return null;
    }
  }

  // ─── Alpha Vantage: Intraday ───────────────────────────────────────────────
  async getAVIntraday(symbol, interval = '5min') {
    if (!this.avKey) return null;
    try {
      const resp = await axios.get('https://www.alphavantage.co/query', {
        params: {
          function: 'TIME_SERIES_INTRADAY',
          symbol,
          interval,
          outputsize: 'compact',
          apikey: this.avKey
        }
      });
      const key = `Time Series (${interval})`;
      const series = resp.data[key];
      if (!series) return null;
      return Object.entries(series).reverse().map(([time, v]) => ({
        time,
        open: parseFloat(v['1. open']),
        high: parseFloat(v['2. high']),
        low: parseFloat(v['3. low']),
        close: parseFloat(v['4. close']),
        volume: parseInt(v['5. volume'])
      }));
    } catch (e) {
      return null;
    }
  }

  // ─── Yahoo Finance (no key needed) ────────────────────────────────────────
  async getYahooQuote(symbol) {
    try {
      const resp = await axios.get(
        `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}`,
        {
          params: { interval: '5m', range: '1d' },
          headers: { 'User-Agent': 'Mozilla/5.0' }
        }
      );
      const result = resp.data.chart.result[0];
      const timestamps = result.timestamp;
      const q = result.indicators.quote[0];
      return timestamps.map((t, i) => ({
        time: new Date(t * 1000).toISOString(),
        open: q.open[i],
        high: q.high[i],
        low: q.low[i],
        close: q.close[i],
        volume: q.volume[i]
      })).filter(b => b.close != null);
    } catch (e) {
      return null;
    }
  }

  // ─── Synthetic data generator (for demo/backtesting) ──────────────────────
  generateSyntheticBars(symbol, count = 300, basePrice = null) {
    const seedPrices = {
      AAPL: 185, TSLA: 245, NVDA: 875, AMD: 165, MSFT: 415,
      AMZN: 195, META: 520, GOOGL: 175, SPY: 520, QQQ: 445,
      NFLX: 680, COIN: 225, PLTR: 28, SOFI: 9, RIVN: 12
    };
    let price = basePrice || seedPrices[symbol] || 100;
    const bars = [];
    const now = Date.now();
    const volatility = price * 0.002; // 0.2% per bar
    let trend = 0;
    let trendStrength = 0;

    for (let i = count; i >= 0; i--) {
      // Simulate trending behavior
      if (Math.random() < 0.05) {
        trend = (Math.random() - 0.48) * volatility * 2;
        trendStrength = Math.floor(Math.random() * 20) + 5;
      }
      if (trendStrength > 0) trendStrength--;
      else trend *= 0.9;

      const change = trend + (Math.random() - 0.5) * volatility * 2;
      const open = price;
      price = Math.max(price + change, 0.01);
      const high = Math.max(open, price) + Math.random() * volatility;
      const low = Math.min(open, price) - Math.random() * volatility;
      const volume = Math.floor(100000 + Math.random() * 900000);

      bars.push({
        time: new Date(now - i * 5 * 60 * 1000).toISOString(),
        open: parseFloat(open.toFixed(2)),
        high: parseFloat(high.toFixed(2)),
        low: parseFloat(Math.max(low, 0.01).toFixed(2)),
        close: parseFloat(price.toFixed(2)),
        volume
      });
    }
    return bars;
  }

  // ─── Main: Get bars with fallback chain ───────────────────────────────────
  async getBars(symbol, timeframe = '5Min', limit = 200) {
    const cacheKey = `${symbol}_${timeframe}_${limit}`;
    return this._cached(cacheKey, async () => {
      // Try Alpaca first
      let bars = await this.getAlpacaBars(symbol, timeframe, limit);
      if (bars && bars.length > 10) return bars;

      // Try Yahoo Finance
      bars = await this.getYahooQuote(symbol);
      if (bars && bars.length > 10) return bars;

      // Try Alpha Vantage
      bars = await this.getAVIntraday(symbol);
      if (bars && bars.length > 10) return bars;

      // Fallback: synthetic data
      console.log(`  [DATA] Using synthetic data for ${symbol}`);
      return this.generateSyntheticBars(symbol, limit);
    });
  }

  // ─── Get current quote ────────────────────────────────────────────────────
  async getQuote(symbol) {
    if (this.alpacaKey) {
      try {
        const resp = await axios.get(`${this.alpacaDataBase}/v2/stocks/${symbol}/quotes/latest`, {
          headers: {
            'APCA-API-KEY-ID': this.alpacaKey,
            'APCA-API-SECRET-KEY': this.alpacaSecret
          }
        });
        const q = resp.data.quote;
        return { bid: q.bp, ask: q.ap, last: (q.bp + q.ap) / 2 };
      } catch (e) {}
    }
    // Fallback: use last bar close
    const bars = await this.getBars(symbol, '1Min', 5);
    const last = bars[bars.length - 1];
    return { bid: last.close * 0.9999, ask: last.close * 1.0001, last: last.close };
  }

  // ─── Normalize bar format ─────────────────────────────────────────────────
  _normalizeBars(bars) {
    return bars.map(b => ({
      time: b.t,
      open: b.o,
      high: b.h,
      low: b.l,
      close: b.c,
      volume: b.v
    }));
  }

  // ─── Get account info (Alpaca) ────────────────────────────────────────────
  async getAccount() {
    if (!this.alpacaKey) return null;
    try {
      const resp = await axios.get(`${this.alpacaBase}/v2/account`, {
        headers: {
          'APCA-API-KEY-ID': this.alpacaKey,
          'APCA-API-SECRET-KEY': this.alpacaSecret
        }
      });
      return resp.data;
    } catch (e) {
      return null;
    }
  }

  // ─── Place order (Alpaca) ─────────────────────────────────────────────────
  async placeOrder(symbol, qty, side, type = 'market', limitPrice = null) {
    if (!this.alpacaKey) return { id: `sim_${Date.now()}`, status: 'simulated' };
    try {
      const body = { symbol, qty, side, type, time_in_force: 'day' };
      if (type === 'limit' && limitPrice) body.limit_price = limitPrice;
      const resp = await axios.post(`${this.alpacaBase}/v2/orders`, body, {
        headers: {
          'APCA-API-KEY-ID': this.alpacaKey,
          'APCA-API-SECRET-KEY': this.alpacaSecret,
          'Content-Type': 'application/json'
        }
      });
      return resp.data;
    } catch (e) {
      throw new Error(`Order failed: ${e.response?.data?.message || e.message}`);
    }
  }

  // ─── Get positions (Alpaca) ───────────────────────────────────────────────
  async getPositions() {
    if (!this.alpacaKey) return [];
    try {
      const resp = await axios.get(`${this.alpacaBase}/v2/positions`, {
        headers: {
          'APCA-API-KEY-ID': this.alpacaKey,
          'APCA-API-SECRET-KEY': this.alpacaSecret
        }
      });
      return resp.data;
    } catch (e) {
      return [];
    }
  }
}

module.exports = MarketDataProvider;
