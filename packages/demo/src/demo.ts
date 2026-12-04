// End-to-end demo against a real cluster: a launch market with two traders,
// settled from a Raydium CPMM launch pool.
//
//   scripts/local-demo.sh       builds the pool fixture, starts a validator, runs this
//
// env: RPC_URL (default http://127.0.0.1:8899), DEBUT_FIXTURE (dir from
// src/fixture.ts, holding fixture.json and the USDC mint authority keypair),
// DEMO_KEYPAIR (payer keypair file, required off localhost), TRADING_SECS,
// WINDOW_SECS, SPACING_SECS. Pass --follow to also observe, settle and claim.
import { generateKeyPairSigner, lamports, type Address, type Instruction, type KeyPairSigner } from "@solana/kit";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getTransferSolInstruction } from "@solana-program/system";
import {
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstruction,
  getMintToInstruction,
  TOKEN_PROGRAM_ADDRESS,
} from "@solana-program/token";
import * as sdk from "@debut/sdk";
import { connect, loadSigner } from "@debut/keeper/chain";
import { nextAction } from "@debut/keeper/plan";

const rpcUrl = process.env.RPC_URL ?? "http://127.0.0.1:8899";
const local = /127\.0\.0\.1|localhost/.test(rpcUrl);
const follow = process.argv.includes("--follow");
const env = (k: string, d: number) => BigInt(process.env[k] ?? d);
const ONE = 1_000_000n;
const chain = connect(rpcUrl);
const sleep = (s: number) => new Promise((r) => setTimeout(r, s * 1000));
const usd = (units: bigint) => `${(Number(units) / 1e6).toFixed(2)} USDC`;

async function payer(): Promise<KeyPairSigner> {
  if (process.env.DEMO_KEYPAIR) return loadSigner(process.env.DEMO_KEYPAIR);
  if (!local) throw new Error("set DEMO_KEYPAIR to a funded keypair file off localhost");
  const s = await generateKeyPairSigner();
  await chain.rpc.requestAirdrop(s.address, lamports(100_000_000_000n)).send();
  while ((await chain.rpc.getBalance(s.address).send()).value === 0n) await sleep(0.5);
  return s;
}

async function ata(p: KeyPairSigner, minter: KeyPairSigner, mint: Address, owner: Address, amount: bigint) {
  const [address] = await findAssociatedTokenPda({ mint, owner, tokenProgram: TOKEN_PROGRAM_ADDRESS });
  const ixs: Instruction[] = [getCreateAssociatedTokenIdempotentInstruction({ payer: p, ata: address, owner, mint })];
  if (amount > 0n) ixs.push(getMintToInstruction({ mint, token: address, mintAuthority: minter, amount }));
  await chain.send(p, ixs);
  return address;
}

async function fund(p: KeyPairSigner) {
  const s = await generateKeyPairSigner();
  await chain.send(p, [getTransferSolInstruction({ source: p, destination: s.address, amount: lamports(50_000_000n) })]);
  return s;
}

