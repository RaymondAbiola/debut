// Runs the real program in litesvm. Build it first:
//   cd programs/debut && cargo-build-sbf --tools-version v1.58 --sbf-out-dir ../../target/deploy
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSigner, type Address, type KeyPairSigner } from "@solana/kit";
import * as sdk from "../src/index.ts";
import { Harness, haveProgram } from "./harness.ts";
import { FakePool, writeSolUsd } from "./fake-raydium.ts";

const ONE = 1_000_000n;
const DEC = 6;
const skip = haveProgram ? false : "program not built (target/deploy/debut.so)";

async function readMarket(h: Harness, market: Address) {
  return sdk.decodeMarket(h.data(market)!);
}

async function setup(h: Harness, id: bigint, backing = 10_000n * ONE) {
  const creator = await h.user();
  const creatorUsdc = await h.tokenAccount(h.usdc, creator.address, 50_000n * ONE);
  const t0 = h.now;
  const args: sdk.CreateMarketArgs = {
    id,
    label: sdk.label("LAUNCH"),
    mu: sdk.fdvToX(400e6),
    sigma: sdk.fromNumber(0.8),
    sigmaFloor: sdk.fromNumber(0.05),
    backing,
    feeBps: 100,
    tradingEnd: t0 + 1_000n,
    settleTime: t0 + 90_000n,
    window: 3_600n,
    spacing: 60n,
    grace: 3_600n,
    minSamples: 5,
  };
  const { instruction, market } = await sdk.ix.createMarket({
    creator,
    collateralMint: h.usdc,
    creatorCollateral: creatorUsdc,
    args,
  });
  await h.send(creator, [instruction], "create_market");
  return { creator, creatorUsdc, market, args };
}

async function trader(h: Harness, amount = 10_000n * ONE) {
  const s = await h.user();
  return { s, usdc: await h.tokenAccount(h.usdc, s.address, amount) };
}

async function doTrade(h: Harness, market: Address, who: { s: KeyPairSigner; usdc: Address }, target: { mu: bigint; sigma: bigint }) {
  const m = await readMarket(h, market);
  const q = sdk.quoteTrade(m, target);
  const before = h.balance(who.usdc);
  const { instruction, position } = await sdk.ix.trade({
    market,
    collateralMint: h.usdc,
    trader: who.s,
    traderCollateral: who.usdc,
    tradeIndex: m.tradeCount,
    args: { ...target, xHat: q.xHat, maxCollateral: q.collateral },
  });
  await h.send(who.s, [instruction], "trade");
  assert.equal(before - h.balance(who.usdc), q.total, "charged exactly the quote");
  return { q, position };
}

// what the program should pay, recomputed independently from the sdk math
function expectedPosition(p: sdk.Position, outcome: bigint) {
  const c = p.collateral * 10n ** BigInt(12 - DEC);
  const f = { mu: p.fMu, sigma: p.fSigma, k: p.k };
  const g = { mu: p.gMu, sigma: p.gSigma, k: p.k };
  const v = sdk.floorToDecimals(c + sdk.positionValue(f, g, outcome), DEC);
  return v < 0n ? 0n : v;
}

const proRata = (v: bigint, s: bigint, t: bigint) => (v / t) * s + ((v % t) * s) / t;

function expectedLp(d: sdk.LpDeposit, m: sdk.Market) {
  const minted = sdk.evalCurve({ mu: d.mu, sigma: d.sigma, k: d.k }, m.outcome);
  let pool = m.backing * 10n ** BigInt(12 - DEC) - sdk.evalCurve(m, m.outcome);
  if (pool < 0n) pool = 0n;
  const value = sdk.floorToDecimals(minted + proRata(pool, d.shares, m.totalShares), DEC);
  return value + proRata(m.feePool, d.shares, m.totalShares);
}

