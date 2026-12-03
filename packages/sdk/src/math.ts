// BigInt mirror of crates/debut-math. Every operation truncates and rounds the
// same way as the program, so quotes match what it charges to the unit.

export const SCALE = 1_000_000_000_000n;
const S18 = 1_000_000_000_000_000_000n;
const UP = S18 / SCALE;
const LN2_18 = 693_147_180_559_945_309n;

export const LN2 = 693_147_180_560n;
export const LN10 = 2_302_585_092_994n;
export const SQRT_PI = 1_772_453_850_906n;
export const SQRT_E = 1_648_721_270_700n;
export const EXP_MIN = -29n * SCALE;
export const EXP_MAX = 40n * SCALE;

const I128_MAX = (1n << 127n) - 1n;
const I128_MIN = -(1n << 127n);

export type MathErrorKind = "Overflow" | "DivByZero" | "Domain";
export type CheckErrorKind = "NormMismatch" | "NoMove" | "WrongSide" | "NotMinimum";

export class DebutMathError extends Error {
  readonly kind: MathErrorKind | CheckErrorKind;
  constructor(kind: MathErrorKind | CheckErrorKind) {
    super(kind);
    this.kind = kind;
  }
}

function fail(kind: MathErrorKind | CheckErrorKind): never {
  throw new DebutMathError(kind);
}

function checked(v: bigint): bigint {
  if (v > I128_MAX || v < I128_MIN) fail("Overflow");
  return v;
}

const abs = (v: bigint) => (v < 0n ? -v : v);
const sign = (v: bigint) => (v > 0n ? 1n : v < 0n ? -1n : 0n);
const min = (a: bigint, b: bigint) => (a < b ? a : b);

export function mul(a: bigint, b: bigint): bigint {
  return checked(a * b) / SCALE;
}

export function div(a: bigint, b: bigint): bigint {
  if (b === 0n) fail("DivByZero");
  return checked(a * SCALE) / b;
}

function divEuclid(a: bigint, b: bigint): bigint {
  const q = a / b;
  return a % b < 0n ? q - 1n : q;
}

export function ceilToDecimals(v: bigint, decimals: number): bigint {
  if (decimals > 12) fail("Domain");
  const step = 10n ** BigInt(12 - decimals);
  const q = divEuclid(v, step);
  return v - q * step === 0n ? q : q + 1n;
}

export function floorToDecimals(v: bigint, decimals: number): bigint {
  if (decimals > 12) fail("Domain");
  return divEuclid(v, 10n ** BigInt(12 - decimals));
}

function isqrt(n: bigint): bigint {
  if (n < 2n) return n;
  let x = 1n << BigInt(Math.ceil(n.toString(2).length / 2));
  for (;;) {
    const y = (x + n / x) / 2n;
    if (y >= x) return x;
    x = y;
  }
}

export function sqrt(x: bigint): bigint {
  if (x < 0n) fail("Domain");
  return isqrt(checked(x * SCALE));
}

function roundDiv(a: bigint, b: bigint): bigint {
  const q = a / b;
  const r = a % b;
  return 2n * abs(r) >= abs(b) ? q + sign(a) * sign(b) : q;
}

export function exp(x: bigint): bigint {
  if (x < EXP_MIN) return 0n;
  if (x > EXP_MAX) fail("Overflow");
  const x18 = x * UP;
  const n = roundDiv(x18, LN2_18);
  const r = x18 - n * LN2_18;
  let sum = S18;
  let term = S18;
  for (let i = 1n; term !== 0n && i < 40n; i++) {
    term = (term * r) / S18 / i;
    sum += term;
  }
  let v: bigint;
  if (n >= 0n) {
    v = checked(sum << n);
  } else if (n <= -127n) {
    v = 0n;
  } else {
    const sh = -n;
    v = (sum + (1n << (sh - 1n))) >> sh;
  }
  return roundDiv(v, UP);
}

function ln18(x18: bigint): bigint {
  if (x18 <= 0n) fail("Domain");
  let k = 0n;
  let m = x18;
  while (m >= 2n * S18) {
    m >>= 1n;
    k += 1n;
  }
  while (m < S18) {
    m <<= 1n;
    k -= 1n;
  }
  const y = ((m - S18) * S18) / (m + S18);
  const y2 = (y * y) / S18;
  let pow = y;
  let sum = 0n;
  for (let j = 1n; pow !== 0n && j < 80n; j += 2n) {
    sum += pow / j;
    pow = (pow * y2) / S18;
  }
  return k * LN2_18 + 2n * sum;
}

export function ln(x: bigint): bigint {
  return roundDiv(ln18(checked(x * UP)), UP);
}

export function lnU64(n: bigint): bigint {
  if (n <= 0n || n >= 1n << 64n) fail("Domain");
  return roundDiv(ln18(n * S18), UP);
}

export interface Curve {
  mu: bigint;
  sigma: bigint;
  k: bigint;
}