async function main() {
  const p = await payer();
  console.log(`cluster ${rpcUrl}\npayer ${p.address}`);

  const dir = process.env.DEBUT_FIXTURE;
  if (!dir) throw new Error("set DEBUT_FIXTURE (scripts/local-demo.sh does this)");
  const fx = JSON.parse(readFileSync(join(dir, "fixture.json"), "utf8")) as Record<string, Address>;
  const minter = await loadSigner(join(dir, "usdc-authority.json"));
  const usdc = fx.usdc;
  const creatorUsdc = await ata(p, minter, usdc, p.address, 20_000n * ONE);
  const now = await chain.chainTime();
  const tradingSecs = env("TRADING_SECS", 60);
  const window = env("WINDOW_SECS", 120);
  const args: sdk.CreateMarketArgs = {
    id: now,
    label: sdk.label("DEMO"),
    mu: sdk.fdvToX(400e6),
    sigma: sdk.fromNumber(0.8),
    sigmaFloor: sdk.fromNumber(0.05),
    backing: 10_000n * ONE,
    feeBps: 100,
    tradingEnd: now + tradingSecs,
    settleTime: now + tradingSecs + window + 5n,
    window,
    spacing: env("SPACING_SECS", 20),
    grace: window,
    minSamples: 5,
  };
  const { instruction, market } = await sdk.ix.createMarket({ creator: p, collateralMint: usdc, creatorCollateral: creatorUsdc, args });
  await chain.send(p, [instruction]);
  console.log(`market ${market}: "where will DEMO's FDV be?" opening median $400M`);

  const traders: { name: string; s: KeyPairSigner; usdc: Address; position?: Address; paid?: bigint }[] = [];
  const beliefs: [string, Parameters<typeof sdk.curveFromBelief>[0], bigint | null][] = [
    ["alice", { lowUsd: 350e6, highUsd: 750e6 }, null],
    ["bob", { lowUsd: 40e6, highUsd: 250e6, confidence: 0.6 }, null],
    // carol only wants to risk $50, so the sdk picks the best curve that costs that much
    ["carol", { lowUsd: 500e6, highUsd: 900e6 }, 50n * ONE],
  ];
  for (const [name, belief, budget] of beliefs) {
    const s = await fund(p);
    const t = { name, s, usdc: await ata(p, minter, usdc, s.address, 5_000n * ONE) };
    const m = await chain.fetchMarket(market);
    const target = sdk.curveFromBelief(belief);
    const q = budget === null ? sdk.quoteTrade(m, target) : sdk.quoteForBudget(m, target, budget);
    if (!q) throw new Error(`${name}: the market already agrees`);
    const { instruction, position } = await sdk.ix.trade({
      market,
      collateralMint: usdc,
      trader: s,
      traderCollateral: t.usdc,
      tradeIndex: m.tradeCount,
      args: { mu: q.to.mu, sigma: q.to.sigma, xHat: q.xHat, maxCollateral: q.collateral },
    });
    await chain.send(s, [instruction]);
    traders.push({ ...t, position, paid: q.total });
    const median = (sdk.impliedMedianFdv(q.to) / 1e6).toFixed(0);
    const thinks = (sdk.impliedMedianFdv(target) / 1e6).toFixed(0);
    console.log(
      budget === null
        ? `${name} moves the curve to median $${median}M, posts ${usd(q.total)}`
        : `${name} thinks ~$${thinks}M but only risks $${Number(budget) / 1e6}: median moves to $${median}M, posts ${usd(q.total)}`,
    );
  }

  // the launch pool on raydium: 2,000,000 tokens against 1,000,000 USDC, 1B supply => $500M FDV
  await chain.send(p, [sdk.ix.setSource({ creator: p, market, poolState: fx.pool, baseMint: fx.launch })]);
  console.log(`launch pool registered: raydium ${fx.pool} (FDV $500M)`);

  if (!follow) {
    console.log(`\nnext: KEEPER_KEYPAIR=<payer file> RPC_URL=${rpcUrl} debut-keeper run ${market}`);
    return;
  }

  for (;;) {
    const m = await chain.fetchMarket(market);
    const action = nextAction(m, await chain.chainTime());
    if (action.kind === "done") break;
    if (action.kind === "wait") {
      await sleep(Math.min(Math.max(Number(action.until - (await chain.chainTime())), 1), 30));
      continue;
    }
    const ix =
      action.kind === "observe"
        ? sdk.ix.observe(sdk.observeAccounts(market, m, sdk.decodeRaydiumPool(await chain.fetchData(fx.pool))))
        : action.kind === "settle"
          ? sdk.ix.settle(market)
          : sdk.ix.voidMarket(market);
    try {
      await chain.send(p, [ix]);
      console.log(action.kind);
    } catch {
      await sleep(2);
    }
  }

  const m = await chain.fetchMarket(market);
  console.log(`settled at FDV $${(sdk.xToFdv(m.outcome) / 1e6).toFixed(1)}M from ${m.sampleCount} samples`);
  const bal = async (a: Address) => BigInt((await chain.rpc.getTokenAccountBalance(a).send()).value.amount);
  for (const t of traders) {
    const before = await bal(t.usdc);
    await chain.send(t.s, [await sdk.ix.claimPosition({ market, collateralMint: usdc, owner: t.s, ownerCollateral: t.usdc, position: t.position! })]);
    const got = (await bal(t.usdc)) - before;
    console.log(`${t.name} paid ${usd(t.paid!)}, got ${usd(got)}`);
  }
  const before = await bal(creatorUsdc);
  const deposit = await sdk.depositPda(market, 0n);
  await chain.send(p, [await sdk.ix.claimLp({ market, collateralMint: usdc, owner: p, ownerCollateral: creatorUsdc, deposit })]);
  console.log(`liquidity provider put in ${usd(args.backing)}, got ${usd((await bal(creatorUsdc)) - before)}`);
}

await main();
