import { test } from "node:test";
import assert from "node:assert/strict";
import * as sdk from "../src/index.ts";

const usdc = 6;
const m = {
  mu: sdk.fdvToX(400e6),
  sigma: sdk.fromNumber(0.8),
  k: sdk.kForBacking(sdk.fromNumber(5_000), sdk.fromNumber(0.05)),
  sigmaFloor: sdk.fromNumber(0.05),
  feeBps: 100,
  collateralDecimals: usdc,
};

test("a bullish, confident trade is quoted and never pays below zero", () => {
  const target = sdk.curveFromBelief({ lowUsd: 500e6, highUsd: 1.2e9 });
  const q = sdk.quoteTrade(m, target);
  assert.ok(q.collateral > 0n && q.fee === (q.collateral * 100n + 9_999n) / 10_000n);
  for (const fdv of [1e6, 1e8, 4e8, 8e8, 1e10]) assert.ok(sdk.payoutAt(q, usdc, fdv) >= 0n);
  // wins if the launch lands where the trader said, loses where the market said
  assert.ok(sdk.payoutAt(q, usdc, 8e8) > q.collateral);
  assert.ok(sdk.payoutAt(q, usdc, 2e8) < q.collateral);
});

test("implied probabilities behave like a distribution", () => {
  const p = sdk.impliedProbability(m, 1, 1e15);
  assert.ok(Math.abs(p - 1) < 1e-6);
  assert.ok(Math.abs(sdk.impliedProbability(m, 400e6, 1e15) - 0.5) < 1e-6);
  assert.ok(Math.abs(sdk.impliedMedianFdv(m) - 400e6) / 400e6 < 1e-9);
});

test("belief helper matches the requested band", () => {
  const c = sdk.curveFromBelief({ lowUsd: 200e6, highUsd: 800e6, confidence: 0.8 });
  assert.ok(Math.abs(sdk.impliedProbability(c, 200e6, 800e6) - 0.8) < 1e-4);
});

test("pdas and instruction data are laid out like the program expects", async () => {
  const creator = sdk.SYSTEM_PROGRAM_ID;
  const market = await sdk.marketPda(creator, 7n);
  assert.equal(typeof market, "string");
  const data = sdk.tradeArgsEncoder.encode({ mu: 1n, sigma: 2n, xHat: -3n, maxCollateral: 4n });
  assert.equal(data.length, 16 * 3 + 8);
  assert.equal(sdk.labelText(sdk.label("JUP")), "JUP");
});
