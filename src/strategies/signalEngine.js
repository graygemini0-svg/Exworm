'use strict';

const ti = require('../indicators/technicals');

/**
 * AI Signal Engine
 * Multi-strategy confluence scoring system.
 * Each strategy votes with a score from -100 (strong sell) to +100 (strong buy).
 * Final signal = weighted average of all strategy scores.
 *
 * Strategies:
 *  1. RSI + MACD Confluence
 *  2. Bollinger Band Breakout
 *  3. Supertrend + ADX Trend Following
 *  4. Volume Surge + OBV Divergence
 *  5. Stochastic + Williams %R Oversold/Overbought
 *  6. Squeeze Momentum
 *  7. Multi-timeframe EMA alignment
 *  8. Price Action (Higher Highs / Lower Lows)
 */

class SignalEngine {
  constructor(config = {}) {
    this.minBars = config.minBars || 60;
    this.weights = {
      rsiMacd: 0.20,
      bollinger: 0.15,
      supertrend: 0.20,
      volume: 0.15,
      stochWilliams: 0.10,
      squeeze: 0.10,
      emaAlignment: 0.05,
      priceAction: 0.05
    };
  }

  // ─── Main analysis entry point ────────────────────────────────────────────
  analyze(bars) {
    if (!bars || bars.length < this.minBars) {
      return { signal: 'NEUTRAL', score: 0, confidence: 0, reasons: ['Insufficient data'] };
    }

    const closes = bars.map(b => b.close);
    const highs = bars.map(b => b.high);
    const lows = bars.map(b => b.low);
    const volumes = bars.map(b => b.volume);

    const scores = {};
    const reasons = [];

    // ── Strategy 1: RSI + MACD ──────────────────────────────────────────────
    scores.rsiMacd = this._rsiMacdStrategy(closes, reasons);

    // ── Strategy 2: Bollinger Bands ─────────────────────────────────────────
    scores.bollinger = this._bollingerStrategy(closes, highs, lows, reasons);

    // ── Strategy 3: Supertrend + ADX ────────────────────────────────────────
    scores.supertrend = this._supertrendStrategy(highs, lows, closes, reasons);

    // ── Strategy 4: Volume Analysis ─────────────────────────────────────────
    scores.volume = this._volumeStrategy(closes, volumes, reasons);

    // ── Strategy 5: Stochastic + Williams %R ────────────────────────────────
    scores.stochWilliams = this._stochWilliamsStrategy(highs, lows, closes, reasons);

    // ── Strategy 6: Squeeze Momentum ────────────────────────────────────────
    scores.squeeze = this._squeezeStrategy(highs, lows, closes, reasons);

    // ── Strategy 7: EMA Alignment ────────────────────────────────────────────
    scores.emaAlignment = this._emaAlignmentStrategy(closes, reasons);

    // ── Strategy 8: Price Action ─────────────────────────────────────────────
    scores.priceAction = this._priceActionStrategy(closes, highs, lows, reasons);

    // ── Weighted final score ─────────────────────────────────────────────────
    const finalScore = Object.entries(this.weights).reduce((acc, [key, weight]) => {
      return acc + (scores[key] || 0) * weight;
    }, 0);

    const confidence = Math.min(100, Math.abs(finalScore));
    let signal = 'NEUTRAL';
    if (finalScore >= 25) signal = 'BUY';
    if (finalScore >= 50) signal = 'STRONG_BUY';
    if (finalScore <= -25) signal = 'SELL';
    if (finalScore <= -50) signal = 'STRONG_SELL';

    // ── Entry/Exit levels ────────────────────────────────────────────────────
    const lastClose = closes[closes.length - 1];
    const atrVals = ti.atr(highs, lows, closes, 14);
    const currentATR = atrVals[atrVals.length - 1];
    const pivots = ti.pivotPoints(
      highs[highs.length - 1],
      lows[lows.length - 1],
      lastClose
    );

    return {
      signal,
      score: parseFloat(finalScore.toFixed(2)),
      confidence: parseFloat(confidence.toFixed(1)),
      scores,
      reasons: reasons.slice(0, 8), // top 8 reasons
      levels: {
        entry: parseFloat(lastClose.toFixed(2)),
        stopLoss: parseFloat((lastClose - 2 * currentATR).toFixed(2)),
        target1: parseFloat((lastClose + 2 * currentATR).toFixed(2)),
        target2: parseFloat((lastClose + 4 * currentATR).toFixed(2)),
        target3: parseFloat((lastClose + 6 * currentATR).toFixed(2)),
        atr: parseFloat(currentATR.toFixed(4)),
        pivotR1: parseFloat(pivots.r1.toFixed(2)),
        pivotS1: parseFloat(pivots.s1.toFixed(2))
      }
    };
  }