test("full lifecycle: trade, guard, observe, settle, claim, conserve", { skip }, async () => {
  const h = await Harness.start();
  const { creator, creatorUsdc, market, args } = await setup(h, 1n);
  let m = await readMarket(h, market);
  assert.equal(m.k, sdk.kForBacking(args.backing * 10n ** 6n, args.sigmaFloor));
  assert.equal(sdk.labelText(m.label), "LAUNCH");

  // a second LP joins
  const lp = await trader(h, 5_000n * ONE);
  const { instruction: addIx, deposit: lpDeposit } = await sdk.ix.addLiquidity({
    market,
    collateralMint: h.usdc,
    provider: lp.s,
    providerCollateral: lp.usdc,
    depositIndex: m.depositCount,
    amount: 5_000n * ONE,
  });
  await h.send(lp.s, [addIx], "add_liquidity");
  m = await readMarket(h, market);
  assert.equal(m.backing, 15_000n * ONE);
  assert.ok(sdk.sigmaMin(m.k, m.backing * 10n ** 6n) <= m.sigmaFloor);

  // alice thinks it lands around $500M and is fairly sure, bob is bearish
  const alice = await trader(h);
  const bob = await trader(h);
  const a = await doTrade(h, market, alice, sdk.curveFromBelief({ lowUsd: 350e6, highUsd: 750e6 }));
  const b = await doTrade(h, market, bob, sdk.curveFromBelief({ lowUsd: 40e6, highUsd: 250e6, confidence: 0.6 }));

  // the program re-checks every claimed minimum
  m = await readMarket(h, market);
  const target = sdk.curveFromBelief({ lowUsd: 300e6, highUsd: 600e6 });
  const q = sdk.quoteTrade(m, target);
  const carol = await trader(h);
  const tryTrade = async (over: Partial<sdk.TradeArgs>) =>
    h.fails(carol.s, [
      (
        await sdk.ix.trade({
          market,
          collateralMint: h.usdc,
          trader: carol.s,
          traderCollateral: carol.usdc,
          tradeIndex: m.tradeCount,
          args: { ...target, xHat: q.xHat, maxCollateral: q.collateral, ...over },
        })
      ).instruction,
    ]);
  // the minimum sits on the far side of the current mean from the target
  const away = target.mu > m.mu ? -1n : 1n;
  assert.equal(await tryTrade({ xHat: q.xHat + away * sdk.fromNumber(0.05) }), "NotMinimum");
  assert.equal(await tryTrade({ xHat: m.mu - away * sdk.SCALE }), "WrongSide");
  assert.equal(await tryTrade({ xHat: m.mu + away * 30n * sdk.SCALE }), "NotMinimum");
  assert.equal(await tryTrade({ maxCollateral: q.collateral - 1n }), "CollateralAboveLimit");
  assert.equal(await tryTrade({ sigma: sdk.fromNumber(0.01) }), "BadCurve");

  // carol changes her mind and undoes exactly
  const before = h.balance(carol.usdc);
  const c = await doTrade(h, market, carol, target);
  const undo = await sdk.ix.undoTrade({
    market,
    collateralMint: h.usdc,
    trader: carol.s,
    traderCollateral: carol.usdc,
    position: c.position,
  });
  await h.send(carol.s, [undo]);
  assert.equal(before - h.balance(carol.usdc), c.q.fee, "only the fee is kept");
  m = await readMarket(h, market);
  assert.equal(m.mu, b.q.to.mu);
  assert.equal(m.tradeCount, 2n);

  // alice can't undo once bob has traded on top of her
  const aliceUndo = await sdk.ix.undoTrade({
    market,
    collateralMint: h.usdc,
    trader: alice.s,
    traderCollateral: alice.usdc,
    position: a.position,
  });
  assert.equal(await h.fails(alice.s, [aliceUndo]), "CannotUndo");

  // the launch pool on raydium: 2,000,000 tokens against 1,000,000 USDC, 1B supply => $500M FDV
  const base = (await generateKeyPairSigner()).address;
  h.setMint(base, 6, 1_000_000_000n * ONE);
  const pool = await FakePool.create(h, base, h.usdc, 2_000_000n * ONE, 1_000_000n * ONE);

  h.warpTo(args.tradingEnd + 1n);
  assert.equal(await tryTrade({}), "TradingClosed");
  await h.send(creator, [sdk.ix.setSource({ creator, market, poolState: pool.pool, baseMint: base })]);
  m = await readMarket(h, market);
  assert.equal(m.pool, pool.pool);
  assert.equal(m.quote, sdk.QuoteKind.Usd);
  const obs = sdk.ix.observe(sdk.observeAccounts(market, m, sdk.decodeRaydiumPool(h.data(pool.pool)!)));
  assert.equal(await h.fails(creator, [obs]), "OutsideWindow");

  // the first observation only sets the checkpoint
  const start = args.settleTime - args.window;
  h.warpTo(start);
  await h.send(creator, [obs], "observe");
  assert.equal((await readMarket(h, market)).sampleCount, 0);
  const honest = () => pool.swapTo(2_000_000n * ONE, 1_000_000n * ONE);
  const pumped = () => pool.swapTo(20_000n * ONE, 100_000_000n * ONE);

  for (let i = 1n; i <= 5n; i++) {
    h.warpTo(start + i * 60n - 30n);
    honest();
    if (i === 4n) pumped(); // held for half the segment: that sample moves, the median doesn't
    h.warpTo(start + i * 60n);
    // a sandwich around the reading: pump, observe, unpump, all in the same second
    if (i === 2n) pumped();
    await h.send(creator, [obs], "observe");
    if (i === 2n) honest();
  }
  h.warpTo(start + 5n * 60n + 10n);
  assert.equal(await h.fails(creator, [obs]), "TooSoon");

  m = await readMarket(h, market);
  const fdvs = m.samples.map(sdk.xToFdv);
  assert.ok(Math.abs(fdvs[1] - 500e6) / 500e6 < 1e-9, `sandwiched sample ${fdvs[1]}`);
  assert.ok(fdvs[3] > 10 * 500e6, `held manipulation shows in its own segment: ${fdvs[3]}`);

  assert.equal(await h.fails(creator, [sdk.ix.settle(market)]), "TooEarly");
  h.warpTo(args.settleTime + 1n);
  await h.send(creator, [sdk.ix.settle(market)], "settle");
  m = await readMarket(h, market);
  assert.equal(m.status, sdk.MarketStatus.Settled);
  assert.ok(Math.abs(sdk.xToFdv(m.outcome) - 500e6) / 500e6 < 1e-9, `outcome ${sdk.xToFdv(m.outcome)}`);

  // every claim pays exactly what the math says
  const vault = await sdk.vaultPda(market);
  const vaultBefore = h.balance(vault);
  let paid = 0n;
  for (const [who, pos] of [
    [alice, a.position],
    [bob, b.position],
  ] as const) {
    const p = sdk.decodePosition(h.data(pos)!);
    const want = expectedPosition(p, m.outcome);
    const bal = h.balance(who.usdc);
    await h.send(who.s, [await sdk.ix.claimPosition({ market, collateralMint: h.usdc, owner: who.s, ownerCollateral: who.usdc, position: pos })], "claim_position");
    assert.equal(h.balance(who.usdc) - bal, want);
    assert.equal(h.data(pos), null, "position closed");
    paid += want;
  }
  // alice called it, bob didn't
  assert.ok(h.balance(alice.usdc) > 10_000n * ONE);
  assert.ok(h.balance(bob.usdc) < 10_000n * ONE);

  for (const [who, usdc, dep] of [
    [creator, creatorUsdc, await sdk.depositPda(market, 0n)],
    [lp.s, lp.usdc, lpDeposit],
  ] as const) {
    const d = sdk.decodeDeposit(h.data(dep)!);
    const want = expectedLp(d, m);
    const bal = h.balance(usdc);
    await h.send(who, [await sdk.ix.claimLp({ market, collateralMint: h.usdc, owner: who, ownerCollateral: usdc, deposit: dep })], "claim_lp");
    assert.equal(h.balance(usdc) - bal, want);
    paid += want;
  }

  // conservation: everything in the vault went out, minus rounding dust
  const dust = h.balance(vault);
  assert.equal(vaultBefore - paid, dust);
  assert.ok(dust <= 4n, `dust ${dust}`);
  console.log("compute units", h.computeUsed);
});

