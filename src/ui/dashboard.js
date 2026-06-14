'use strict';

/**
 * CLI Dashboard — renders a live terminal UI for the trading bot.
 * Uses ANSI escape codes for color and layout.
 */

const COLORS = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  dim: '\x1b[2m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  white: '\x1b[37m',
  bgGreen: '\x1b[42m',
  bgRed: '\x1b[41m',
  bgBlue: '\x1b[44m',
  bgYellow: '\x1b[43m'
};

const c = COLORS;

function colorize(text, ...colors) {
  return colors.map(col => c[col] || '').join('') + text + c.reset;
}

function pad(str, len, right = false) {
  str = String(str);
  if (str.length >= len) return str.slice(0, len);
  const padding = ' '.repeat(len - str.length);
  return right ? padding + str : str + padding;
}

function pnlColor(val) {
  if (val > 0) return colorize(`+$${val.toFixed(2)}`, 'green', 'bright');
  if (val < 0) return colorize(`-$${Math.abs(val).toFixed(2)}`, 'red', 'bright');
  return colorize('$0.00', 'dim');
}

function signalColor(signal) {
  const map = {
    STRONG_BUY: colorize('⬆ STRONG BUY', 'green', 'bright'),
    BUY: colorize('↑ BUY       ', 'green'),
    NEUTRAL: colorize('→ NEUTRAL   ', 'yellow'),
    SELL: colorize('↓ SELL      ', 'red'),
    STRONG_SELL: colorize('⬇ STRONG SELL', 'red', 'bright')
  };
  return map[signal] || colorize(signal, 'dim');
}

function confidenceBar(confidence) {
  const filled = Math.round(confidence / 5);
  const empty = 20 - filled;
  const bar = '█'.repeat(filled) + '░'.repeat(empty);
  if (confidence >= 70) return colorize(bar, 'green');
  if (confidence >= 40) return colorize(bar, 'yellow');
  return colorize(bar, 'red');
}

class Dashboard {
  constructor() {
    this.lastRender = 0;
    this.renderInterval = 2000; // ms
    this.startTime = Date.now();
    this.scanCount = 0;
    this.alerts = [];
  }

  clear() {
    process.stdout.write('\x1b[2J\x1b[H');
  }

  addAlert(msg, type = 'info') {
    this.alerts.unshift({ msg, type, time: new Date().toLocaleTimeString() });
    if (this.alerts.length > 8) this.alerts.pop();
  }

  render(state) {
    const now = Date.now();
    if (now - this.lastRender < this.renderInterval) return;
    this.lastRender = now;

    this.clear();
    this._renderHeader(state);
    this._renderPortfolio(state);
    this._renderSignals(state);
    this._renderPositions(state);
    this._renderStats(state);
    this._renderAlerts();
    this._renderFooter();
  }

  _renderHeader(state) {
    const uptime = Math.floor((Date.now() - this.startTime) / 1000);
    const h = Math.floor(uptime / 3600);
    const m = Math.floor((uptime % 3600) / 60);
    const s = uptime % 60;
    const uptimeStr = `${h}h ${m}m ${s}s`;
    const mode = state.mode === 'live' ? colorize(' LIVE ', 'bgRed', 'white', 'bright') : colorize(' PAPER ', 'bgBlue', 'white', 'bright');
    const time = new Date().toLocaleTimeString();

    console.log(colorize('╔══════════════════════════════════════════════════════════════════════╗', 'cyan'));
    console.log(colorize('║', 'cyan') + colorize('        🤖  AI DayTrader Pro  —  Powered by Multi-Strategy AI        ', 'bright') + colorize('║', 'cyan'));
    console.log(colorize('╠══════════════════════════════════════════════════════════════════════╣', 'cyan'));
    console.log(colorize('║', 'cyan') + `  Mode: ${mode}  Time: ${colorize(time, 'yellow')}  Uptime: ${colorize(uptimeStr, 'dim')}  Scans: ${colorize(String(state.scanCount || 0), 'cyan')}              ` + colorize('║', 'cyan'));
    console.log(colorize('╚══════════════════════════════════════════════════════════════════════╝', 'cyan'));
  }

  _renderPortfolio(state) {
    const stats = state.stats || {};
    const equity = stats.currentEquity || state.capital || 10000;
    const dailyPnL = stats.dailyPnL || 0;
    const totalReturn = stats.totalReturn || 0;
    const winRate = stats.winRate || 0;

    console.log('');
    console.log(colorize('  ── PORTFOLIO ─────────────────────────────────────────────────────────', 'dim'));
    console.log(`  Equity: ${colorize('$' + equity.toLocaleString('en-US', { minimumFractionDigits: 2 }), 'bright', 'white')}   Daily P&L: ${pnlColor(dailyPnL)}   Total Return: ${totalReturn >= 0 ? colorize('+' + totalReturn + '%', 'green') : colorize(totalReturn + '%', 'red')}`);
    console.log(`  Trades: ${colorize(String(stats.trades || 0), 'cyan')}   Win Rate: ${colorize(winRate + '%', winRate >= 50 ? 'green' : 'red')}   Profit Factor: ${colorize(String(stats.profitFactor || 'N/A'), 'yellow')}   Sharpe: ${colorize(String(stats.sharpeRatio || 'N/A'), 'magenta')}`);
    console.log(`  Open Positions: ${colorize(String(stats.openPositions || 0), 'cyan')}/${state.maxPositions || 5}   Consecutive Losses: ${colorize(String(stats.consecutiveLosses || 0), stats.consecutiveLosses >= 3 ? 'red' : 'dim')}`);
  }

