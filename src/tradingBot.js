'use strict';

require('dotenv').config();
const MarketDataProvider = require('./data/marketData');
const SignalEngine = require('./strategies/signalEngine');
const RiskManager = require('./risk/riskManager');
const Dashboard = require('./ui/dashboard');
const logger = require('./utils/logger');

/**
 * Core Trading Bot
 * Orchestrates: data fetching → signal generation → risk checks → order execution
 */

class TradingBot {
  constructor(config = {}) {
    this.mode = config.mode || process.env.TRADING_MODE || 'paper';
    this.watchlist = (config.watchlist || process.env.WATCHLIST || 'AAPL,TSLA,NVDA,AMD,MSFT,AMZN,META,GOOGL,SPY,QQQ').split(',').map(s => s.trim());
    this.scanInterval = parseInt(config.scanInterval || process.env.SCAN_INTERVAL || 60) * 1000;
    this.minConfidence = parseInt(config.minConfidence || 30);
    this.capital = parseFloat(config.startingCapital || process.env.STARTING_CAPITAL || 10000);

    this.dataProvider = new MarketDataProvider(config);
    this.signalEngine = new SignalEngine(config);
    this.riskManager = new RiskManager({
      ...config,
      startingCapital: this.capital
    });
    this.dashboard = new Dashboard();

    this.running = false;
    this.scanCount = 0;
    this.latestSignals = [];
    this.paperPositions = new Map(); // For paper trading simulation
    this.paperCash = this.capital;
  }

  // ─── Start the bot ────────────────────────────────────────────────────────
  async start() {
    this.running = true;
    logger.info('Bot started', { mode: this.mode, watchlist: this.watchlist });

    console.log('\n🚀 AI DayTrader Pro starting...');
    console.log(`   Mode: ${this.mode.toUpperCase()}`);
    console.log(`   Watchlist: ${this.watchlist.join(', ')}`);
    console.log(`   Capital: $${this.capital.toLocaleString()}`);
    console.log(`   Scan interval: ${this.scanInterval / 1000}s\n`);

    // Initial scan immediately
    await this.scan();

    // Schedule recurring scans
    this.timer = setInterval(async () => {
      if (this.running) await this.scan();
    }, this.scanInterval);

    // Handle graceful shutdown
    process.on('SIGINT', () => this.stop());
    process.on('SIGTERM', () => this.stop());
  }

  // ─── Stop the bot ─────────────────────────────────────────────────────────
  async stop() {
    this.running = false;
    if (this.timer) clearInterval(this.timer);

    // Close all paper positions
    if (this.mode === 'paper') {
      for (const [symbol, pos] of this.paperPositions) {
        const bars = await this.dataProvider.getBars(symbol, '5Min', 5);
        const lastPrice = bars[bars.length - 1].close;
        this.riskManager.closePosition(symbol, lastPrice, 'Bot stopped');
        this.paperPositions.delete(symbol);
      }
    }

    const stats = this.riskManager.getStats();
    console.log('\n\n📊 Final Performance Summary:');
    console.log(`   Total Trades: ${stats.trades}`);
    console.log(`   Win Rate: ${stats.winRate}%`);
    console.log(`   Total P&L: $${stats.totalPnL}`);
    console.log(`   Total Return: ${stats.totalReturn}%`);
    console.log(`   Max Drawdown: ${stats.maxDrawdown}%`);
    console.log(`   Sharpe Ratio: ${stats.sharpeRatio}`);
    console.log(`\n   Log file: ${logger.logFile}\n`);

    logger.info('Bot stopped', stats);
    process.exit(0);
  }

  // ─── Main scan loop ───────────────────────────────────────────────────────
  async scan() {
    this.scanCount++;
    const signals = [];

    // Check market hours (9:30 AM - 4:00 PM ET)
    if (!this._isMarketOpen() && this.mode === 'live') {
      this.dashboard.addAlert('Market closed — waiting for open', 'info');
      this._renderDashboard(signals);
      return;
    }

    // Update paper positions with current prices
    await this._updatePaperPositions();

    // Scan each symbol
    for (const symbol of this.watchlist) {
      try {
        const bars = await this.dataProvider.getBars(symbol, '5Min', 200);
        if (!bars || bars.length < 60) continue;

        const signal = this.signalEngine.analyze(bars);
        signal.symbol = symbol;
        signal.timestamp = new Date().toISOString();
        signals.push(signal);

        logger.signal(`${symbol}: ${signal.signal} (score: ${signal.score}, conf: ${signal.confidence}%)`);

        // Process signal
        await this._processSignal(symbol, signal, bars);

      } catch (err) {
        logger.error(`Error scanning ${symbol}`, { error: err.message });
      }
    }

    // Sort signals by absolute score (strongest first)
    this.latestSignals = signals.sort((a, b) => Math.abs(b.score) - Math.abs(a.score));
    this._renderDashboard(signals);
  }

