#!/usr/bin/env node
'use strict';

/**
 * Demo Mode — Runs a fast simulation showing the bot's signal engine
 * and paper trading in action using synthetic market data.
 * No API keys required.
 */

require('dotenv').config();
const MarketDataProvider = require('./data/marketData');
const SignalEngine = require('./strategies/signalEngine');
const RiskManager = require('./risk/riskManager');

const COLORS = {
  reset: '\x1b[0m', bright: '\x1b[1m', dim: '\x1b[2m',
  green: '\x1b[32m', red: '\x1b[31m', yellow: '\x1b[33m',
  cyan: '\x1b[36m', magenta: '\x1b[35m', white: '\x1b[37m'
};
const c = (text, ...cols) => cols.map(k => COLORS[k] || '').join('') + text + COLORS.reset;

async function runDemo() {
  console.clear();
  console.log(c('\n  ╔══════════════════════════════════════════════════════════╗', 'cyan'));
  console.log(c('  ║   🤖  AI DayTrader Pro — DEMO MODE (No API Key Needed)  ║', 'cyan', 'bright'));
  console.log(c('  ╚══════════════════════════════════════════════════════════╝\n', 'cyan'));

  const symbols = ['AAPL', 'TSLA', 'NVDA', 'AMD', 'MSFT', 'META', 'AMZN', 'GOOGL'];
  const capital = 25000;
  const dataProvider = new MarketDataProvider();
  const signalEngine = new SignalEngine();
  const riskManager = new RiskManager({ startingCapital: capital });

  console.log(c('  📊 Scanning market for opportunities...\n', 'yellow'));

  const results = [];

  for (const symbol of symbols) {
    process.stdout.write(`  Analyzing ${c(symbol.padEnd(6), 'bright', 'cyan')} `);
    const bars = dataProvider.generateSyntheticBars(symbol, 200);
    const signal = signalEngine.analyze(bars);
    signal.symbol = symbol;
    signal.price = bars[bars.length - 1].close;
    results.push(signal);

    // Animate
    for (let i = 0; i < 5; i++) {
      process.stdout.write('.');
      await sleep(80);
    }

    const sigColor = signal.signal.includes('BUY') ? 'green' : signal.signal.includes('SELL') ? 'red' : 'yellow';
    console.log(` ${c(signal.signal.padEnd(12), sigColor, 'bright')} Score: ${c(String(signal.score).padStart(6), signal.score > 0 ? 'green' : 'red')} | Conf: ${c(signal.confidence + '%', 'yellow')}`);
  }

  // Sort by score
  results.sort((a, b) => b.score - a.score);

  console.log(c('\n  ── TOP SIGNALS ─────────────────────────────────────────────────────', 'dim'));
  console.log(`\n  ${'SYMBOL'.padEnd(8)} ${'SIGNAL'.padEnd(14)} ${'SCORE'.padEnd(8)} ${'CONF'.padEnd(8)} ${'ENTRY'.padEnd(10)} ${'STOP'.padEnd(10)} ${'TARGET 1'.padEnd(10)} TOP REASON`);
  console.log('  ' + '─'.repeat(110));

  for (const s of results) {
    const sigColor = s.signal.includes('BUY') ? 'green' : s.signal.includes('SELL') ? 'red' : 'yellow';
    const scoreStr = (s.score > 0 ? '+' : '') + s.score;
    console.log(
      `  ${c(s.symbol.padEnd(7), 'bright')} ` +
      `${c(s.signal.padEnd(13), sigColor)} ` +
      `${c(scoreStr.padStart(7), s.score > 0 ? 'green' : 'red')} ` +
      `${c((s.confidence + '%').padEnd(7), 'yellow')} ` +
      `$${String(s.levels.entry).padEnd(9)} ` +
      `$${c(String(s.levels.stopLoss).padEnd(9), 'red')} ` +
      `$${c(String(s.levels.target1).padEnd(9), 'green')} ` +
      `${c((s.reasons[0] || '').slice(0, 45), 'dim')}`
    );
  }

  // Simulate paper trades
  console.log(c('\n  ── PAPER TRADING SIMULATION ────────────────────────────────────────', 'dim'));
  console.log(`\n  Starting capital: ${c('$' + capital.toLocaleString(), 'bright', 'white')}\n`);

  const buySignals = results.filter(s => s.signal === 'BUY' || s.signal === 'STRONG_BUY');
  const trades = [];

  for (const signal of buySignals.slice(0, 3)) {
    const { allowed } = riskManager.canTrade(signal.symbol);
    if (!allowed) continue;

    const shares = riskManager.calculatePositionSize(signal.levels.entry, signal.levels.stopLoss, signal);
    if (shares <= 0) continue;

    riskManager.openPosition(
      signal.symbol, signal.levels.entry, shares,
      signal.levels.stopLoss,
      [signal.levels.target1, signal.levels.target2, signal.levels.target3],
      signal
    );

    console.log(`  📈 ${c('BUY', 'green', 'bright')}  ${c(signal.symbol, 'bright')} — ${shares} shares @ $${signal.levels.entry} | Stop: $${signal.levels.stopLoss} | T1: $${signal.levels.target1}`);
    await sleep(300);

    // Simulate price movement
    const outcome = Math.random();
    let exitPrice, exitReason;
    if (outcome > 0.35) {
      // Win — hit target 1
      exitPrice = signal.levels.target1;
      exitReason = 'Target 1 reached';
    } else if (outcome > 0.15) {
      // Small loss
      exitPrice = signal.levels.entry * (1 - 0.008);
      exitReason = 'Trailing stop';
    } else {
      // Stop loss
      exitPrice = signal.levels.stopLoss;
      exitReason = 'Stop loss triggered';
    }

    await sleep(500);
    const trade = riskManager.closePosition(signal.symbol, exitPrice, exitReason);
    if (trade) {
      trades.push(trade);
      const emoji = trade.pnl > 0 ? '✅' : '❌';
      const pnlStr = trade.pnl > 0 ? c(`+$${trade.pnl.toFixed(2)}`, 'green', 'bright') : c(`-$${Math.abs(trade.pnl).toFixed(2)}`, 'red', 'bright');
      console.log(`  ${emoji} ${c('CLOSE', trade.pnl > 0 ? 'green' : 'red', 'bright')} ${c(signal.symbol, 'bright')} @ $${exitPrice.toFixed(2)} | P&L: ${pnlStr} | ${exitReason}`);
    }
    await sleep(200);
  }

  // Final stats
  const stats = riskManager.getStats();
  console.log(c('\n  ── SIMULATION RESULTS ──────────────────────────────────────────────', 'dim'));
  console.log(`\n  Trades:        ${c(String(stats.trades || 0), 'cyan')}`);
  console.log(`  Win Rate:      ${c((stats.winRate || 0) + '%', stats.winRate >= 50 ? 'green' : 'red')}`);
  console.log(`  Total P&L:     ${stats.totalPnL >= 0 ? c('+$' + (stats.totalPnL || 0).toFixed(2), 'green', 'bright') : c('-$' + Math.abs(stats.totalPnL || 0).toFixed(2), 'red', 'bright')}`);
  console.log(`  Final Equity:  ${c('$' + (stats.currentEquity || capital).toLocaleString('en-US', { minimumFractionDigits: 2 }), 'bright', 'white')}`);
  console.log(`  Profit Factor: ${c(String(stats.profitFactor || 'N/A'), 'yellow')}`);

  console.log(c('\n  ── NEXT STEPS ──────────────────────────────────────────────────────', 'dim'));
  console.log(`
  1. ${c('Paper Trade:', 'yellow', 'bright')} node src/index.js --mode=paper
  2. ${c('Backtest:', 'yellow', 'bright')}    node src/index.js --backtest --watchlist=AAPL,TSLA,NVDA
  3. ${c('Live Trade:', 'red', 'bright')}     Add Alpaca API keys to .env → node src/index.js --mode=live
  4. ${c('Help:', 'cyan', 'bright')}          node src/index.js --help

  ${c('Get free paper trading API keys at: https://alpaca.markets', 'dim')}
`);
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

runDemo().catch(console.error);