  // ─── Strategy 1: RSI + MACD Confluence ───────────────────────────────────
  _rsiMacdStrategy(closes, reasons) {
    const rsiVals = ti.rsi(closes, 14);
    const { macdLine, signalLine, histogram } = ti.macd(closes);
    const rsi = rsiVals[rsiVals.length - 1];
    const prevRsi = rsiVals[rsiVals.length - 2];
    const hist = histogram[histogram.length - 1];
    const prevHist = histogram[histogram.length - 2];
    const macdVal = macdLine[macdLine.length - 1];
    const sigVal = signalLine[signalLine.length - 1];

    let score = 0;

    // RSI signals
    if (rsi < 30) { score += 60; reasons.push(`RSI oversold (${rsi.toFixed(1)}) — reversal likely`); }
    else if (rsi < 40) { score += 30; reasons.push(`RSI approaching oversold (${rsi.toFixed(1)})`); }
    else if (rsi > 70) { score -= 60; reasons.push(`RSI overbought (${rsi.toFixed(1)}) — pullback risk`); }
    else if (rsi > 60) { score -= 20; }

    // RSI momentum
    if (rsi > prevRsi && rsi < 70) score += 15;
    if (rsi < prevRsi && rsi > 30) score -= 15;

    // MACD crossover
    if (macdVal > sigVal && histogram[histogram.length - 2] < 0) {
      score += 50; reasons.push('MACD bullish crossover');
    } else if (macdVal < sigVal && histogram[histogram.length - 2] > 0) {
      score -= 50; reasons.push('MACD bearish crossover');
    }

    // Histogram momentum
    if (hist > 0 && hist > prevHist) { score += 20; reasons.push('MACD histogram expanding bullish'); }
    if (hist < 0 && hist < prevHist) { score -= 20; reasons.push('MACD histogram expanding bearish'); }

    return Math.max(-100, Math.min(100, score));
  }

  // ─── Strategy 2: Bollinger Bands ──────────────────────────────────────────
  _bollingerStrategy(closes, highs, lows, reasons) {
    const { upper, middle, lower } = ti.bollingerBands(closes, 20, 2);
    const lastClose = closes[closes.length - 1];
    const lastUpper = upper[upper.length - 1];
    const lastLower = lower[lower.length - 1];
    const lastMiddle = middle[middle.length - 1];
    const prevClose = closes[closes.length - 2];
    const prevLower = lower[lower.length - 2];
    const prevUpper = upper[upper.length - 2];

    // Band width (squeeze detection)
    const bandwidth = (lastUpper - lastLower) / lastMiddle;
    const prevBandwidth = (prevUpper - prevLower) / lastMiddle;

    let score = 0;

    // Price relative to bands
    const pctB = (lastClose - lastLower) / (lastUpper - lastLower);

    if (pctB < 0.05) { score += 70; reasons.push('Price at lower Bollinger Band — strong buy zone'); }
    else if (pctB < 0.2) { score += 35; reasons.push('Price near lower Bollinger Band'); }
    else if (pctB > 0.95) { score -= 70; reasons.push('Price at upper Bollinger Band — overbought'); }
    else if (pctB > 0.8) { score -= 35; reasons.push('Price near upper Bollinger Band'); }

    // Breakout from squeeze
    if (bandwidth > prevBandwidth * 1.2 && lastClose > lastMiddle) {
      score += 40; reasons.push('Bollinger Band expansion — bullish breakout');
    } else if (bandwidth > prevBandwidth * 1.2 && lastClose < lastMiddle) {
      score -= 40; reasons.push('Bollinger Band expansion — bearish breakdown');
    }

    // Mean reversion
    if (prevClose < prevLower && lastClose > lastLower) {
      score += 50; reasons.push('Price reclaimed lower BB — mean reversion buy');
    }
    if (prevClose > prevUpper && lastClose < lastUpper) {
      score -= 50; reasons.push('Price rejected upper BB — mean reversion sell');
    }

    return Math.max(-100, Math.min(100, score));
  }

