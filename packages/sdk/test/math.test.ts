import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as m from "../src/math.ts";

type V = Record<string, string>;
const vectors: V[] = JSON.parse(readFileSync(new URL("./vectors.json", import.meta.url), "utf8"));

const run = (fn: () => bigint): string => {
  try {
    return fn().toString();
  } catch (e) {
    if (e instanceof m.DebutMathError) return `err:${e.kind}`;
    throw e;
  }
};

// rust prints check errors as Math(Domain) etc; compare on the variant name only
const norm = (s: string) => s.replace(/^err:Math\((\w+)\)$/, "err:$1");

test("scalar ops match the program bit for bit", () => {
  let n = 0;
  for (const v of vectors) {
    const x = BigInt(v.x ?? "0");
    if (v.op === "exp") assert.equal(run(() => m.exp(x)), v.out, `exp(${x})`);
    else if (v.op === "ln") assert.equal(run(() => m.ln(x)), v.out, `ln(${x})`);
    else if (v.op === "sqrt") assert.equal(run(() => m.sqrt(x)), v.out, `sqrt(${x})`);
    else if (v.op === "lnU64") assert.equal(run(() => m.lnU64(x)), v.out, `lnU64(${x})`);
    else if (v.op === "kForBacking")
      assert.equal(run(() => m.kForBacking(BigInt(v.b), BigInt(v.floor))), v.out);
    else continue;
    n++;
  }
  assert.ok(n > 600);
});

test("curves, collateral and payouts match the program", () => {
  let n = 0;
  for (const v of vectors) {
    if (v.op !== "curve" && v.op !== "collateral") continue;
    const k = BigInt(v.k);
    const f = { mu: BigInt(v.fMu), sigma: BigInt(v.fSigma), k };
    const g = { mu: BigInt(v.gMu), sigma: BigInt(v.gSigma), k };
    const xHat = BigInt(v.xHat);
    if (v.op === "collateral") {
      assert.equal(run(() => m.collateral(f, g, xHat)), norm(v.out));
      continue;
    }
    const at = BigInt(v.at);
    assert.equal(run(() => m.amplitude(f)), v.amp);
    assert.equal(run(() => m.evalCurve(f, at)), v.eval);
    assert.equal(run(() => m.slopeWith(f, m.amplitude(f), at)), v.slope);
    assert.equal(run(() => m.collateral(f, g, xHat)), norm(v.collateral));
    assert.equal(run(() => m.positionValue(f, g, at)), v.value);
    n++;
  }
  assert.equal(n, 150);
});

test("the ts solver finds points the program accepts", () => {
  const k = m.kForBacking(m.fromNumber(10_000), m.fromNumber(0.05));
  for (const v of vectors.filter((v) => v.op === "curve")) {
    const f = { mu: BigInt(v.fMu), sigma: BigInt(v.fSigma), k };
    const g = { mu: BigInt(v.gMu), sigma: BigInt(v.gSigma), k };
    const c = m.collateral(f, g, m.solveXHat(f, g));
    const rust = BigInt(v.collateral);
    // a different but valid x_hat moves the charge by a hair at most
    assert.ok((c > rust ? c - rust : rust - c) < m.SCALE / 1000n, `${c} vs ${rust}`);
  }
});

test("rounding helpers", () => {
  assert.equal(m.ceilToDecimals(1_000_001n, 6), 2n);
  assert.equal(m.floorToDecimals(-1n, 6), -1n);
  assert.equal(m.lnU64(10n), m.LN10);
});
