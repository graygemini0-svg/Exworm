'use strict';

require('dotenv').config();
const MarketDataProvider = require('./data/marketData');
const SignalEngine = require('./strategies/signalEngine');
const RiskManager = require('./risk/riskManager');

/**
 * Backtesting Engine
 * Simulates the AI bot on historical data and reports performance metrics.
 */

class Backtester {
  constructor(config = {}) {
    this.dataProvider = new MarketDataProvider(config);
    this.signalEngine = new SignalEngine(config);
    this.config = config;
  }

  async run(symbols, options = {}) {
    const {
      startingCapital = 10000,
      barsPerSymbol = 500,
      minConfidence = 30,
      verbose = false
    } = options;

    console.log('\n╔══════════════════════════════════════════════════════╗');
    console.log('║         AI DayTrader Pro — Backtesting Engine        ║');
    console.log('╚══════════════════════════════════════════════════════╝\n');
    console.log(`  Symbols    : ${symbols.join(', ')}`);
    console.log(`  Capital    : $${startingCapital.toLocaleString()}`);
    console.log(`  Bars/sym   : ${barsPerSymbol}`);
    console.log(`  Min conf.  : ${minConfidence}%\n`);

    const allResults = [];

    for (const symbol of symbols) {
      process.stdout.write(`  Backtesting ${symbol}...`);
      const bars = await this.dataProvider.getBars(symbol, '5Min', barsPerSymbol);
      const result = this._backtestSymbol(symbol, bars, startingCapital / symbols.length, minConfidence, verbose);
      allResults.push(result);
      console.log(` done. Trades: ${result.trades}, Win%: ${result.winRate}%, PnL: $${result.totalPnL}`);
    }

    this._printReport(allResults, startingCapital);
    return allResults;
  }

  _backtestSymbol(symbol, bars, capital, minConfidence, verbose) {
    const risk = new RiskManager({ startingCapital: capital, riskPerTrade: 0.01 });
    const trades = [];
    let position = null;
    const lookback = 60;

    for (let i = lookback; i < bars.length; i++) {
      const slice = bars.slice(0, i + 1);
      const signal = this.signalEngine.analyze(slice);
      const currentBar = bars[i];
      const currentPrice = currentBar.close;

      // Check exit if in position
      if (position) {
        const atrVals = require('./indicators/technicals').atr(
          slice.map(b => b.high),
          slice.map(b => b.low),
          slice.map(b => b.close),
          14
        );
        const currentATR = atrVals[atrVals.length - 1];
        risk.updateTrailingStop(symbol, currentPrice, currentATR);
        const exitCheck = risk.checkExitConditions(symbol, currentPrice, signal);

        if (exitCheck && (exitCheck.action === 'CLOSE' || exitCheck.action === 'PARTIAL')) {
          const trade = risk.closePosition(symbol, currentPrice, exitCheck.reason);
          if (trade) {
            trades.push(trade);
            position = null;
            if (verbose) {
              const emoji = trade.pnl > 0 ? '✅' : '❌';
              console.log(`    ${emoji} ${symbol} CLOSE @ $${currentPrice.toFixed(2)} | PnL: $${trade.pnl.toFixed(2)} | ${exitCheck.reason}`);
            }
          }
        }
      }

      // Check entry if not in position
      if (!position && signal.confidence >= minConfidence &&
          (signal.signal === 'BUY' || signal.signal === 'STRONG_BUY')) {
        const { allowed } = risk.canTrade(symbol);
        if (allowed) {
          const shares = risk.calculatePositionSize(
            currentPrice,
            signal.levels.stopLoss,
            signal
          );
          if (shares > 0 && shares * currentPrice <= risk.currentEquity) {
            position = risk.openPosition(
              symbol,
              currentPrice,
              shares,
              signal.levels.stopLoss,
              [signal.levels.target1, signal.levels.target2, signal.levels.target3],
              signal
            );
            if (verbose) {
              console.log(`    📈 ${symbol} BUY  @ $${currentPrice.toFixed(2)} | ${shares} shares | Score: ${signal.score}`);
            }
          }
        }
      }
    }

    // Force close any open position at end
    if (position) {
      const lastPrice = bars[bars.length - 1].close;
      const trade = risk.closePosition(symbol, lastPrice, 'End of backtest');
      if (trade) trades.push(trade);
    }

    const stats = risk.getStats();
    return {
      symbol,
      trades: stats.trades,
      wins: stats.wins,
      losses: stats.losses,
      winRate: stats.winRate,
      totalPnL: stats.totalPnL,
      profitFactor: stats.profitFactor,
      maxDrawdown: stats.maxDrawdown,
      sharpeRatio: stats.sharpeRatio,
      finalEquity: stats.currentEquity,
      totalReturn: stats.totalReturn,
      tradeList: trades
    };
  }

  _printReport(results, startingCapital) {
    const totalPnL = results.reduce((a, r) => a + r.totalPnL, 0);
    const totalTrades = results.reduce((a, r) => a + r.trades, 0);
    const totalWins = results.reduce((a, r) => a + r.wins, 0);
    const overallWinRate = totalTrades > 0 ? ((totalWins / totalTrades) * 100).toFixed(1) : 0;
    const totalReturn = ((totalPnL / startingCapital) * 100).toFixed(2);
    const avgPF = results.reduce((a, r) => a + r.profitFactor, 0) / results.length;
    const avgDD = results.reduce((a, r) => a + r.maxDrawdown, 0) / results.length;

    console.log('\n╔══════════════════════════════════════════════════════╗');
    console.log('║                  BACKTEST RESULTS                   ║');
    console.log('╠══════════════════════════════════════════════════════╣');
    console.log(`║  Total Trades    : ${String(totalTrades).padEnd(33)}║`);
    console.log(`║  Win Rate        : ${String(overallWinRate + '%').padEnd(33)}║`);
    console.log(`║  Total P&L       : ${String('$' + totalPnL.toFixed(2)).padEnd(33)}║`);
    console.log(`║  Total Return    : ${String(totalReturn + '%').padEnd(33)}║`);
    console.log(`║  Avg Profit Fac. : ${String(avgPF.toFixed(2)).padEnd(33)}║`);
    console.log(`║  Avg Max Drawdown: ${String(avgDD.toFixed(2) + '%').padEnd(33)}║`);
    console.log('╠══════════════════════════════════════════════════════╣');
    console.log('║  Per-Symbol Breakdown:                               ║');

    for (const r of results) {
      const line = `  ${r.symbol.padEnd(6)} | ${r.trades}T | ${r.winRate}% WR | $${r.totalPnL.toFixed(0)} | PF:${r.profitFactor}`;
      console.log(`║  ${line.padEnd(52)}║`);
    }

    console.log('╚══════════════════════════════════════════════════════╝\n');
  }
}

// ─── Run if called directly ───────────────────────────────────────────────────
if (require.main === module) {
  const symbols = (process.env.WATCHLIST || 'AAPL,TSLA,NVDA,AMD,MSFT').split(',');
  const bt = new Backtester();
  bt.run(symbols, {
    startingCapital: parseFloat(process.env.STARTING_CAPITAL || 10000),
    barsPerSymbol: 400,
    minConfidence: 30,
    verbose: process.argv.includes('--verbose')
  }).catch(console.error);
}

module.exports = Backtester;
