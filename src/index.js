#!/usr/bin/env node
'use strict';

require('dotenv').config();

const args = process.argv.slice(2);
const getArg = (name) => {
  const arg = args.find(a => a.startsWith(`--${name}=`));
  return arg ? arg.split('=')[1] : null;
};
const hasFlag = (name) => args.includes(`--${name}`);

const mode = getArg('mode') || process.env.TRADING_MODE || 'paper';
const runBacktest = hasFlag('backtest') || args[0] === 'backtest';

// ─── ASCII Banner ─────────────────────────────────────────────────────────────
function printBanner() {
  console.log('\x1b[36m');
  console.log('  ╔═══════════════════════════════════════════════════════════╗');
  console.log('  ║                                                           ║');
  console.log('  ║    ██████╗  █████╗ ██╗   ██╗████████╗██████╗  █████╗    ║');
  console.log('  ║    ██╔══██╗██╔══██╗╚██╗ ██╔╝╚══██╔══╝██╔══██╗██╔══██╗  ║');
  console.log('  ║    ██║  ██║███████║ ╚████╔╝    ██║   ██████╔╝███████║  ║');
  console.log('  ║    ██║  ██║██╔══██║  ╚██╔╝     ██║   ██╔══██╗██╔══██║  ║');
  console.log('  ║    ██████╔╝██║  ██║   ██║      ██║   ██║  ██║██║  ██║  ║');
  console.log('  ║    ╚═════╝ ╚═╝  ╚═╝   ╚═╝      ╚═╝   ╚═╝  ╚═╝╚═╝  ╚═╝  ║');
  console.log('  ║                                                           ║');
  console.log('  ║         🤖  AI DayTrader Pro  v1.0.0                     ║');
  console.log('  ║         Multi-Strategy AI Day Trading Bot                ║');
  console.log('  ║         Inspired by StockHero — Built to Win             ║');
  console.log('  ║                                                           ║');
  console.log('  ╚═══════════════════════════════════════════════════════════╝');
  console.log('\x1b[0m');
}

// ─── Help ─────────────────────────────────────────────────────────────────────
function printHelp() {
  console.log(`
  \x1b[1mUsage:\x1b[0m
    node src/index.js [options]

  \x1b[1mModes:\x1b[0m
    --mode=paper          Paper trading (default, no real money)
    --mode=live           Live trading (requires Alpaca API keys)
    --backtest            Run backtesting on historical data

  \x1b[1mOptions:\x1b[0m
    --watchlist=AAPL,TSLA Set custom watchlist (overrides .env)
    --capital=10000       Starting capital for paper trading
    --confidence=30       Minimum signal confidence (0-100)
    --interval=60         Scan interval in seconds
    --verbose             Verbose logging

  \x1b[1mExamples:\x1b[0m
    node src/index.js --mode=paper
    node src/index.js --mode=paper --watchlist=AAPL,NVDA,TSLA --capital=25000
    node src/index.js --backtest --watchlist=AAPL,TSLA,NVDA
    node src/index.js --mode=live  # Requires API keys in .env

  \x1b[1mSetup:\x1b[0m
    1. Copy .env.example to .env
    2. Add your Alpaca API keys (free at alpaca.markets)
    3. Run: node src/index.js --mode=paper

  \x1b[1mStrategies Used:\x1b[0m
    • RSI + MACD Confluence (20% weight)
    • Supertrend + ADX Trend Following (20% weight)
    • Bollinger Band Breakout (15% weight)
    • Volume Surge + OBV Divergence (15% weight)
    • Stochastic + Williams %R (10% weight)
    • Squeeze Momentum (10% weight)
    • Multi-timeframe EMA Alignment (5% weight)
    • Price Action Patterns (5% weight)

  \x1b[1mRisk Management:\x1b[0m
    • ATR-based position sizing
    • Kelly Criterion optimization
    • Trailing stops
    • 3-target partial exits (33%/33%/34%)
    • Daily loss limits
    • Portfolio heat monitoring
    • Consecutive loss protection
`);
}

// ─── Main ─────────────────────────────────────────────────────────────────────
async function main() {
  printBanner();

  if (hasFlag('help') || hasFlag('h')) {
    printHelp();
    process.exit(0);
  }

  const config = {
    mode,
    watchlist: getArg('watchlist') || process.env.WATCHLIST,
    startingCapital: parseFloat(getArg('capital') || process.env.STARTING_CAPITAL || 10000),
    minConfidence: parseInt(getArg('confidence') || 30),
    scanInterval: parseInt(getArg('interval') || process.env.SCAN_INTERVAL || 60),
    alpacaKey: process.env.ALPACA_API_KEY,
    alpacaSecret: process.env.ALPACA_SECRET_KEY,
    alpacaBase: process.env.ALPACA_BASE_URL,
    avKey: process.env.ALPHA_VANTAGE_KEY
  };

  if (runBacktest) {
    const Backtester = require('./backtest');
    const symbols = (config.watchlist || 'AAPL,TSLA,NVDA,AMD,MSFT').split(',').map(s => s.trim());
    const bt = new Backtester(config);
    await bt.run(symbols, {
      startingCapital: config.startingCapital,
      barsPerSymbol: 400,
      minConfidence: config.minConfidence,
      verbose: hasFlag('verbose')
    });
    return;
  }

  if (mode === 'live') {
    if (!config.alpacaKey || config.alpacaKey === 'your_alpaca_api_key_here') {
      console.error('\x1b[31m  ❌ ERROR: Live mode requires ALPACA_API_KEY in .env file\x1b[0m');
      console.error('  Copy .env.example to .env and add your Alpaca API keys.');
      console.error('  Get free paper trading keys at: https://alpaca.markets\n');
      process.exit(1);
    }
    console.log('\x1b[31m  ⚠️  LIVE TRADING MODE — Real money at risk!\x1b[0m');
    console.log('  Starting in 5 seconds... Press Ctrl+C to cancel.\n');
    await new Promise(r => setTimeout(r, 5000));
  } else {
    console.log('  📄 Paper trading mode — No real money at risk');
    console.log('  💡 Tip: Add Alpaca API keys to .env for real market data\n');
  }

  const TradingBot = require('./tradingBot');
  const bot = new TradingBot(config);
  await bot.start();
}

main().catch(err => {
  console.error('\x1b[31m  Fatal error:\x1b[0m', err.message);
  process.exit(1);
});
