'use strict';

/**
 * Risk Management Engine
 * Handles: position sizing, daily loss limits, drawdown protection,
 *          trailing stops, Kelly Criterion, portfolio heat
 */

class RiskManager {
  constructor(config = {}) {
    this.maxPositionPct = parseFloat(config.maxPositionSize || process.env.MAX_POSITION_SIZE || 0.05);
    this.maxDailyLossPct = parseFloat(config.maxDailyLoss || process.env.MAX_DAILY_LOSS || 0.02);
    this.riskPerTrade = parseFloat(config.riskPerTrade || process.env.RISK_PER_TRADE || 0.01);
    this.maxOpenPositions = parseInt(config.maxOpenPositions || process.env.MAX_OPEN_POSITIONS || 5);
    this.startingCapital = parseFloat(config.startingCapital || process.env.STARTING_CAPITAL || 10000);

    this.dailyStartEquity = this.startingCapital;
    this.currentEquity = this.startingCapital;
    this.dailyPnL = 0;
    this.openPositions = new Map();
    this.tradeHistory = [];
    this.dailyTrades = 0;
    this.maxDailyTrades = 20;
    this.consecutiveLosses = 0;
    this.maxConsecutiveLosses = 4;
    this.lastResetDate = new Date().toDateString();
  }

  // ─── Daily reset ──────────────────────────────────────────────────────────
  checkDailyReset() {
    const today = new Date().toDateString();
    if (today !== this.lastResetDate) {
      this.dailyStartEquity = this.currentEquity;
      this.dailyPnL = 0;
      this.dailyTrades = 0;
      this.lastResetDate = today;
    }
  }

  // ─── Can we trade? ────────────────────────────────────────────────────────
  canTrade(symbol = null) {
    this.checkDailyReset();
    const reasons = [];

    // Daily loss limit
    const dailyLossPct = this.dailyPnL / this.dailyStartEquity;
    if (dailyLossPct <= -this.maxDailyLossPct) {
      reasons.push(`Daily loss limit hit (${(dailyLossPct * 100).toFixed(2)}%)`);
    }

    // Max open positions
    if (this.openPositions.size >= this.maxOpenPositions) {
      reasons.push(`Max open positions reached (${this.maxOpenPositions})`);
    }

    // Already in this symbol
    if (symbol && this.openPositions.has(symbol)) {
      reasons.push(`Already have position in ${symbol}`);
    }

    // Daily trade limit
    if (this.dailyTrades >= this.maxDailyTrades) {
      reasons.push(`Daily trade limit reached (${this.maxDailyTrades})`);
    }

    // Consecutive losses protection
    if (this.consecutiveLosses >= this.maxConsecutiveLosses) {
      reasons.push(`${this.consecutiveLosses} consecutive losses — cooling off`);
    }

    // Portfolio heat (total risk exposure)
    const portfolioHeat = this._calculatePortfolioHeat();
    if (portfolioHeat > 0.06) { // Max 6% total risk
      reasons.push(`Portfolio heat too high (${(portfolioHeat * 100).toFixed(1)}%)`);
    }

    return { allowed: reasons.length === 0, reasons };
  }

  // ─── Position sizing (ATR-based + Kelly) ─────────────────────────────────
  calculatePositionSize(entryPrice, stopLoss, signal) {
    const riskAmount = this.currentEquity * this.riskPerTrade;
    const riskPerShare = Math.abs(entryPrice - stopLoss);

    if (riskPerShare <= 0) return 0;

    // Base size from risk
    let shares = Math.floor(riskAmount / riskPerShare);

    // Max position size cap
    const maxShares = Math.floor((this.currentEquity * this.maxPositionPct) / entryPrice);
    shares = Math.min(shares, maxShares);

    // Scale by signal confidence
    const confidenceMultiplier = Math.min(1.5, 0.5 + (signal.confidence / 100));
    shares = Math.floor(shares * confidenceMultiplier);

    // Kelly Criterion adjustment (if we have trade history)
    if (this.tradeHistory.length >= 20) {
      const kellyFraction = this._kellyFraction();
      if (kellyFraction > 0 && kellyFraction < 1) {
        const kellyShares = Math.floor((this.currentEquity * kellyFraction) / entryPrice);
        shares = Math.min(shares, kellyShares);
      }
    }

    return Math.max(1, shares);
  }

