'use strict';

/**
 * Technical Indicators Engine
 * Pure JS implementations — no external deps required for core math.
 * Covers: SMA, EMA, RSI, MACD, Bollinger Bands, ATR, VWAP, Stochastic,
 *         Williams %R, CCI, OBV, ADX, Supertrend, Ichimoku Cloud
 */

// ─── Simple Moving Average ────────────────────────────────────────────────────
function sma(data, period) {
  const result = [];
  for (let i = period - 1; i < data.length; i++) {
    const slice = data.slice(i - period + 1, i + 1);
    result.push(slice.reduce((a, b) => a + b, 0) / period);
  }
  return result;
}

// ─── Exponential Moving Average ───────────────────────────────────────────────
function ema(data, period) {
  const k = 2 / (period + 1);
  const result = [];
  let prev = data.slice(0, period).reduce((a, b) => a + b, 0) / period;
  result.push(prev);
  for (let i = period; i < data.length; i++) {
    prev = data[i] * k + prev * (1 - k);
    result.push(prev);
  }
  return result;
}

// ─── RSI ──────────────────────────────────────────────────────────────────────
function rsi(closes, period = 14) {
  const gains = [], losses = [];
  for (let i = 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    gains.push(diff > 0 ? diff : 0);
    losses.push(diff < 0 ? Math.abs(diff) : 0);
  }
  const result = [];
  let avgGain = gains.slice(0, period).reduce((a, b) => a + b, 0) / period;
  let avgLoss = losses.slice(0, period).reduce((a, b) => a + b, 0) / period;
  result.push(100 - 100 / (1 + avgGain / (avgLoss || 0.0001)));
  for (let i = period; i < gains.length; i++) {
    avgGain = (avgGain * (period - 1) + gains[i]) / period;
    avgLoss = (avgLoss * (period - 1) + losses[i]) / period;
    result.push(100 - 100 / (1 + avgGain / (avgLoss || 0.0001)));
  }
  return result;
}

// ─── MACD ─────────────────────────────────────────────────────────────────────
function macd(closes, fast = 12, slow = 26, signal = 9) {
  const fastEma = ema(closes, fast);
  const slowEma = ema(closes, slow);
  const offset = slow - fast;
  const macdLine = fastEma.slice(offset).map((v, i) => v - slowEma[i]);
  const signalLine = ema(macdLine, signal);
  const histogram = macdLine.slice(signal - 1).map((v, i) => v - signalLine[i]);
  return { macdLine, signalLine, histogram };
}

// ─── Bollinger Bands ──────────────────────────────────────────────────────────
function bollingerBands(closes, period = 20, stdDev = 2) {
  const middle = sma(closes, period);
  const upper = [], lower = [];
  for (let i = period - 1; i < closes.length; i++) {
    const slice = closes.slice(i - period + 1, i + 1);
    const mean = middle[i - (period - 1)];
    const variance = slice.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / period;
    const sd = Math.sqrt(variance);
    upper.push(mean + stdDev * sd);
    lower.push(mean - stdDev * sd);
  }
  return { upper, middle, lower };
}

// ─── ATR (Average True Range) ─────────────────────────────────────────────────
function atr(highs, lows, closes, period = 14) {
  const tr = [];
  for (let i = 1; i < closes.length; i++) {
    tr.push(Math.max(
      highs[i] - lows[i],
      Math.abs(highs[i] - closes[i - 1]),
      Math.abs(lows[i] - closes[i - 1])
    ));
  }
  const result = [tr.slice(0, period).reduce((a, b) => a + b, 0) / period];
  for (let i = period; i < tr.length; i++) {
    result.push((result[result.length - 1] * (period - 1) + tr[i]) / period);
  }
  return result;
}

// ─── VWAP ─────────────────────────────────────────────────────────────────────
function vwap(highs, lows, closes, volumes) {
  let cumTPV = 0, cumVol = 0;
  return closes.map((_, i) => {
    const tp = (highs[i] + lows[i] + closes[i]) / 3;
    cumTPV += tp * volumes[i];
    cumVol += volumes[i];
    return cumTPV / cumVol;
  });
}