  _renderSignals(state) {
    const signals = state.signals || [];
    if (signals.length === 0) return;

    console.log('');
    console.log(colorize('  ── LIVE SIGNALS ───────────────────────────────────────────────────────', 'dim'));
    console.log(`  ${'SYMBOL'.padEnd(8)} ${'SIGNAL'.padEnd(18)} ${'SCORE'.padEnd(8)} ${'CONF'.padEnd(8)} ${'ENTRY'.padEnd(10)} ${'STOP'.padEnd(10)} ${'T1'.padEnd(10)} REASONS`);
    console.log('  ' + '─'.repeat(100));

    for (const s of signals.slice(0, 10)) {
      const sym = colorize(pad(s.symbol, 7), 'bright');
      const sig = signalColor(s.signal);
      const score = s.score >= 0 ? colorize(pad('+' + s.score, 7, true), 'green') : colorize(pad(s.score, 7, true), 'red');
      const conf = colorize(pad(s.confidence + '%', 7), s.confidence >= 60 ? 'green' : s.confidence >= 35 ? 'yellow' : 'dim');
      const entry = colorize('$' + s.levels.entry, 'white');
      const stop = colorize('$' + s.levels.stopLoss, 'red');
      const t1 = colorize('$' + s.levels.target1, 'green');
      const reason = s.reasons ? s.reasons[0] || '' : '';
      console.log(`  ${sym} ${sig} ${score} ${conf} ${pad(entry, 10)} ${pad(stop, 10)} ${pad(t1, 10)} ${colorize(reason.slice(0, 40), 'dim')}`);
    }
  }

  _renderPositions(state) {
    const positions = state.positions || [];
    if (positions.length === 0) return;

    console.log('');
    console.log(colorize('  ── OPEN POSITIONS ─────────────────────────────────────────────────────', 'dim'));
    console.log(`  ${'SYMBOL'.padEnd(8)} ${'SHARES'.padEnd(8)} ${'ENTRY'.padEnd(10)} ${'CURRENT'.padEnd(10)} ${'P&L'.padEnd(12)} ${'STOP'.padEnd(10)} ${'TARGET'.padEnd(10)} HOLD`);
    console.log('  ' + '─'.repeat(90));

    for (const pos of positions) {
      const pnl = (pos.currentPrice - pos.entryPrice) * pos.shares;
      const pnlPct = ((pos.currentPrice - pos.entryPrice) / pos.entryPrice * 100).toFixed(1);
      const holdMin = Math.floor((Date.now() - new Date(pos.openTime).getTime()) / 60000);
      const sym = colorize(pad(pos.symbol, 7), 'bright');
      const pnlStr = pnl >= 0 ? colorize(`+$${pnl.toFixed(2)} (+${pnlPct}%)`, 'green') : colorize(`-$${Math.abs(pnl).toFixed(2)} (${pnlPct}%)`, 'red');
      console.log(`  ${sym} ${pad(pos.shares, 7)} $${pad(pos.entryPrice.toFixed(2), 9)} $${pad(pos.currentPrice.toFixed(2), 9)} ${pad(pnlStr, 22)} $${pad(pos.stopLoss.toFixed(2), 9)} $${pad(pos.targets[0].toFixed(2), 9)} ${holdMin}m`);
    }
  }

  _renderStats(state) {
    const stats = state.stats || {};
    if (!stats.trades) return;

    console.log('');
    console.log(colorize('  ── PERFORMANCE ────────────────────────────────────────────────────────', 'dim'));
    const maxDD = stats.maxDrawdown || 0;
    const ddColor = maxDD > 10 ? 'red' : maxDD > 5 ? 'yellow' : 'green';
    console.log(`  Max Drawdown: ${colorize(maxDD + '%', ddColor)}   Avg Win: ${colorize('$' + (stats.avgWin || 0), 'green')}   Avg Loss: ${colorize('$' + (stats.avgLoss || 0), 'red')}`);
  }

  _renderAlerts() {
    if (this.alerts.length === 0) return;
    console.log('');
    console.log(colorize('  ── ALERTS ──────────────────────────────────────────────────────────────', 'dim'));
    for (const alert of this.alerts.slice(0, 5)) {
      const icon = alert.type === 'buy' ? '📈' : alert.type === 'sell' ? '📉' : alert.type === 'warn' ? '⚠️ ' : 'ℹ️ ';
      console.log(`  ${icon} ${colorize(alert.time, 'dim')} ${alert.msg}`);
    }
  }

  _renderFooter() {
    console.log('');
    console.log(colorize('  ── CONTROLS ────────────────────────────────────────────────────────────', 'dim'));
    console.log(`  ${colorize('Ctrl+C', 'yellow')} to stop  |  ${colorize('--mode=paper', 'cyan')} for paper trading  |  ${colorize('--mode=live', 'red')} for live trading`);
    console.log('');
  }
}

module.exports = Dashboard;