export function sigmaMin(k: bigint, b: bigint): bigint {
  const r = div(k, b);
  return div(mul(r, r), SQRT_PI);
}

export function kForBacking(b: bigint, sigmaFloor: bigint): bigint {
  return mul(b, sqrt(mul(SQRT_PI, sigmaFloor)));
}

export function amplitude(c: Curve): bigint {
  if (c.sigma <= 0n || c.k < 0n) fail("Domain");
  return div(c.k, sqrt(mul(c.sigma, SQRT_PI)));
}

function kernel(c: Curve, x: bigint): [bigint, bigint] {
  const t = div(x - c.mu, c.sigma);
  return [t, exp(-(mul(t, t) / 2n))];
}

export function evalWith(c: Curve, a: bigint, x: bigint): bigint {
  return mul(a, kernel(c, x)[1]);
}

export function evalCurve(c: Curve, x: bigint): bigint {
  return evalWith(c, amplitude(c), x);
}

export function slopeWith(c: Curve, a: bigint, x: bigint): bigint {
  const [t, e] = kernel(c, x);
  return -mul(mul(a, e), div(t, c.sigma));
}

export function scaled(c: Curve, num: bigint, den: bigint): Curve {
  if (den === 0n) fail("DivByZero");
  return { ...c, k: checked(c.k * num) / den };
}

/** Same check as the program: throws unless xHat brackets the global minimum of g - f. */
export function collateral(f: Curve, g: Curve, xHat: bigint): bigint {
  if (f.k !== g.k) fail("NormMismatch");
  if (f.mu === g.mu && f.sigma === g.sigma) fail("NoMove");
  if ((g.mu > f.mu && xHat >= f.mu) || (g.mu < f.mu && xHat <= f.mu)) fail("WrongSide");
  const af = amplitude(f);
  const ag = amplitude(g);
  const delta = min(f.sigma, g.sigma) / 1_000_000n;
  if (delta === 0n) fail("Domain");
  const dslope = (x: bigint) => slopeWith(g, ag, x) - slopeWith(f, af, x);
  if (dslope(xHat - delta) >= 0n || dslope(xHat + delta) <= 0n) fail("NotMinimum");
  const val = evalWith(g, ag, xHat) - evalWith(f, af, xHat);
  if (val >= 0n) fail("NotMinimum");
  const m1 = div(af, mul(f.sigma, SQRT_E)) + div(ag, mul(g.sigma, SQRT_E));
  const buffer = mul(m1, delta) + (af + ag) / 1_000_000_000n + 1n;
  return -val + buffer;
}

export function positionValue(f: Curve, g: Curve, x: bigint): bigint {
  return evalCurve(g, x) - evalCurve(f, x);
}

/** Float search for the minimum of g - f; the program re-checks it. */
export function solveXHat(f: Curve, g: Curve): bigint {
  const fl = (v: bigint) => Number(v) / 1e12;
  const mk = (c: Curve) => {
    const s = fl(c.sigma);
    return { a: fl(c.k) / Math.sqrt(s * Math.sqrt(Math.PI)), mu: fl(c.mu), s };
  };
  const cf = mk(f);
  const cg = mk(g);
  const ev = (c: { a: number; mu: number; s: number }, x: number) => {
    const t = (x - c.mu) / c.s;
    return c.a * Math.exp((-t * t) / 2);
  };
  const sl = (c: { a: number; mu: number; s: number }, x: number) => (-ev(c, x) * (x - c.mu)) / (c.s * c.s);
  const d = (x: number) => ev(cg, x) - ev(cf, x);
  const ds = (x: number) => sl(cg, x) - sl(cf, x);
  const span = 12 * Math.max(cf.s, cg.s) + Math.abs(cg.mu - cf.mu);
  let lo: number;
  let hi: number;
  if (cg.mu > cf.mu) [lo, hi] = [cf.mu - span, cf.mu];
  else if (cg.mu < cf.mu) [lo, hi] = [cf.mu, cf.mu + span];
  else if (cg.s > cf.s) return f.mu;
  else [lo, hi] = [cf.mu - span, cf.mu];

  const n = 4000;
  const step = (hi - lo) / n;
  let best = lo;
  let bestV = Infinity;
  for (let i = 0; i <= n; i++) {
    const x = lo + step * i;
    const v = d(x);
    if (v < bestV) {
      bestV = v;
      best = x;
    }
  }
  let a = best - step;
  let b = best + step;
  for (let i = 0; i < 200; i++) {
    const m = (a + b) / 2;
    if (ds(m) < 0) a = m;
    else b = m;
  }
  const x = BigInt(Math.round(((a + b) / 2) * 1e12));
  if (g.mu > f.mu) return x < f.mu - 1n ? x : f.mu - 1n;
  if (g.mu < f.mu) return x > f.mu + 1n ? x : f.mu + 1n;
  return x;
}

/** Converts between fixed point and plain numbers for display only. */
export const toNumber = (v: bigint) => Number(v) / 1e12;
export const fromNumber = (v: number) => BigInt(Math.round(v * 1e12));
