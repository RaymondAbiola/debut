import {
  ceilToDecimals,
  collateral,
  evalCurve,
  floorToDecimals,
  fromNumber,
  positionValue,
  SCALE,
  solveXHat,
  toNumber,
  type Curve,
} from "./math.ts";
import { expectedValue, maxLoss, type FloatCurve } from "./estimate.ts";

/** x is ln(FDV in USD). */
export const fdvToX = (usd: number): bigint => fromNumber(Math.log(usd));
export const xToFdv = (x: bigint): number => Math.exp(toNumber(x));

export interface MarketCurve {
  mu: bigint;
  sigma: bigint;
  k: bigint;
  sigmaFloor: bigint;
  feeBps: number;
  collateralDecimals: number;
}

export interface TradeQuote {
  xHat: bigint;
  /** worst-case loss locked as collateral, in token units */
  collateral: bigint;
  fee: bigint;
  total: bigint;
  from: Curve;
  to: Curve;
}

/** Exactly what the program will charge to move the market to (mu, sigma). */
export function quoteTrade(m: MarketCurve, target: { mu: bigint; sigma: bigint }): TradeQuote {
  if (target.sigma < m.sigmaFloor) throw new Error("curve is narrower than this market allows");
  const from = { mu: m.mu, sigma: m.sigma, k: m.k };
  const to = { mu: target.mu, sigma: target.sigma, k: m.k };
  const xHat = solveXHat(from, to);
  const c = ceilToDecimals(collateral(from, to, xHat), m.collateralDecimals);
  const fee = (c * BigInt(m.feeBps) + 9_999n) / 10_000n;
  return { xHat, collateral: c, fee, total: c + fee, from, to };
}

const float = (c: Curve): FloatCurve => ({ mu: toNumber(c.mu), sigma: toNumber(c.sigma), k: toNumber(c.k) });

/** Expected profit, after the fee, of a quoted trade if the launch follows the trader's belief. In token units. */
export function expectedProfit(q: TradeQuote, belief: { mu: bigint; sigma: bigint }, decimals: number): number {
  const b = { mu: toNumber(belief.mu), sigma: toNumber(belief.sigma) };
  const gain = expectedValue(float(q.to), b) - expectedValue(float(q.from), b);
  return gain * 10 ** decimals - Number(q.fee);
}

export interface BudgetQuote extends TradeQuote {
  /** how far toward the belief the curve was moved: centre and width, 0 to 1 */
  reach: { centre: number; width: number };
  expectedProfit: number;
}

/**
 * The trade with the highest expected profit under the trader's belief whose
 * collateral plus fee fits in `budget` (token units). Candidates move the centre
 * and the log-width part of the way from the market's curve to the belief; the
 * search ranks them with float estimates and the answer is re-quoted exactly and
 * shrunk until it fits. Returns null when the market already agrees with the belief.
 */
export function quoteForBudget(m: MarketCurve, belief: { mu: bigint; sigma: bigint }, budget: bigint): BudgetQuote | null {
  const unit = 10 ** m.collateralDecimals;
  const target = { mu: belief.mu, sigma: belief.sigma > m.sigmaFloor ? belief.sigma : m.sigmaFloor };
  const f = float({ mu: m.mu, sigma: m.sigma, k: m.k });
  const t = float({ ...target, k: m.k });
  const b = { mu: toNumber(belief.mu), sigma: toNumber(belief.sigma) };
  const evF = expectedValue(f, b);
  const feeRate = m.feeBps / 10_000;
  const cap = Number(budget) / unit;
  const floor = toNumber(m.sigmaFloor);

  const at = (c: number, w: number): FloatCurve => ({
    mu: f.mu + c * (t.mu - f.mu),
    sigma: Math.max(floor, Math.exp(Math.log(f.sigma) + w * (Math.log(t.sigma) - Math.log(f.sigma)))),
    k: f.k,
  });
  const score = (c: number, w: number) => {
    if (c === 0 && w === 0) return -Infinity;
    const g = at(c, w);
    const cost = maxLoss(f, g) * (1 + feeRate);
    if (cost > cap) return -Infinity;
    return expectedValue(g, b) - evF - cost * (feeRate / (1 + feeRate));
  };

  let best = { c: 0, w: 0, v: -Infinity };
  for (let i = 0; i <= 20; i++)
    for (let j = 0; j <= 20; j++) {
      const v = score(i / 20, j / 20);
      if (v > best.v) best = { c: i / 20, w: j / 20, v };
    }
  if (best.v === -Infinity) {
    // the budget is below the coarsest step; walk in along the diagonal
    for (let r = 0.04; r > 1e-6 && best.v === -Infinity; r /= 2) {
      const v = score(r, r);
      if (v > -Infinity) best = { c: r, w: r, v };
    }
  }
  for (let step = 0.025; step > 0.001; step /= 2) {
    for (const dc of [-step, 0, step])
      for (const dw of [-step, 0, step]) {
        const c = Math.min(1, Math.max(0, best.c + dc));
        const w = Math.min(1, Math.max(0, best.w + dw));
        const v = score(c, w);
        if (v > best.v) best = { c, w, v };
      }
  }
  if (!(best.v > 0)) return null;

  let { c, w } = best;
  for (let i = 0; i < 40; i++) {
    const g = at(c, w);
    try {
      const q = quoteTrade(m, { mu: fromNumber(g.mu), sigma: fromNumber(g.sigma) });
      if (q.total <= budget) {
        return { ...q, reach: { centre: c, width: w }, expectedProfit: expectedProfit(q, belief, m.collateralDecimals) };
      }
    } catch {
      // a candidate the exact check can't price; step back and try again
    }
    c *= 0.98;
    w *= 0.98;
  }
  return null;
}

