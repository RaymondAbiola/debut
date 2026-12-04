import { MarketStatus, type Market } from "@debut/sdk";

export type Action =
  | { kind: "observe" }
  | { kind: "settle" }
  | { kind: "void" }
  | { kind: "wait"; until: bigint; reason: string }
  | { kind: "done"; reason: string };

/** What the keeper should do for a market at chain time `now`. Pure, so it can be tested. */
export function nextAction(m: Market, now: bigint, maxSamples = 64): Action {
  if (m.status === MarketStatus.Settled) return { kind: "done", reason: "settled" };
  if (m.status === MarketStatus.Void) return { kind: "done", reason: "voided" };

  const windowStart = m.settleTime - m.window;
  if (now > m.settleTime) {
    if (m.sampleCount >= m.minSamples) return { kind: "settle" };
    if (now > m.settleTime + m.grace) return { kind: "void" };
    return { kind: "wait", until: m.settleTime + m.grace + 1n, reason: "not enough samples, waiting out the grace period" };
  }
  if (!m.sourceSet) {
    return now < windowStart
      ? { kind: "wait", until: windowStart, reason: "no price source registered yet" }
      : { kind: "wait", until: m.settleTime + 1n, reason: "no price source; market will need settling or voiding" };
  }
  if (now < windowStart) return { kind: "wait", until: windowStart, reason: "observation window not open" };
  if (m.sampleCount >= maxSamples) return { kind: "wait", until: m.settleTime + 1n, reason: "sample buffer full" };
  // the first observation in the window only sets a checkpoint
  const next = m.lastObserved === 0n ? windowStart : m.lastObserved + m.spacing;
  if (now >= next) return { kind: "observe" };
  return { kind: "wait", until: next, reason: "spacing between samples" };
}