  // ─── Strategy 3: Supertrend + ADX ────────────────────────────────────────
  _supertrendStrategy(highs, lows, closes, reasons) {
    const st = ti.supertrend(highs, lows, closes, 10, 3);
    const adxVals = ti.adx(highs, lows, closes, 14);
    const lastST = st[st.length - 1];
    const prevST = st[st.length - 2];
    const adxVal = adxVals[adxVals.length - 1];

    let score = 0;

    // Supertrend direction
    if (lastST.trend === 1) { score += 50; }
    else { score -= 50; }

    // Trend change (crossover)
    if (lastST.trend === 1 && prevST.trend === -1) {
      score += 40; reasons.push('Supertrend flipped bullish — trend reversal');
    } else if (lastST.trend === -1 && prevST.trend === 1) {
      score -= 40; reasons.push('Supertrend flipped bearish — trend reversal');
    }

    // ADX strength filter
    if (adxVal > 25) {
      score *= 1.3; // Strong trend — amplify signal
      reasons.push(`Strong trend detected (ADX: ${adxVal.toFixed(1)})`);
    } else if (adxVal < 15) {
      score *= 0.5; // Weak trend — reduce confidence
    }

    return Math.max(-100, Math.min(100, score));
  }

  // ─── Strategy 4: Volume Analysis ─────────────────────────────────────────
  _volumeStrategy(closes, volumes, reasons) {
    const obvVals = ti.obv(closes, volumes);
    const avgVol = volumes.slice(-20).reduce((a, b) => a + b, 0) / 20;
    const lastVol = volumes[volumes.length - 1];
    const lastClose = closes[closes.length - 1];
    const prevClose = closes[closes.length - 2];
    const obvEma = ti.ema(obvVals, 20);
    const lastOBV = obvVals[obvVals.length - 1];
    const lastOBVEma = obvEma[obvEma.length - 1];

    let score = 0;
    const volRatio = lastVol / avgVol;

    // Volume surge
    if (volRatio > 2.5 && lastClose > prevClose) {
      score += 70; reasons.push(`Volume surge ${volRatio.toFixed(1)}x on up move — institutional buying`);
    } else if (volRatio > 2.5 && lastClose < prevClose) {
      score -= 70; reasons.push(`Volume surge ${volRatio.toFixed(1)}x on down move — distribution`);
    } else if (volRatio > 1.5 && lastClose > prevClose) {
      score += 35; reasons.push(`Above-average volume on up move (${volRatio.toFixed(1)}x)`);
    } else if (volRatio > 1.5 && lastClose < prevClose) {
      score -= 35;
    }

    // OBV trend
    if (lastOBV > lastOBVEma) { score += 25; }
    else { score -= 25; }

    // OBV divergence (price down but OBV up = bullish divergence)
    const priceChange = (lastClose - closes[closes.length - 10]) / closes[closes.length - 10];
    const obvChange = (lastOBV - obvVals[obvVals.length - 10]) / Math.abs(obvVals[obvVals.length - 10] || 1);
    if (priceChange < -0.02 && obvChange > 0.01) {
      score += 50; reasons.push('Bullish OBV divergence — smart money accumulating');
    } else if (priceChange > 0.02 && obvChange < -0.01) {
      score -= 50; reasons.push('Bearish OBV divergence — distribution detected');
    }

    return Math.max(-100, Math.min(100, score));
  }

  // ─── Strategy 5: Stochastic + Williams %R ────────────────────────────────
  _stochWilliamsStrategy(highs, lows, closes, reasons) {
    const { k, d } = ti.stochastic(highs, lows, closes, 14, 3);
    const wr = ti.williamsR(highs, lows, closes, 14);
    const lastK = k[k.length - 1];
    const lastD = d[d.length - 1];
    const prevK = k[k.length - 2];
    const lastWR = wr[wr.length - 1];

    let score = 0;

    // Stochastic oversold/overbought
    if (lastK < 20 && lastD < 20) {
      score += 60; reasons.push(`Stochastic oversold (K:${lastK.toFixed(0)}, D:${lastD.toFixed(0)})`);
    } else if (lastK > 80 && lastD > 80) {
      score -= 60; reasons.push(`Stochastic overbought (K:${lastK.toFixed(0)}, D:${lastD.toFixed(0)})`);
    }

    // Stochastic crossover
    if (lastK > lastD && prevK <= d[d.length - 2]) {
      score += 40; reasons.push('Stochastic bullish crossover');
    } else if (lastK < lastD && prevK >= d[d.length - 2]) {
      score -= 40; reasons.push('Stochastic bearish crossover');
    }

    // Williams %R
    if (lastWR < -80) { score += 30; reasons.push(`Williams %R oversold (${lastWR.toFixed(0)})`); }
    else if (lastWR > -20) { score -= 30; reasons.push(`Williams %R overbought (${lastWR.toFixed(0)})`); }

    return Math.max(-100, Math.min(100, score));
  }