test("a launch that never happens is voided and refunded", { skip }, async () => {
  const h = await Harness.start();
  const { creator, creatorUsdc, market, args } = await setup(h, 2n, 2_000n * ONE);
  const alice = await trader(h);
  const a = await doTrade(h, market, alice, sdk.curveFromBelief({ lowUsd: 100e6, highUsd: 300e6 }));

  h.warpTo(args.settleTime + 1n);
  assert.equal(await h.fails(creator, [sdk.ix.settle(market)]), "NotEnoughSamples");
  assert.equal(await h.fails(creator, [sdk.ix.voidMarket(market)]), "TooEarly");
  h.warpTo(args.settleTime + args.grace + 1n);
  await h.send(creator, [sdk.ix.voidMarket(market)]);
  assert.equal((await readMarket(h, market)).status, sdk.MarketStatus.Void);

  await h.send(alice.s, [await sdk.ix.claimPosition({ market, collateralMint: h.usdc, owner: alice.s, ownerCollateral: alice.usdc, position: a.position })]);
  assert.equal(h.balance(alice.usdc), 10_000n * ONE, "collateral and fee refunded");

  const bal = h.balance(creatorUsdc);
  const dep = await sdk.depositPda(market, 0n);
  await h.send(creator, [await sdk.ix.claimLp({ market, collateralMint: h.usdc, owner: creator, ownerCollateral: creatorUsdc, deposit: dep })]);
  assert.equal(h.balance(creatorUsdc) - bal, 2_000n * ONE);
  assert.equal(h.balance(await sdk.vaultPda(market)), 0n);
});

