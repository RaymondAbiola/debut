#!/usr/bin/env node
import { address } from "@solana/kit";
import {
  decodeRaydiumPool,
  impliedMedianFdv,
  impliedProbability,
  ix,
  labelText,
  MarketStatus,
  observeAccounts,
  PYTH_SOL_USD,
  toNumber,
  xToFdv,
} from "@debut/sdk";
import { connect, loadSigner } from "./chain.ts";
import { nextAction } from "./plan.ts";

const usage = `usage:
  debut-keeper status <market>
  debut-keeper run <market> [--once]

env:
  RPC_URL          default https://api.devnet.solana.com
  KEEPER_KEYPAIR   path to a Solana keypair file that pays for observe/settle
  SOL_USD_ACCOUNT  Pyth SOL/USD price update account for SOL-quoted pools (default: the sponsored feed)`;

const fmtUsd = (v: number) => (v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B` : `$${(v / 1e6).toFixed(1)}M`);
const sleep = (secs: number) => new Promise((r) => setTimeout(r, secs * 1000));

async function main(argv: string[]) {
  const [cmd, target, ...rest] = argv;
  if (!cmd || !target || !["status", "run"].includes(cmd)) {
    console.log(usage);
    return cmd ? 1 : 0;
  }
  const chain = connect(process.env.RPC_URL ?? "https://api.devnet.solana.com");
  const market = address(target);
  const m = await chain.fetchMarket(market);

  if (cmd === "status") {
    const status = Object.keys(MarketStatus)[m.status];
    console.log(`${labelText(m.label) || "market"} ${market} (${status})`);
    console.log(
      `  median ${fmtUsd(impliedMedianFdv(m))}, sigma ${toNumber(m.sigma).toFixed(3)}, backing ${Number(m.backing) / 10 ** m.collateralDecimals}`,
    );
    const bands = [
      [1, 100e6],
      [100e6, 500e6],
      [500e6, 2e9],
      [2e9, 1e15],
    ] as const;
    for (const [lo, hi] of bands) {
      const name = hi >= 1e15 ? `above ${fmtUsd(lo)}` : `${fmtUsd(lo)} to ${fmtUsd(hi)}`;
      console.log(`  ${name}: ${(impliedProbability(m, lo, hi) * 100).toFixed(1)}%`);
    }
    console.log(`  trades ${m.tradeCount}, samples ${m.sampleCount}/${m.minSamples}`);
    if (m.sourceSet) console.log(`  settles from raydium pool ${m.pool} (${m.quote === 1 ? "SOL" : "USDC"} quote)`);
    if (m.status === MarketStatus.Settled) console.log(`  settled at ${fmtUsd(xToFdv(m.outcome))}`);
    return 0;
  }

  const keypairPath = process.env.KEEPER_KEYPAIR;
  if (!keypairPath) {
    console.error("KEEPER_KEYPAIR is not set");
    return 1;
  }
  const payer = await loadSigner(keypairPath);
  const once = rest.includes("--once");

  for (;;) {
    const m = await chain.fetchMarket(market);
    const now = await chain.chainTime();
    const action = nextAction(m, now);
    if (action.kind === "done") {
      console.log(`market ${action.reason}`);
      return 0;
    }
    if (action.kind === "wait") {
      const secs = Number(action.until - now);
      console.log(`waiting ${secs}s: ${action.reason}`);
      if (once) return 0;
      await sleep(Math.min(Math.max(secs, 1), 300));
      continue;
    }
    const solUsd = process.env.SOL_USD_ACCOUNT ? address(process.env.SOL_USD_ACCOUNT) : PYTH_SOL_USD;
    const instruction =
      action.kind === "observe"
        ? ix.observe(observeAccounts(market, m, decodeRaydiumPool(await chain.fetchData(m.pool)), solUsd))
        : action.kind === "settle"
          ? ix.settle(market)
          : ix.voidMarket(market);
    try {
      console.log(`${action.kind}: ${await chain.send(payer, [instruction])}`);
    } catch (e) {
      // usually the cluster clock trailing ours; try again shortly
      console.error(`${action.kind} failed: ${(e as Error).message}`);
      await sleep(5);
    }
    if (once) return 0;
  }
}

process.exitCode = await main(process.argv.slice(2));
