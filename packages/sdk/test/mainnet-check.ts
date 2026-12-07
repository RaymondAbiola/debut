// Runs the compiled program against live mainnet Raydium CPMM accounts and
// compares the FDV it settles on with the price DexScreener shows for the same
// pool. Read-only: it only fetches accounts, nothing is sent to mainnet.
//
//   node test/mainnet-check.ts <pool> [rpc url]
import { generateKeyPairSigner, type Address } from "@solana/kit";
import * as sdk from "../src/index.ts";
import { Harness } from "./harness.ts";

const pool = process.argv[2] as Address;
const RPC = process.argv[3] ?? "https://api.mainnet-beta.solana.com";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" as Address;
const ONE = 1_000_000n;

async function rpc(method: string, params: unknown[]) {
  const r = await fetch(RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const j = (await r.json()) as { result?: any; error?: any };
  if (j.error) throw new Error(JSON.stringify(j.error));
  return j.result;
}
async function fetchAccounts(keys: Address[]) {
  const res = await rpc("getMultipleAccounts", [keys, { encoding: "base64", commitment: "confirmed" }]);
  return res.value.map((v: any, i: number) => {
    if (!v) throw new Error(`account ${keys[i]} not found`);
    return { owner: v.owner as Address, data: Uint8Array.from(Buffer.from(v.data[0], "base64")) };
  });
}

// the pool first, then everything it points at, so the whole set is read together
const [poolAcc] = await fetchAccounts([pool]);
const p = sdk.decodeRaydiumPool(poolAcc.data);
const quoteIsSol = p.token0Mint === sdk.WSOL || p.token1Mint === sdk.WSOL;
const base = (p.token0Mint === sdk.WSOL || p.token0Mint === USDC ? p.token1Mint : p.token0Mint) as Address;
const keys = [pool, p.observation, p.token0Vault, p.token1Vault, p.token0Mint, p.token1Mint, ...(quoteIsSol ? [sdk.PYTH_SOL_USD] : [])];
const acc = await fetchAccounts(keys);
const byKey = new Map(keys.map((k, i) => [k, acc[i]]));

const h = await Harness.start();
h.usdc = USDC;
h.setMint(USDC, 6, 0n);
for (const [k, a] of byKey) {
  if (k === USDC) continue;
  h.write(k, a.data, a.data.length, a.owner);
}
const baseMintData = byKey.get(base)!.data;
const baseDecimals = baseMintData[44];
const supply = new DataView(baseMintData.buffer, baseMintData.byteOffset).getBigUint64(36, true);

// the clock sits just after the Pyth price so it passes the age check
const pythTime = quoteIsSol
  ? new DataView(byKey.get(sdk.PYTH_SOL_USD)!.data.buffer).getBigInt64((byKey.get(sdk.PYTH_SOL_USD)!.data[40] === 1 ? 41 : 42) + 52, true)
  : 0n;
const now = BigInt(Math.floor(Date.now() / 1000));
h.warpTo((pythTime > 0n ? pythTime + 3n : now));

const creator = await h.user();
const creatorUsdc = await h.tokenAccount(USDC, creator.address, 50_000n * ONE);
const t0 = h.now;
const args: sdk.CreateMarketArgs = {
  id: 1n,
  label: sdk.label("REAL"),
  mu: sdk.fdvToX(400e6),
  sigma: sdk.fromNumber(0.8),
  sigmaFloor: sdk.fromNumber(0.05),
  backing: 10_000n * ONE,
  feeBps: 100,
  tradingEnd: t0 + 5n,
  settleTime: t0 + 60n,
  window: 40n,
  spacing: 10n,
  grace: 100n,
  minSamples: 3,
};
const { instruction, market } = await sdk.ix.createMarket({ creator, collateralMint: USDC, creatorCollateral: creatorUsdc, args });
await h.send(creator, [instruction]);
await h.send(creator, [sdk.ix.setSource({ creator, market, poolState: pool, baseMint: base })]);
let m = sdk.decodeMarket(h.data(market)!);
const obs = sdk.ix.observe(sdk.observeAccounts(market, m, p));
const start = args.settleTime - args.window;
for (let i = 0n; i <= 4n; i++) {
  h.warpTo(start + i * 10n);
  await h.send(creator, [obs]);
}
h.warpTo(args.settleTime + 1n);
await h.send(creator, [sdk.ix.settle(market)]);
m = sdk.decodeMarket(h.data(market)!);
const fdv = sdk.xToFdv(m.outcome);

// the same number worked out outside the program from the very accounts it read
const amount = (k: Address) => Number(new DataView(byKey.get(k)!.data.buffer).getBigUint64(64, true));
const [r0, r1] = [amount(p.token0Vault) / 10 ** p.mint0Decimals, amount(p.token1Vault) / 10 ** p.mint1Decimals];
const baseIs0 = p.token0Mint === base;
let quotePerBase = baseIs0 ? r1 / r0 : r0 / r1;
if (quoteIsSol) {
  const d = byKey.get(sdk.PYTH_SOL_USD)!.data;
  const o = d[40] === 1 ? 41 : 42;
  const v = new DataView(d.buffer);
  quotePerBase *= Number(v.getBigInt64(o + 32, true)) * 10 ** v.getInt32(o + 48, true);
}
const ownFdv = quotePerBase * (Number(supply) / 10 ** baseDecimals);
console.log(`independent: reserves x supply = $${ownFdv.toLocaleString("en-US", { maximumFractionDigits: 0 })}, program differs ${(((fdv - ownFdv) / ownFdv) * 100).toFixed(3)}%`);

// what the market says the pool is worth, against DexScreener for the same pool
const ds = (await (await fetch(`https://api.dexscreener.com/latest/dex/tokens/${base}`)).json()) as any;
const pair = ds.pairs?.find((x: any) => x.pairAddress === pool);
const dsPrice = Number(pair?.priceUsd);
const dsFdv = dsPrice * (Number(supply) / 10 ** baseDecimals);
console.log(`pool ${pool} (${quoteIsSol ? "SOL" : "USDC"} quoted), base ${base}, supply ${Number(supply) / 10 ** baseDecimals}`);
console.log(`samples ${m.sampleCount}, settled FDV $${fdv.toLocaleString("en-US", { maximumFractionDigits: 0 })}`);
console.log(`DexScreener priceUsd ${dsPrice}, price x supply = $${dsFdv.toLocaleString("en-US", { maximumFractionDigits: 0 })}, listed fdv ${pair?.fdv}`);
console.log(`difference ${(((fdv - dsFdv) / dsFdv) * 100).toFixed(2)}%`);