// ─── Stochastic Oscillator ────────────────────────────────────────────────────
function stochastic(highs, lows, closes, kPeriod = 14, dPeriod = 3) {
  const kValues = [];
  for (let i = kPeriod - 1; i < closes.length; i++) {
    const highSlice = highs.slice(i - kPeriod + 1, i + 1);
    const lowSlice = lows.slice(i - kPeriod + 1, i + 1);
    const highestHigh = Math.max(...highSlice);
    const lowestLow = Math.min(...lowSlice);
    kValues.push(((closes[i] - lowestLow) / (highestHigh - lowestLow || 0.0001)) * 100);
  }
  const dValues = sma(kValues, dPeriod);
  return { k: kValues, d: dValues };
}

// ─── Williams %R ──────────────────────────────────────────────────────────────
function williamsR(highs, lows, closes, period = 14) {
  const result = [];
  for (let i = period - 1; i < closes.length; i++) {
    const highSlice = highs.slice(i - period + 1, i + 1);
    const lowSlice = lows.slice(i - period + 1, i + 1);
    const hh = Math.max(...highSlice);
    const ll = Math.min(...lowSlice);
    result.push(((hh - closes[i]) / (hh - ll || 0.0001)) * -100);
  }
  return result;
}

// ─── CCI (Commodity Channel Index) ───────────────────────────────────────────
function cci(highs, lows, closes, period = 20) {
  const result = [];
  for (let i = period - 1; i < closes.length; i++) {
    const tp = closes.slice(i - period + 1, i + 1).map((c, j) =>
      (highs[i - period + 1 + j] + lows[i - period + 1 + j] + c) / 3
    );
    const mean = tp.reduce((a, b) => a + b, 0) / period;
    const meanDev = tp.reduce((a, b) => a + Math.abs(b - mean), 0) / period;
    result.push((tp[tp.length - 1] - mean) / (0.015 * (meanDev || 0.0001)));
  }
  return result;
}

// ─── OBV (On-Balance Volume) ──────────────────────────────────────────────────
function obv(closes, volumes) {
  const result = [0];
  for (let i = 1; i < closes.length; i++) {
    if (closes[i] > closes[i - 1]) result.push(result[result.length - 1] + volumes[i]);
    else if (closes[i] < closes[i - 1]) result.push(result[result.length - 1] - volumes[i]);
    else result.push(result[result.length - 1]);
  }
  return result;
}

// ─── ADX (Average Directional Index) ─────────────────────────────────────────
function adx(highs, lows, closes, period = 14) {
  const plusDM = [], minusDM = [], trValues = [];
  for (let i = 1; i < closes.length; i++) {
    const upMove = highs[i] - highs[i - 1];
    const downMove = lows[i - 1] - lows[i];
    plusDM.push(upMove > downMove && upMove > 0 ? upMove : 0);
    minusDM.push(downMove > upMove && downMove > 0 ? downMove : 0);
    trValues.push(Math.max(
      highs[i] - lows[i],
      Math.abs(highs[i] - closes[i - 1]),
      Math.abs(lows[i] - closes[i - 1])
    ));
  }
  const smoothTR = [trValues.slice(0, period).reduce((a, b) => a + b, 0)];
  const smoothPlus = [plusDM.slice(0, period).reduce((a, b) => a + b, 0)];
  const smoothMinus = [minusDM.slice(0, period).reduce((a, b) => a + b, 0)];
  for (let i = period; i < trValues.length; i++) {
    smoothTR.push(smoothTR[smoothTR.length - 1] - smoothTR[smoothTR.length - 1] / period + trValues[i]);
    smoothPlus.push(smoothPlus[smoothPlus.length - 1] - smoothPlus[smoothPlus.length - 1] / period + plusDM[i]);
    smoothMinus.push(smoothMinus[smoothMinus.length - 1] - smoothMinus[smoothMinus.length - 1] / period + minusDM[i]);
  }
  const dx = smoothTR.map((tr, i) => {
    const pdi = (smoothPlus[i] / (tr || 0.0001)) * 100;
    const mdi = (smoothMinus[i] / (tr || 0.0001)) * 100;
    return (Math.abs(pdi - mdi) / ((pdi + mdi) || 0.0001)) * 100;
  });
  const adxValues = ema(dx, period);
  return adxValues;
}