test("claims wait for resolution and only the owner can claim", { skip }, async () => {
  const h = await Harness.start();
  const { market } = await setup(h, 3n);
  const alice = await trader(h);
  const a = await doTrade(h, market, alice, sdk.curveFromBelief({ lowUsd: 100e6, highUsd: 300e6 }));
  const claim = async (who: { s: KeyPairSigner; usdc: Address }) =>
    sdk.ix.claimPosition({ market, collateralMint: h.usdc, owner: who.s, ownerCollateral: who.usdc, position: a.position });
  assert.equal(await h.fails(alice.s, [await claim(alice)]), "NotResolved");
  const mallory = await trader(h, 0n);
  assert.match(await h.fails(mallory.s, [await claim(mallory)]), /ConstraintHasOne|has.?one/i);
});

test("a SOL-quoted pool settles in dollars through Pyth SOL/USD", { skip }, async () => {
  const h = await Harness.start();
  const { creator, market, args } = await setup(h, 4n);
  h.setMint(sdk.WSOL, 9, 0n);
  const base = (await generateKeyPairSigner()).address;
  h.setMint(base, 6, 1_000_000_000n * ONE);
  const sol = writeSolUsd(h, h.now);
  const solUsd = Number(sol.price) * 10 ** sol.exponent;
  // wSOL is token0 here, so the program has to read the pool the other way round
  const lamports = BigInt(Math.round(((2_000_000 * 0.5) / solUsd) * 1e9));
  const pool = await FakePool.create(h, sdk.WSOL, base, lamports, 2_000_000n * ONE, [9, 6]);

  await h.send(creator, [sdk.ix.setSource({ creator, market, poolState: pool.pool, baseMint: base })]);
  let m = await readMarket(h, market);
  assert.equal(m.quote, sdk.QuoteKind.Sol);
  assert.equal(m.baseIsToken0, false);
  const accounts = sdk.observeAccounts(market, m, sdk.decodeRaydiumPool(h.data(pool.pool)!));
  const obs = sdk.ix.observe(accounts);

  const start = args.settleTime - args.window;
  h.warpTo(start);
  writeSolUsd(h, h.now);
  await h.send(creator, [obs]);
  h.warpTo(start + 60n);
  assert.equal(await h.fails(creator, [sdk.ix.observe({ ...accounts, solUsd: undefined })]), "BadOracle");
  writeSolUsd(h, h.now - 200n);
  assert.equal(await h.fails(creator, [obs]), "StaleOracle");
  for (let i = 1n; i <= 5n; i++) {
    h.warpTo(start + i * 60n);
    writeSolUsd(h, h.now - 5n);
    await h.send(creator, [obs]);
  }
  h.warpTo(args.settleTime + 1n);
  await h.send(creator, [sdk.ix.settle(market)]);
  m = await readMarket(h, market);
  const fdv = sdk.xToFdv(m.outcome);
  assert.ok(Math.abs(fdv - 500e6) / 500e6 < 1e-6, `fdv ${fdv}`);
});

