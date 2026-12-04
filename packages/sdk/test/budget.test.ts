import { test } from "node:test";
import assert from "node:assert/strict";
import * as sdk from "../src/index.ts";

const ONE = 1_000_000n;
const m = {
  mu: sdk.fdvToX(400e6),
  sigma: sdk.fromNumber(0.8),
  k: sdk.kForBacking(sdk.fromNumber(10_000), sdk.fromNumber(0.05)),
  sigmaFloor: sdk.fromNumber(0.05),
  feeBps: 100,
  collateralDecimals: 6,
};
const belief = sdk.curveFromBelief({ lowUsd: 350e6, highUsd: 750e6 });

test("a small budget is respected and mostly used", () => {
  for (const usd of [5n, 50n, 250n]) {
    const q = sdk.quoteForBudget(m, belief, usd * ONE);
    assert.ok(q, `no quote for $${usd}`);
    assert.ok(q.total <= usd * ONE, `$${usd}: charged ${q.total}`);
    assert.ok(q.total >= (usd * ONE * 85n) / 100n, `$${usd}: only used ${q.total}`);
    assert.ok(q.expectedProfit > 0);
    assert.ok(q.reach.centre < 1 && q.reach.centre > 0);
  }
});

test("with no fee a big budget moves exactly to the belief, as the paper's optimum says", () => {
  const free = { ...m, feeBps: 0 };
  const full = sdk.quoteTrade(free, belief);
  const q = sdk.quoteForBudget(free, belief, full.total * 2n);
  assert.ok(q);
  assert.deepEqual(q.reach, { centre: 1, width: 1 });
  assert.equal(q.total, full.total);
});

test("with a fee it stops just short when that earns more", () => {
  const full = sdk.quoteTrade(m, belief);
  const q = sdk.quoteForBudget(m, belief, full.total * 2n);
  assert.ok(q);
  assert.ok(q.reach.centre > 0.98 && q.reach.width > 0.98);
  assert.ok(q.expectedProfit >= sdk.expectedProfit(full, belief, 6));
});

test("better than scaling the move down evenly", () => {
  const budget = 100n * ONE;
  const q = sdk.quoteForBudget(m, belief, budget);
  assert.ok(q);
  // the naive alternative: shrink centre and width together until it fits
  let r = 1;
  let naive = sdk.quoteTrade(m, belief);
  const ls = (v: bigint) => Math.log(Number(v));
  while (naive.total > budget) {
    r *= 0.98;
    const mu = m.mu + BigInt(Math.round(Number(belief.mu - m.mu) * r));
    const sigma = BigInt(Math.round(Math.exp(ls(m.sigma) + r * (ls(belief.sigma) - ls(m.sigma)))));
    naive = sdk.quoteTrade(m, { mu, sigma });
  }
  const naiveProfit = sdk.expectedProfit(naive, belief, 6);
  assert.ok(q.expectedProfit >= naiveProfit * 0.999, `${q.expectedProfit} vs ${naiveProfit}`);
});

test("more budget never means less expected profit", () => {
  let last = 0;
  for (const usd of [10n, 40n, 160n, 640n]) {
    const q = sdk.quoteForBudget(m, belief, usd * ONE);
    assert.ok(q);
    assert.ok(q.expectedProfit >= last * 0.999);
    last = q.expectedProfit;
  }
});

test("no trade when the market already agrees", () => {
  assert.equal(sdk.quoteForBudget(m, { mu: m.mu, sigma: m.sigma }, 100n * ONE), null);
});

test("expected value matches a numerical integral", () => {
  const c = { mu: 20, sigma: 0.6, k: 300 };
  const b = { mu: 19.6, sigma: 0.9 };
  let sum = 0;
  for (let x = 10; x < 30; x += 0.001) {
    const g = sdk.amplitudeOf(c) * Math.exp(-((x - c.mu) ** 2) / (2 * c.sigma ** 2));
    const p = Math.exp(-((x - b.mu) ** 2) / (2 * b.sigma ** 2)) / (b.sigma * Math.sqrt(2 * Math.PI));
    sum += g * p * 0.001;
  }
  assert.ok(Math.abs(sdk.expectedValue(c, b) - sum) < 1e-6);
});
