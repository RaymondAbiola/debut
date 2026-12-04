// A stand-in Raydium CPMM pool for litesvm. It writes the real PoolState and
// ObservationState layouts and accumulates prices the way raydium-cp-swap does
// on each swap: the pre-swap price times the seconds since the last update.
import { readFileSync } from "node:fs";
import { generateKeyPairSigner, getAddressEncoder, type Address } from "@solana/kit";
import {
  OBSERVATION_STATE_DISC,
  OBSERVATION_STATE_SIZE,
  POOL_STATE_DISC,
  POOL_STATE_SIZE,
  PYTH_RECEIVER,
  PYTH_SOL_USD,
  RAYDIUM_CPMM,
} from "../src/raydium.ts";
import type { Harness } from "./harness.ts";

const Q32 = 1n << 32n;
const enc = getAddressEncoder();
const U128 = (1n << 128n) - 1n;

export class FakePool {
  pool!: Address;
  observation!: Address;
  vault0!: Address;
  vault1!: Address;
  cum0 = 0n;
  cum1 = 0n;
  createdAt = 0n;
  lastUpdate = 0n;

  private h: Harness;
  readonly mint0: Address;
  readonly mint1: Address;
  readonly decimals: [number, number];
  private amounts: [bigint, bigint];

  private constructor(h: Harness, mint0: Address, mint1: Address, decimals: [number, number], amounts: [bigint, bigint]) {
    this.h = h;
    this.mint0 = mint0;
    this.mint1 = mint1;
    this.decimals = decimals;
    this.amounts = amounts;
  }

  static async create(h: Harness, mint0: Address, mint1: Address, amount0: bigint, amount1: bigint, decimals: [number, number] = [6, 6]) {
    const p = new FakePool(h, mint0, mint1, decimals, [amount0, amount1]);
    p.pool = (await generateKeyPairSigner()).address;
    p.observation = (await generateKeyPairSigner()).address;
    const authority = (await generateKeyPairSigner()).address;
    p.vault0 = await h.tokenAccount(mint0, authority, amount0);
    p.vault1 = await h.tokenAccount(mint1, authority, amount1);
    p.createdAt = p.lastUpdate = h.now;
    p.writePool();
    p.writeObservation();
    return p;
  }

  /** A swap at the current clock that leaves the reserves at the given amounts. */
  swapTo(amount0: bigint, amount1: bigint) {
    const now = this.h.now;
    if (now > this.lastUpdate) {
      const [a0, a1] = this.amounts;
      const dt = now - this.lastUpdate;
      this.cum0 = (this.cum0 + ((a1 * Q32) / a0) * dt) & U128;
      this.cum1 = (this.cum1 + ((a0 * Q32) / a1) * dt) & U128;
      this.lastUpdate = now;
      this.writeObservation();
    }
    this.amounts = [amount0, amount1];
    this.h.tokenAccount(this.mint0, this.pool, amount0, this.vault0);
    this.h.tokenAccount(this.mint1, this.pool, amount1, this.vault1);
  }

  get reserves() {
    return this.amounts;
  }

  private writePool() {
    const d = new Uint8Array(POOL_STATE_SIZE);
    d.set(POOL_STATE_DISC);
    d.set(enc.encode(this.vault0), 72);
    d.set(enc.encode(this.vault1), 104);
    d.set(enc.encode(this.mint0), 168);
    d.set(enc.encode(this.mint1), 200);
    d.set(enc.encode(this.observation), 296);
    d[331] = this.decimals[0];
    d[332] = this.decimals[1];
    this.h.write(this.pool, d, POOL_STATE_SIZE, RAYDIUM_CPMM);
  }

  private writeObservation() {
    const d = new Uint8Array(OBSERVATION_STATE_SIZE);
    const v = new DataView(d.buffer);
    d.set(OBSERVATION_STATE_DISC);
    d[8] = 1;
    d.set(enc.encode(this.pool), 11);
    v.setBigUint64(43, this.createdAt, true);
    v.setBigUint64(51, this.cum0 & ((1n << 64n) - 1n), true);
    v.setBigUint64(59, this.cum0 >> 64n, true);
    v.setBigUint64(67, this.cum1 & ((1n << 64n) - 1n), true);
    v.setBigUint64(75, this.cum1 >> 64n, true);
    v.setBigUint64(4043, this.lastUpdate, true);
    this.h.write(this.observation, d, OBSERVATION_STATE_SIZE, RAYDIUM_CPMM);
  }
}

/** Real mainnet SOL/USD price update bytes with the publish time moved to `at`. */
export function writeSolUsd(h: Harness, at: bigint) {
  const { base64 } = JSON.parse(readFileSync(new URL("./pyth-sol-usd.json", import.meta.url), "utf8"));
  const d = Uint8Array.from(Buffer.from(base64, "base64"));
  const v = new DataView(d.buffer);
  const m = d[40] === 1 ? 41 : 42;
  v.setBigInt64(m + 52, at, true);
  h.write(PYTH_SOL_USD, d, d.length, PYTH_RECEIVER);
  return { price: v.getBigInt64(m + 32, true), exponent: v.getInt32(m + 48, true) };
}
