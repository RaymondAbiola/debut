import { test } from "node:test";
import assert from "node:assert/strict";
import type { Market } from "@debut/sdk";
import { nextAction } from "../src/plan.ts";

const base = {
  status: 0,
  settleTime: 10_000n,
  window: 3_600n,
  spacing: 60n,
  grace: 3_600n,
  minSamples: 5,
  sampleCount: 0,
  lastObserved: 0n,
  sourceSet: true,
} as unknown as Market;
const m = (over: Record<string, unknown>) => ({ ...base, ...over }) as Market;
const start = 10_000n - 3_600n;

test("waits for the window, then observes on the spacing", () => {
  assert.deepEqual(nextAction(base, start - 10n), { kind: "wait", until: start, reason: "observation window not open" });
  assert.equal(nextAction(base, start).kind, "observe");
  const after = m({ sampleCount: 1, lastObserved: start });
  assert.equal(nextAction(after, start + 30n).kind, "wait");
  assert.equal(nextAction(after, start + 60n).kind, "observe");
});

test("settles with enough samples, voids after grace without them", () => {
  assert.equal(nextAction(m({ sampleCount: 5 }), 10_001n).kind, "settle");
  assert.equal(nextAction(m({ sampleCount: 2 }), 10_001n).kind, "wait");
  assert.equal(nextAction(m({ sampleCount: 2 }), 13_601n).kind, "void");
  assert.equal(nextAction(m({ sourceSet: false }), 13_601n).kind, "void");
});

test("the first observation is a checkpoint, then samples follow the spacing", () => {
  const checkpointed = m({ lastObserved: start, sampleCount: 0 });
  assert.equal(nextAction(checkpointed, start + 59n).kind, "wait");
  assert.equal(nextAction(checkpointed, start + 60n).kind, "observe");
});

test("stops on resolved markets", () => {
  assert.equal(nextAction(m({ status: 1 }), 0n).kind, "done");
  assert.equal(nextAction(m({ status: 2 }), 0n).kind, "done");
});
