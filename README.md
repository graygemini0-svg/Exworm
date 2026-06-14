# 🤖 AI DayTrader Pro

> A high-performance AI day trading bot inspired by StockHero — built with a multi-strategy confluence engine, advanced risk management, and real-time paper/live trading support.

---

## ✨ Features

### 🧠 AI Signal Engine (8 Strategies, Weighted Confluence)
| Strategy | Weight | Description |
|---|---|---|
| RSI + MACD Confluence | 20% | Oversold/overbought + momentum crossovers |
| Supertrend + ADX | 20% | Trend direction + strength filter |
| Bollinger Band Breakout | 15% | Squeeze releases, band touches, mean reversion |
| Volume Surge + OBV Divergence | 15% | Institutional buying detection |
| Stochastic + Williams %R | 10% | Dual oscillator confirmation |
| Squeeze Momentum (LazyBear) | 10% | Volatility compression breakouts |
| Multi-timeframe EMA Alignment | 5% | EMA 8/21/50 trend alignment |
| Price Action Patterns | 5% | Engulfing candles, hammers, HH/HL structure |

### 💰 Risk Management
- **ATR-based position sizing** — risk exactly 1% per trade
- **Kelly Criterion** — dynamically adjusts size based on win rate
- **3-target partial exits** — lock in profits at T1 (33%), T2 (33%), T3 (34%)
- **Trailing stops** — trail at 2x ATR below high water mark
- **Daily loss limit** — stops trading if down 2% for the day
- **Portfolio heat** — max 6% total risk exposure at once
- **Consecutive loss protection** — cools off after 4 losses in a row

### 📊 Data Sources (with fallback chain)
1. **Alpaca Markets** (free paper trading API)
2. **Yahoo Finance** (no key needed)
3. **Alpha Vantage** (free tier)
4. **Synthetic data** (for demo/backtesting without any API)

---

## 🚀 Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Run the demo (no API keys needed)
node src/demo.js

# 3. Run a backtest
node src/index.js --backtest --watchlist=AAPL,TSLA,NVDA

# 4. Start paper trading
node src/index.js --mode=paper

# 5. Start live trading (requires Alpaca API keys)
cp .env.example .env
# Edit .env with your keys
node src/index.js --mode=live
```

---

## ⚙️ Configuration

Copy `.env.example` to `.env` and configure:

```env
# Broker (Alpaca — free at alpaca.markets)
ALPACA_API_KEY=your_key
ALPACA_SECRET_KEY=your_secret
ALPACA_BASE_URL=https://paper-api.alpaca.markets

# Trading
TRADING_MODE=paper
STARTING_CAPITAL=10000
WATCHLIST=AAPL,TSLA,NVDA,AMD,MSFT,AMZN,META,GOOGL,SPY,QQQ

# Risk
MAX_POSITION_SIZE=0.05    # 5% max per trade
MAX_DAILY_LOSS=0.02       # Stop if down 2%
RISK_PER_TRADE=0.01       # Risk 1% per trade
MAX_OPEN_POSITIONS=5
```

---

## 📋 Commands

```bash
node src/index.js --help                          # Show help
node src/demo.js                                  # Demo (no API needed)
node src/index.js --mode=paper                    # Paper trade
node src/index.js --mode=live                     # Live trade
node src/index.js --backtest                      # Backtest default watchlist
node src/index.js --backtest --verbose            # Backtest with trade log
node src/index.js --watchlist=AAPL,NVDA,TSLA      # Custom watchlist
node src/index.js --capital=25000                 # Custom capital
node src/index.js --confidence=50                 # Higher signal threshold
node src/index.js --interval=30                   # Scan every 30 seconds
```

---

## 📁 Project Structure

```
src/
├── index.js              # Main entry point + CLI
├── tradingBot.js         # Core bot orchestrator
├── backtest.js           # Backtesting engine
├── demo.js               # Demo mode (no API needed)
├── indicators/
│   └── technicals.js     # 15+ technical indicators (pure JS)
├── strategies/
│   └── signalEngine.js   # 8-strategy AI signal engine
├── risk/
│   └── riskManager.js    # Position sizing, stops, limits
├── data/
│   └── marketData.js     # Multi-source data provider
├── ui/
│   └── dashboard.js      # Live CLI dashboard
└── utils/
    └── logger.js         # Trade logging to file
```

---

## 📈 Technical Indicators Implemented

- SMA, EMA (multiple periods)
- RSI (Relative Strength Index)
- MACD (Moving Average Convergence Divergence)
- Bollinger Bands
- ATR (Average True Range)
- VWAP (Volume Weighted Average Price)
- Stochastic Oscillator
- Williams %R
- CCI (Commodity Channel Index)
- OBV (On-Balance Volume)
- ADX (Average Directional Index)
- Supertrend
- Volume-Weighted RSI
- Pivot Points (R1/R2/R3, S1/S2/S3)
- Squeeze Momentum (LazyBear)

---

## ⚠️ Disclaimer

This software is for **educational purposes only**. Day trading involves substantial risk of loss. Past performance does not guarantee future results. Always paper trade first and never risk money you cannot afford to lose.

---

## 🔑 Getting Free API Keys

- **Alpaca** (recommended): https://alpaca.markets — Free paper trading, real market data
- **Alpha Vantage**: https://www.alphavantage.co — Free tier (5 req/min)
- **Polygon.io**: https://polygon.io — Free tier available