  // ─── Strategy 6: Squeeze Momentum ────────────────────────────────────────
  _squeezeStrategy(highs, lows, closes, reasons) {
    const sq = ti.squeezeMomentum(highs, lows, closes);
    if (!sq || sq.length < 2) return 0;
    const last = sq[sq.length - 1];
    const prev = sq[sq.length - 2];
    const lastClose = closes[closes.length - 1];

    let score = 0;

    // Squeeze release
    if (prev.squeeze && !last.squeeze) {
      if (lastClose > (last.kcUpper + last.kcLower) / 2) {
        score += 70; reasons.push('Squeeze momentum released — bullish breakout');
      } else {
        score -= 70; reasons.push('Squeeze momentum released — bearish breakdown');
      }
    } else if (last.squeeze) {
      reasons.push('Market in squeeze — coiling for breakout');
      score += 10; // slight bullish bias during squeeze
    }

    return Math.max(-100, Math.min(100, score));
  }

  // ─── Strategy 7: EMA Alignment ───────────────────────────────────────────
  _emaAlignmentStrategy(closes, reasons) {
    const ema8 = ti.ema(closes, 8);
    const ema21 = ti.ema(closes, 21);
    const ema50 = ti.ema(closes, 50);
    const lastClose = closes[closes.length - 1];
    const e8 = ema8[ema8.length - 1];
    const e21 = ema21[ema21.length - 1];
    const e50 = ema50[ema50.length - 1];

    let score = 0;

    // Perfect bullish alignment: price > EMA8 > EMA21 > EMA50
    if (lastClose > e8 && e8 > e21 && e21 > e50) {
      score = 80; reasons.push('Perfect EMA alignment — strong uptrend');
    } else if (lastClose < e8 && e8 < e21 && e21 < e50) {
      score = -80; reasons.push('Perfect bearish EMA alignment — strong downtrend');
    } else if (lastClose > e21 && e21 > e50) {
      score = 40;
    } else if (lastClose < e21 && e21 < e50) {
      score = -40;
    }

    // EMA8 cross EMA21
    const prevE8 = ema8[ema8.length - 2];
    const prevE21 = ema21[ema21.length - 2];
    if (e8 > e21 && prevE8 <= prevE21) {
      score += 30; reasons.push('EMA 8 crossed above EMA 21 — golden cross');
    } else if (e8 < e21 && prevE8 >= prevE21) {
      score -= 30; reasons.push('EMA 8 crossed below EMA 21 — death cross');
    }

    return Math.max(-100, Math.min(100, score));
  }

  // ─── Strategy 8: Price Action ─────────────────────────────────────────────
  _priceActionStrategy(closes, highs, lows, reasons) {
    const n = closes.length;
    let score = 0;

    // Higher highs / higher lows (last 5 bars)
    const recentHighs = highs.slice(-5);
    const recentLows = lows.slice(-5);
    const hhCount = recentHighs.filter((h, i) => i > 0 && h > recentHighs[i - 1]).length;
    const hlCount = recentLows.filter((l, i) => i > 0 && l > recentLows[i - 1]).length;
    const lhCount = recentHighs.filter((h, i) => i > 0 && h < recentHighs[i - 1]).length;
    const llCount = recentLows.filter((l, i) => i > 0 && l < recentLows[i - 1]).length;

    if (hhCount >= 3 && hlCount >= 2) {
      score += 60; reasons.push('Higher highs & higher lows — bullish structure');
    } else if (lhCount >= 3 && llCount >= 2) {
      score -= 60; reasons.push('Lower highs & lower lows — bearish structure');
    }

    // Candle patterns (last 3 bars)
    const last = { o: closes[n - 2], c: closes[n - 1], h: highs[n - 1], l: lows[n - 1] };
    const prev = { o: closes[n - 3], c: closes[n - 2], h: highs[n - 2], l: lows[n - 2] };

    // Bullish engulfing
    if (prev.c < prev.o && last.c > last.o && last.c > prev.o && last.o < prev.c) {
      score += 50; reasons.push('Bullish engulfing candle pattern');
    }
    // Bearish engulfing
    if (prev.c > prev.o && last.c < last.o && last.c < prev.o && last.o > prev.c) {
      score -= 50; reasons.push('Bearish engulfing candle pattern');
    }
    // Hammer (bullish reversal)
    const bodySize = Math.abs(last.c - last.o);
    const lowerWick = Math.min(last.c, last.o) - last.l;
    if (lowerWick > bodySize * 2 && last.c > last.o) {
      score += 35; reasons.push('Hammer candle — potential reversal');
    }

    return Math.max(-100, Math.min(100, score));
  }
}

module.exports = SignalEngine;