test("only a Raydium CPMM pool holding the token against USDC or SOL is accepted", { skip }, async () => {
  const h = await Harness.start();
  const { creator, market } = await setup(h, 5n);
  const base = (await generateKeyPairSigner()).address;
  const other = (await generateKeyPairSigner()).address;
  h.setMint(base, 6, 1_000n * ONE);
  h.setMint(other, 6, 1_000n * ONE);
  const wrongQuote = await FakePool.create(h, base, other, ONE, ONE);
  const set = (poolState: Address) => sdk.ix.setSource({ creator, market, poolState, baseMint: base });
  assert.equal(await h.fails(creator, [set(wrongQuote.pool)]), "BadSource");

  const good = await FakePool.create(h, base, h.usdc, ONE, ONE);
  // the same bytes under another owner are not a raydium pool
  const fake = (await generateKeyPairSigner()).address;
  h.write(fake, h.data(good.pool)!, sdk.POOL_STATE_SIZE, sdk.TOKEN_PROGRAM_ID);
  assert.equal(await h.fails(creator, [set(fake)]), "BadPool");

  await h.send(creator, [set(good.pool)]);
  assert.equal(await h.fails(creator, [set(good.pool)]), "SourceLocked");
});

test("a trader who only wants to risk $50 pays at most $50", { skip }, async () => {
  const h = await Harness.start();
  const { market } = await setup(h, 6n);
  const dave = await trader(h, 50n * ONE);
  const m = await readMarket(h, market);
  const belief = sdk.curveFromBelief({ lowUsd: 600e6, highUsd: 1.2e9 });
  const q = sdk.quoteForBudget(m, belief, 50n * ONE);
  assert.ok(q);
  const { instruction } = await sdk.ix.trade({
    market,
    collateralMint: h.usdc,
    trader: dave.s,
    traderCollateral: dave.usdc,
    tradeIndex: m.tradeCount,
    args: { mu: q.to.mu, sigma: q.to.sigma, xHat: q.xHat, maxCollateral: q.collateral },
  });
  await h.send(dave.s, [instruction]);
  const spent = 50n * ONE - h.balance(dave.usdc);
  assert.equal(spent, q.total);
  assert.ok(spent <= 50n * ONE && spent > 40n * ONE);
});

test("collateral must be a classic SPL token, not Token-2022", { skip }, async () => {
  const h = await Harness.start();
  const TOKEN_2022 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb" as Address;
  const creator = await h.user();
  const mint = (await generateKeyPairSigner()).address;
  h.setMint(mint, 6, 0n);
  // same bytes, owned by token-2022
  h.write(mint, h.data(mint)!, 82, TOKEN_2022);
  const account = await h.tokenAccount(mint, creator.address, 10_000n * ONE);
  h.write(account, h.data(account)!, 165, TOKEN_2022);
  const t0 = h.now;
  const { instruction } = await sdk.ix.createMarket({
    creator,
    collateralMint: mint,
    creatorCollateral: account,
    tokenProgram: TOKEN_2022,
    args: {
      id: 9n, label: sdk.label("T22"), mu: sdk.fdvToX(400e6), sigma: sdk.fromNumber(0.8), sigmaFloor: sdk.fromNumber(0.05),
      backing: 1_000n * ONE, feeBps: 100, tradingEnd: t0 + 1_000n, settleTime: t0 + 90_000n, window: 3_600n, spacing: 60n,
      grace: 3_600n, minSamples: 5,
    },
  });
  assert.equal(await h.fails(creator, [instruction]), "UnsupportedCollateral");
});

test("fees kept from undone trades go to LPs if the market voids", { skip }, async () => {
  const h = await Harness.start();
  const { creator, creatorUsdc, market, args } = await setup(h, 7n, 2_000n * ONE);
  const alice = await trader(h);
  const a = await doTrade(h, market, alice, sdk.curveFromBelief({ lowUsd: 100e6, highUsd: 300e6 }));
  await h.send(alice.s, [await sdk.ix.undoTrade({ market, collateralMint: h.usdc, trader: alice.s, traderCollateral: alice.usdc, position: a.position })]);
  assert.equal((await readMarket(h, market)).retainedFees, a.q.fee);

  h.warpTo(args.settleTime + args.grace + 1n);
  await h.send(creator, [sdk.ix.voidMarket(market)]);
  const before = h.balance(creatorUsdc);
  const dep = await sdk.depositPda(market, 0n);
  await h.send(creator, [await sdk.ix.claimLp({ market, collateralMint: h.usdc, owner: creator, ownerCollateral: creatorUsdc, deposit: dep })]);
  assert.equal(h.balance(creatorUsdc) - before, 2_000n * ONE + a.q.fee);
  assert.equal(h.balance(await sdk.vaultPda(market)), 0n, "nothing left stuck in the vault");
});