// ─── Supertrend ───────────────────────────────────────────────────────────────
function supertrend(highs, lows, closes, period = 10, multiplier = 3) {
  const atrValues = atr(highs, lows, closes, period);
  const result = [];
  let prevSupertrend = null, prevTrend = 1;
  for (let i = period; i < closes.length; i++) {
    const atrVal = atrValues[i - period];
    const hl2 = (highs[i] + lows[i]) / 2;
    const upperBand = hl2 + multiplier * atrVal;
    const lowerBand = hl2 - multiplier * atrVal;
    let trend, supertrendVal;
    if (prevSupertrend === null) {
      trend = 1;
      supertrendVal = lowerBand;
    } else if (closes[i] > prevSupertrend && prevTrend === -1) {
      trend = 1;
      supertrendVal = lowerBand;
    } else if (closes[i] < prevSupertrend && prevTrend === 1) {
      trend = -1;
      supertrendVal = upperBand;
    } else {
      trend = prevTrend;
      supertrendVal = prevTrend === 1 ? lowerBand : upperBand;
    }
    prevSupertrend = supertrendVal;
    prevTrend = trend;
    result.push({ value: supertrendVal, trend }); // 1=bullish, -1=bearish
  }
  return result;
}

// ─── Volume Weighted RSI ──────────────────────────────────────────────────────
function volumeWeightedRSI(closes, volumes, period = 14) {
  const gains = [], losses = [];
  for (let i = 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const vol = volumes[i];
    gains.push(diff > 0 ? diff * vol : 0);
    losses.push(diff < 0 ? Math.abs(diff) * vol : 0);
  }
  const result = [];
  let avgGain = gains.slice(0, period).reduce((a, b) => a + b, 0) / period;
  let avgLoss = losses.slice(0, period).reduce((a, b) => a + b, 0) / period;
  result.push(100 - 100 / (1 + avgGain / (avgLoss || 0.0001)));
  for (let i = period; i < gains.length; i++) {
    avgGain = (avgGain * (period - 1) + gains[i]) / period;
    avgLoss = (avgLoss * (period - 1) + losses[i]) / period;
    result.push(100 - 100 / (1 + avgGain / (avgLoss || 0.0001)));
  }
  return result;
}

// ─── Pivot Points ─────────────────────────────────────────────────────────────
function pivotPoints(high, low, close) {
  const pp = (high + low + close) / 3;
  return {
    pp,
    r1: 2 * pp - low,
    r2: pp + (high - low),
    r3: high + 2 * (pp - low),
    s1: 2 * pp - high,
    s2: pp - (high - low),
    s3: low - 2 * (high - pp)
  };
}

// ─── Squeeze Momentum (LazyBear) ─────────────────────────────────────────────
function squeezeMomentum(highs, lows, closes, bbPeriod = 20, bbMult = 2, kcPeriod = 20, kcMult = 1.5) {
  const bb = bollingerBands(closes, bbPeriod, bbMult);
  const atrVals = atr(highs, lows, closes, kcPeriod);
  const midEma = ema(closes, kcPeriod);
  const result = [];
  const offset = Math.max(bbPeriod, kcPeriod) - 1;
  for (let i = 0; i < atrVals.length; i++) {
    const kcUpper = midEma[i] + kcMult * atrVals[i];
    const kcLower = midEma[i] - kcMult * atrVals[i];
    const bbIdx = i; // aligned
    const squeeze = bb.upper[bbIdx] < kcUpper && bb.lower[bbIdx] > kcLower;
    result.push({ squeeze, kcUpper, kcLower });
  }
  return result;
}

module.exports = {
  sma, ema, rsi, macd, bollingerBands, atr, vwap,
  stochastic, williamsR, cci, obv, adx, supertrend,
  volumeWeightedRSI, pivotPoints, squeezeMomentum
};