/** What a position pays at settlement if the launch lands at `fdvUsd`, in token units. */
export function payoutAt(q: { from: Curve; to: Curve; collateral: bigint }, decimals: number, fdvUsd: number): bigint {
  const c = q.collateral * 10n ** BigInt(12 - decimals);
  const v = floorToDecimals(c + positionValue(q.from, q.to, fdvToX(fdvUsd)), decimals);
  return v < 0n ? 0n : v;
}

/** Profit or loss across a range of outcomes, for charts. */
export function payoffCurve(q: TradeQuote, decimals: number, lowUsd: number, highUsd: number, points = 120) {
  const out: { fdv: number; pnl: number }[] = [];
  const unit = 10 ** decimals;
  for (let i = 0; i <= points; i++) {
    const fdv = Math.exp(Math.log(lowUsd) + ((Math.log(highUsd) - Math.log(lowUsd)) * i) / points);
    out.push({ fdv, pnl: Number(payoutAt(q, decimals, fdv) - q.collateral - q.fee) / unit });
  }
  return out;
}

function erf(x: number): number {
  // Abramowitz and Stegun 7.1.26, plenty for display
  const s = Math.sign(x);
  const a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
  return s * y;
}

const phi = (z: number) => 0.5 * (1 + erf(z / Math.SQRT2));

/** Probability the market currently puts on the launch landing between two valuations. */
export function impliedProbability(curve: { mu: bigint; sigma: bigint }, lowUsd: number, highUsd: number): number {
  const mu = toNumber(curve.mu);
  const s = toNumber(curve.sigma);
  return phi((Math.log(highUsd) - mu) / s) - phi((Math.log(lowUsd) - mu) / s);
}

/** Median valuation the market implies. */
export const impliedMedianFdv = (curve: { mu: bigint }) => Math.exp(toNumber(curve.mu));

/** A curve from a belief like "most likely $400M, 80% sure it lands between $200M and $800M". */
export function curveFromBelief(b: { lowUsd: number; highUsd: number; confidence?: number; medianUsd?: number }) {
  const conf = b.confidence ?? 0.8;
  const z = inverseNormal(0.5 + conf / 2);
  const mu = b.medianUsd ? Math.log(b.medianUsd) : (Math.log(b.lowUsd) + Math.log(b.highUsd)) / 2;
  const sigma = (Math.log(b.highUsd) - Math.log(b.lowUsd)) / (2 * z);
  return { mu: fromNumber(mu), sigma: fromNumber(sigma) };
}

function inverseNormal(p: number): number {
  let lo = -10;
  let hi = 10;
  for (let i = 0; i < 100; i++) {
    const m = (lo + hi) / 2;
    if (phi(m) < p) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}

/** Height of a curve at a valuation, in collateral dollars (for drawing). */
export const curveHeight = (c: Curve, fdvUsd: number) => Number(evalCurve(c, fdvToX(fdvUsd))) / Number(SCALE);
