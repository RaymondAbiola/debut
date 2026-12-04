// Float estimates for searching over curves quickly. Anything that is signed
// goes through the exact BigInt quote first; these only rank candidates.

export interface FloatCurve {
  mu: number;
  sigma: number;
  /** L2 norm, in collateral dollars */
  k: number;
}

export const amplitudeOf = (c: FloatCurve) => c.k / Math.sqrt(c.sigma * Math.sqrt(Math.PI));

function at(c: FloatCurve, a: number, x: number) {
  const t = (x - c.mu) / c.sigma;
  return a * Math.exp((-t * t) / 2);
}

/** Worst-case loss of moving from f to g, in dollars (the collateral before rounding). */
export function maxLoss(f: FloatCurve, g: FloatCurve, points = 600): number {
  const af = amplitudeOf(f);
  const ag = amplitudeOf(g);
  const span = 12 * Math.max(f.sigma, g.sigma) + Math.abs(g.mu - f.mu);
  const lo = Math.min(f.mu, g.mu) - span;
  const hi = Math.max(f.mu, g.mu) + span;
  const step = (hi - lo) / points;
  let best = lo;
  let worst = 0;
  for (let i = 0; i <= points; i++) {
    const x = lo + step * i;
    const loss = at(f, af, x) - at(g, ag, x);
    if (loss > worst) {
      worst = loss;
      best = x;
    }
  }
  // golden-section polish around the best grid point
  let a = best - step;
  let b = best + step;
  const r = (Math.sqrt(5) - 1) / 2;
  for (let i = 0; i < 60; i++) {
    const c = b - r * (b - a);
    const d = a + r * (b - a);
    const lc = at(f, af, c) - at(g, ag, c);
    const ld = at(f, af, d) - at(g, ag, d);
    if (lc > ld) b = d;
    else a = c;
  }
  const x = (a + b) / 2;
  return Math.max(worst, at(f, af, x) - at(g, ag, x));
}

/**
 * Expected value of holding curve c if the outcome follows N(m, s):
 * E[A exp(-(X - mu)^2 / 2 sigma^2)] = A * sigma / sqrt(sigma^2 + s^2) * exp(-(mu - m)^2 / 2(sigma^2 + s^2)).
 */
export function expectedValue(c: FloatCurve, belief: { mu: number; sigma: number }): number {
  const v = c.sigma * c.sigma + belief.sigma * belief.sigma;
  return (amplitudeOf(c) * c.sigma) / Math.sqrt(v) * Math.exp(-((c.mu - belief.mu) ** 2) / (2 * v));
}