  // ─── Kelly Criterion ──────────────────────────────────────────────────────
  _kellyFraction() {
    const recent = this.tradeHistory.slice(-50);
    const wins = recent.filter(t => t.pnl > 0);
    const losses = recent.filter(t => t.pnl < 0);
    if (wins.length === 0 || losses.length === 0) return 0.25;

    const winRate = wins.length / recent.length;
    const avgWin = wins.reduce((a, t) => a + t.pnl, 0) / wins.length;
    const avgLoss = Math.abs(losses.reduce((a, t) => a + t.pnl, 0) / losses.length);
    const winLossRatio = avgWin / (avgLoss || 1);

    // Kelly formula: f = (bp - q) / b
    const kelly = (winLossRatio * winRate - (1 - winRate)) / winLossRatio;
    return Math.max(0, Math.min(0.25, kelly * 0.5)); // Half-Kelly, max 25%
  }

  // ─── Portfolio heat ───────────────────────────────────────────────────────
  _calculatePortfolioHeat() {
    let totalRisk = 0;
    for (const [, pos] of this.openPositions) {
      const riskAmount = Math.abs(pos.entryPrice - pos.stopLoss) * pos.shares;
      totalRisk += riskAmount;
    }
    return totalRisk / this.currentEquity;
  }

  // ─── Open position ────────────────────────────────────────────────────────
  openPosition(symbol, entryPrice, shares, stopLoss, targets, signal) {
    const position = {
      symbol,
      entryPrice,
      shares,
      stopLoss,
      initialStop: stopLoss,
      targets,
      signal: signal.signal,
      score: signal.score,
      openTime: new Date(),
      highWaterMark: entryPrice,
      trailingStop: stopLoss,
      partialExits: 0,
      cost: entryPrice * shares
    };
    this.openPositions.set(symbol, position);
    this.dailyTrades++;
    return position;
  }

  // ─── Update trailing stop ─────────────────────────────────────────────────
  updateTrailingStop(symbol, currentPrice, atr) {
    const pos = this.openPositions.get(symbol);
    if (!pos) return null;

    // Update high water mark
    if (currentPrice > pos.highWaterMark) {
      pos.highWaterMark = currentPrice;
      // Trail stop at 2x ATR below high water mark
      const newStop = currentPrice - 2 * atr;
      if (newStop > pos.trailingStop) {
        pos.trailingStop = newStop;
        pos.stopLoss = newStop;
      }
    }

    return pos;
  }

  // ─── Check exit conditions ────────────────────────────────────────────────
  checkExitConditions(symbol, currentPrice, signal) {
    const pos = this.openPositions.get(symbol);
    if (!pos) return null;

    const pnl = (currentPrice - pos.entryPrice) * pos.shares;
    const pnlPct = (currentPrice - pos.entryPrice) / pos.entryPrice;

    // Stop loss hit
    if (currentPrice <= pos.stopLoss) {
      return { action: 'CLOSE', reason: 'Stop loss triggered', pnl, pnlPct };
    }

    // Target 1 hit (take 33% off)
    if (currentPrice >= pos.targets[0] && pos.partialExits === 0) {
      return { action: 'PARTIAL', reason: 'Target 1 reached — taking 33% profit', pnl, pnlPct, pct: 0.33 };
    }

    // Target 2 hit (take another 33% off)
    if (currentPrice >= pos.targets[1] && pos.partialExits === 1) {
      return { action: 'PARTIAL', reason: 'Target 2 reached — taking 33% profit', pnl, pnlPct, pct: 0.5 };
    }

    // Target 3 hit (close remaining)
    if (currentPrice >= pos.targets[2]) {
      return { action: 'CLOSE', reason: 'Target 3 reached — full exit', pnl, pnlPct };
    }

    // Signal reversal
    if ((pos.signal === 'BUY' || pos.signal === 'STRONG_BUY') &&
        (signal.signal === 'STRONG_SELL' || signal.score < -40)) {
      return { action: 'CLOSE', reason: 'Signal reversed — exit', pnl, pnlPct };
    }

    // Time-based exit (max 4 hours for day trading)
    const holdTime = (Date.now() - pos.openTime.getTime()) / 1000 / 60; // minutes
    if (holdTime > 240) {
      return { action: 'CLOSE', reason: 'Max hold time reached (4h)', pnl, pnlPct };
    }

    // End of day exit (3:45 PM ET)
    const now = new Date();
    const etHour = now.getUTCHours() - 4; // EST offset
    if (etHour >= 15 && now.getUTCMinutes() >= 45) {
      return { action: 'CLOSE', reason: 'End of day — closing all positions', pnl, pnlPct };
    }

    return null;
  }