  // ─── Process a signal ─────────────────────────────────────────────────────
  async _processSignal(symbol, signal, bars) {
    const currentPrice = bars[bars.length - 1].close;

    // ── Check exits for existing positions ──────────────────────────────────
    if (this.riskManager.openPositions.has(symbol)) {
      const atrVals = require('./indicators/technicals').atr(
        bars.map(b => b.high),
        bars.map(b => b.low),
        bars.map(b => b.close),
        14
      );
      const currentATR = atrVals[atrVals.length - 1];
      this.riskManager.updateTrailingStop(symbol, currentPrice, currentATR);

      const exitCheck = this.riskManager.checkExitConditions(symbol, currentPrice, signal);
      if (exitCheck) {
        await this._executeExit(symbol, currentPrice, exitCheck);
        return;
      }
    }

    // ── Check entries ────────────────────────────────────────────────────────
    if (signal.confidence < this.minConfidence) return;
    if (signal.signal !== 'BUY' && signal.signal !== 'STRONG_BUY') return;

    const { allowed, reasons } = this.riskManager.canTrade(symbol);
    if (!allowed) {
      logger.info(`Trade blocked for ${symbol}`, { reasons });
      return;
    }

    const shares = this.riskManager.calculatePositionSize(
      currentPrice,
      signal.levels.stopLoss,
      signal
    );

    if (shares <= 0) return;
    const cost = shares * currentPrice;
    if (cost > this.riskManager.currentEquity * 0.95) return; // Safety check

    await this._executeEntry(symbol, currentPrice, shares, signal);
  }

  // ─── Execute entry ────────────────────────────────────────────────────────
  async _executeEntry(symbol, price, shares, signal) {
    try {
      if (this.mode === 'live') {
        const order = await this.dataProvider.placeOrder(symbol, shares, 'buy');
        logger.trade(`BUY ${symbol}`, { shares, price, orderId: order.id });
      }

      const position = this.riskManager.openPosition(
        symbol, price, shares,
        signal.levels.stopLoss,
        [signal.levels.target1, signal.levels.target2, signal.levels.target3],
        signal
      );

      if (this.mode === 'paper') {
        this.paperPositions.set(symbol, { ...position, currentPrice: price });
        this.paperCash -= price * shares;
      }

      const msg = `BUY ${shares}x ${symbol} @ $${price.toFixed(2)} | Stop: $${signal.levels.stopLoss} | T1: $${signal.levels.target1} | Score: ${signal.score}`;
      this.dashboard.addAlert(msg, 'buy');
      logger.trade(msg);

    } catch (err) {
      logger.error(`Entry failed for ${symbol}`, { error: err.message });
    }
  }

  // ─── Execute exit ─────────────────────────────────────────────────────────
  async _executeExit(symbol, price, exitCheck) {
    try {
      const pos = this.riskManager.openPositions.get(symbol);
      if (!pos) return;

      let sharesToSell = pos.shares;
      if (exitCheck.action === 'PARTIAL') {
        sharesToSell = Math.floor(pos.shares * exitCheck.pct);
      }

      if (this.mode === 'live') {
        await this.dataProvider.placeOrder(symbol, sharesToSell, 'sell');
      }

      if (exitCheck.action === 'CLOSE') {
        const trade = this.riskManager.closePosition(symbol, price, exitCheck.reason);
        if (this.mode === 'paper') {
          this.paperPositions.delete(symbol);
          this.paperCash += price * sharesToSell;
        }
        if (trade) {
          const emoji = trade.pnl > 0 ? '✅' : '❌';
          const msg = `${emoji} CLOSE ${symbol} @ $${price.toFixed(2)} | P&L: $${trade.pnl.toFixed(2)} (${(trade.pnlPct * 100).toFixed(1)}%) | ${exitCheck.reason}`;
          this.dashboard.addAlert(msg, trade.pnl > 0 ? 'buy' : 'sell');
          logger.trade(msg, trade);
        }
      } else if (exitCheck.action === 'PARTIAL') {
        pos.shares -= sharesToSell;
        pos.partialExits++;
        if (this.mode === 'paper') {
          this.paperCash += price * sharesToSell;
        }
        const msg = `📊 PARTIAL EXIT ${symbol} @ $${price.toFixed(2)} | Sold ${sharesToSell} shares | ${exitCheck.reason}`;
        this.dashboard.addAlert(msg, 'info');
        logger.trade(msg);
      }

    } catch (err) {
      logger.error(`Exit failed for ${symbol}`, { error: err.message });
    }
  }

  // ─── Update paper positions with current prices ───────────────────────────
  async _updatePaperPositions() {
    for (const [symbol, pos] of this.paperPositions) {
      try {
        const bars = await this.dataProvider.getBars(symbol, '1Min', 5);
        pos.currentPrice = bars[bars.length - 1].close;
      } catch (e) {}
    }
  }

  // ─── Market hours check ───────────────────────────────────────────────────
  _isMarketOpen() {
    const now = new Date();
    const day = now.getUTCDay();
    if (day === 0 || day === 6) return false; // Weekend
    const etHour = now.getUTCHours() - 4; // EST (approximate)
    const etMin = now.getUTCMinutes();
    const totalMin = etHour * 60 + etMin;
    return totalMin >= 570 && totalMin <= 960; // 9:30 AM to 4:00 PM
  }

  // ─── Render dashboard ─────────────────────────────────────────────────────
  _renderDashboard(signals) {
    const positions = [];
    for (const [symbol, pos] of this.paperPositions) {
      positions.push({ ...pos, symbol });
    }
    // Also include positions from risk manager
    for (const [symbol, pos] of this.riskManager.openPositions) {
      if (!this.paperPositions.has(symbol)) {
        positions.push({ ...pos, symbol, currentPrice: pos.entryPrice });
      }
    }

    this.dashboard.render({
      mode: this.mode,
      capital: this.riskManager.currentEquity,
      scanCount: this.scanCount,
      signals: this.latestSignals,
      positions,
      stats: this.riskManager.getStats(),
      maxPositions: this.riskManager.maxOpenPositions
    });
  }
}

module.exports = TradingBot;