  // ─── Close position ───────────────────────────────────────────────────────
  closePosition(symbol, exitPrice, reason) {
    const pos = this.openPositions.get(symbol);
    if (!pos) return null;

    const pnl = (exitPrice - pos.entryPrice) * pos.shares;
    const pnlPct = (exitPrice - pos.entryPrice) / pos.entryPrice;
    const holdMinutes = (Date.now() - pos.openTime.getTime()) / 1000 / 60;

    const trade = {
      symbol,
      entryPrice: pos.entryPrice,
      exitPrice,
      shares: pos.shares,
      pnl,
      pnlPct,
      holdMinutes: parseFloat(holdMinutes.toFixed(1)),
      reason,
      signal: pos.signal,
      score: pos.score,
      openTime: pos.openTime,
      closeTime: new Date()
    };

    this.tradeHistory.push(trade);
    this.openPositions.delete(symbol);
    this.dailyPnL += pnl;
    this.currentEquity += pnl;

    if (pnl > 0) this.consecutiveLosses = 0;
    else this.consecutiveLosses++;

    return trade;
  }

  // ─── Performance stats ────────────────────────────────────────────────────
  getStats() {
    const trades = this.tradeHistory;
    if (trades.length === 0) return { trades: 0 };

    const wins = trades.filter(t => t.pnl > 0);
    const losses = trades.filter(t => t.pnl < 0);
    const totalPnL = trades.reduce((a, t) => a + t.pnl, 0);
    const avgWin = wins.length ? wins.reduce((a, t) => a + t.pnl, 0) / wins.length : 0;
    const avgLoss = losses.length ? losses.reduce((a, t) => a + t.pnl, 0) / losses.length : 0;
    const profitFactor = avgLoss !== 0 ? Math.abs(avgWin * wins.length) / Math.abs(avgLoss * losses.length) : Infinity;

    // Max drawdown
    let peak = this.startingCapital, maxDD = 0, equity = this.startingCapital;
    for (const t of trades) {
      equity += t.pnl;
      if (equity > peak) peak = equity;
      const dd = (peak - equity) / peak;
      if (dd > maxDD) maxDD = dd;
    }

    // Sharpe ratio (simplified)
    const returns = trades.map(t => t.pnlPct);
    const avgReturn = returns.reduce((a, b) => a + b, 0) / returns.length;
    const stdReturn = Math.sqrt(returns.reduce((a, b) => a + Math.pow(b - avgReturn, 2), 0) / returns.length);
    const sharpe = stdReturn > 0 ? (avgReturn / stdReturn) * Math.sqrt(252) : 0;

    return {
      trades: trades.length,
      wins: wins.length,
      losses: losses.length,
      winRate: parseFloat(((wins.length / trades.length) * 100).toFixed(1)),
      totalPnL: parseFloat(totalPnL.toFixed(2)),
      avgWin: parseFloat(avgWin.toFixed(2)),
      avgLoss: parseFloat(avgLoss.toFixed(2)),
      profitFactor: parseFloat(profitFactor.toFixed(2)),
      maxDrawdown: parseFloat((maxDD * 100).toFixed(2)),
      sharpeRatio: parseFloat(sharpe.toFixed(2)),
      currentEquity: parseFloat(this.currentEquity.toFixed(2)),
      totalReturn: parseFloat(((this.currentEquity - this.startingCapital) / this.startingCapital * 100).toFixed(2)),
      dailyPnL: parseFloat(this.dailyPnL.toFixed(2)),
      openPositions: this.openPositions.size,
      consecutiveLosses: this.consecutiveLosses
    };
  }
}

module.exports = RiskManager;
