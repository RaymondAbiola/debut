# Debut

Price a token's launch before it launches.

Debut is a prediction market for launch valuations on Solana. Instead of a ladder of separate "FDV above $X" contracts, each launch gets one pool where you trade the whole probability curve: where you think the valuation lands and how sure you are, with a budget you choose. Every position is fully collateralized when it is opened, so nobody can be liquidated, and markets settle from the launch pool's own time-weighted price.

It is the first Solana implementation of Paradigm's [Distribution Markets](https://www.paradigm.xyz/2024/12/distribution-markets), with the parts the paper leaves open (fees, liquidity accounting, sizing a trade to a budget, exits and settlement) designed and built here.

**Live on devnet:** web app at [raymondabiola.github.io/debut](https://raymondabiola.github.io/debut/), program [`2xHEH5W7Gct8cNFKZ9rnfNKSxsRK17r3ZvJe8M1HXFDh`](https://explorer.solana.com/address/2xHEH5W7Gct8cNFKZ9rnfNKSxsRK17r3ZvJe8M1HXFDh?cluster=devnet), with two markets settling from a real Raydium CPMM pool. See [What is live](#what-is-live).

## The problem

People with money riding on a token launch (airdrop recipients, points farmers, early backers) can't sell before it happens, and the two ways to take a view on a launch's value are both broken.

- **Valuation ladders split the money.** Polymarket lists launches as ladders of separate thresholds, for example [Predict.fun FDV one day after launch](https://polymarket.com/event/predictfun-fdv-above-one-day-after-launch) and [Space FDV one day after launch](https://polymarket.com/event/space-fdv-above-one-day-after-launch): four to six yes/no markets per launch, each with its own thin book. The rungs drift out of line with each other, and there is no way to say "around $400M, and I'm fairly sure" in one trade.
- **Pre-launch perps liquidate people.** A pre-launch perp has no outside price, so whoever moves its book controls the mark. In August 2025 a few accounts pushed XPL's pre-launch perp on Hyperliquid up about 2.5x in minutes and the cascade liquidated the other side ([Forklog](https://forklog.com/en/sudden-surge-in-xpl-premarket-price-leads-to-17-million-in-liquidations/), [Cointelegraph](https://cointelegraph.com/news/plasma-xpl-whale-manipulation-hyperliquid-justin-sun)).

Debut keeps one pool per launch, has no liquidations at all, and settles from a price that can't be moved inside a block.

## How it works

The market resolves to `x = ln(FDV)`, so a Normal curve over `x` is a lognormal curve over the valuation itself. The market's state is that curve, with a fixed L2 norm and backed by USDC.

1. **Say what you believe and what you'll risk.** "Between $300M and $800M, 80% sure, risk $50." The SDK finds the trade with the highest expected profit under that belief whose cost fits the budget. Expected value has a closed form for Normal curves, and with no fee and enough budget the search lands exactly on your curve, which is the paper's optimal trade.
2. **Trade the curve.** Moving the market from curve `f` to curve `g` gives you the position `g - f`: at resolution you receive `g(x*) - f(x*)`, so you win where your curve is above the old one. Moving the centre is a directional bet; narrowing or widening the curve is a bet on how predictable the launch is.
3. **Post your worst case, nothing more.** Your collateral is the largest amount `g - f` can lose. There is no closed form for it, so the client finds the minimum and the program verifies it: the point must be on the far side of the old mean, the slope must change sign strictly around it, and a bound on the slope is added so the check can only overcharge. Nobody is ever liquidated.
4. **Liquidity scales the curve.** LPs keep the slice of the curve they mint, as in the paper, and share what the pool holds at resolution plus fees.
5. **Settle from the launch pool's own clock.** Once the token is live on Raydium CPMM (against USDC, or against SOL priced through Pyth), anyone checkpoints the pool's time-weighted price during a window ending one day after launch, and settlement takes the median of those averages. Raydium adds the pre-swap price times elapsed time on every swap; a swap in the same block adds zero time, so sandwiching a reading does nothing. Moving the outcome means holding a distorted price against arbitrage for most of the window. If the launch never happens, the market voids and everyone is refunded.

The full design, including the math and the accounting, is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). The internal security review is in [docs/SECURITY.md](docs/SECURITY.md).

## Why Solana

- **The math runs on chain.** Every trade evaluates Gaussian curves and verifies the collateral minimum in fixed point inside the program (about 95k compute units a trade, measured in the end-to-end tests), so no trusted server prices anything.
- **Settlement reads Raydium directly.** The program reads the Raydium CPMM pool and its oracle accounts in the same transaction, with no bridge or relayer, and Pyth's pull oracle covers SOL-quoted pools.
- **Cheap, permissionless upkeep.** Anyone can record an observation or settle a market for a fraction of a cent, so settlement doesn't depend on one operator.

## What is live

All on devnet, with test money. The launch token is a demo token created for this, with a fixed supply (mint authority revoked).

| | Address |
| --- | --- |
| Web app | [raymondabiola.github.io/debut](https://raymondabiola.github.io/debut/) (GitHub Pages, built from `apps/web` on every push) |
| Debut program | [`2xHEH5W7Gct8cNFKZ9rnfNKSxsRK17r3ZvJe8M1HXFDh`](https://explorer.solana.com/address/2xHEH5W7Gct8cNFKZ9rnfNKSxsRK17r3ZvJe8M1HXFDh?cluster=devnet) (IDL published on chain) |
| Raydium CPMM pool (demo token / test USDC) | [`Gymgnag88T5G4tUUP7FHDpqYBpRPrdBSeTR4dBzwHKv6`](https://explorer.solana.com/address/Gymgnag88T5G4tUUP7FHDpqYBpRPrdBSeTR4dBzwHKv6?cluster=devnet) |
| Market **DEMO**, open through judging | [`GmWJRrFYUn93kwzeyzh7EHGnjk4GQVeagfJKgVxHnSnb`](https://explorer.solana.com/address/GmWJRrFYUn93kwzeyzh7EHGnjk4GQVeagfJKgVxHnSnb?cluster=devnet) |
| Market **DEMO FAST**, settled live | [`3icMqswe1ERTKiKyJPpwCHyS3G3Eit41PNVRDCpjQwL6`](https://explorer.solana.com/address/3icMqswe1ERTKiKyJPpwCHyS3G3Eit41PNVRDCpjQwL6?cluster=devnet) |
| Test USDC mint (open faucet) | [`ExfoZ1zGYa9NUz4jMjrywhJ8sgAvQaCqSa3uu3PCBeFA`](https://explorer.solana.com/address/ExfoZ1zGYa9NUz4jMjrywhJ8sgAvQaCqSa3uu3PCBeFA?cluster=devnet), mint authority is the public faucet key `GkexfHQ9oesfEvisdAtK2CagRQdDyiFo5dTxHvtpDi9d` |
| Demo launch token | [`9CoVTUs1YRzDhp3Jb8fmQpwoPShFgUCooQaUF5Pgai5b`](https://explorer.solana.com/address/9CoVTUs1YRzDhp3Jb8fmQpwoPShFgUCooQaUF5Pgai5b?cluster=devnet) |

**DEMO FAST, start to finish on devnet (Dec 7, 2026).** Two traders each sized a trade to a $100 budget: alice believed $400M to $650M, bob $80M to $250M. Trading closed after 10 minutes. While swaps ran on the pool, the keeper checkpointed it every two minutes for 20 minutes (7 samples, the first [observe](https://explorer.solana.com/tx/CKEEc8M3L4TFJuenGr1rcVkTxXsD92FBgTRU5x4b8LJe4WvsNCQAHVUaCqvn1AokBC7MbGmM6DYMfZcFT39vScE?cluster=devnet)), then [settled](https://explorer.solana.com/tx/2jCKnZWXeSMVkoNCNtvVfVCgq6iEPbqPEkZsFFkWq5WxproXUQ7tMKiTothvQQ1qwJg1yEEMaMAVyUkkxaHBzJdm?cluster=devnet) at **$505.6M**.

| | Paid in (test USDC) | Claimed |
| --- | --- | --- |
| alice | 99.94 ([trade](https://explorer.solana.com/tx/3VokXABGKrHzuThRN54UQRxmhsW3f7YKezk56C2bAJE97u98A3JapAAcGUBqvwxoTBkyA3Ed1bxnUxaLo8maWSoz?cluster=devnet)) | 164.85 ([claim](https://explorer.solana.com/tx/5MEjp3ZZusCqDNEGcFYxBCD9hzkc8gETqKNrNvWBkpsVHaNYaotnfQewxYZp4HJY1GZiZoXeAFdM8pTcHnw3i7xv?cluster=devnet)) |
| bob | 99.88 ([trade](https://explorer.solana.com/tx/4scNqhZSShLHnVHyqQqW2m7LQhpuSDmJwq9PGUrqEMqVTPyQ8Vjve53jaZUgLtcUSwXhPEEwjnKfauJrN4MxSx1x?cluster=devnet)) | 31.31 ([claim](https://explorer.solana.com/tx/iXjjc8FrfPnuLapbQAf9tQtfi5D3Cx2y4B319NfWvx7VDgGPXCACVMN24CjtaXmP8DvWCFfoxJmrE8yku5TLVxC?cluster=devnet)) |
| liquidity provider | 2,000.00 | 2,003.67 ([claim](https://explorer.solana.com/tx/2KbdJmZrgLQyHUGa6nKyAtnjBJrwNsifJjy2FZJCMWemZQuPnRfJxzj2pkULggMUjfLwbynpAJe7SLbi5T32SQ5d?cluster=devnet)) |

Everything paid in (2,199.827830) went back out except 2 units of dust (0.000002 USDC).

`packages/devnet` reproduces all of it: `setup.ts` creates the tokens, the pool, both markets and the trades; `churn.ts` swaps on the pool, runs the keeper's plan for the fast market and claims.

## Repository

| Path | What |
| --- | --- |
| `programs/debut` | Anchor 1.2 program: markets, trades, undo, liquidity, settlement source, observations, settlement, claims |
| `crates/debut-math` | 12-decimal fixed-point `exp`, `ln`, `sqrt`, Normal curves and the collateral check |
| `packages/sdk` | TypeScript SDK: a BigInt mirror of the math, PDAs, instruction builders, account decoders, exact and budget quotes |
| `packages/keeper` | CLI that records observations and settles or voids markets |
| `packages/demo` | A complete market on a local validator with a Raydium pool fixture |
| `packages/devnet` | The live devnet setup: real Raydium pool, markets, trades and settlement |
| `apps/web` | The web app: markets, belief-and-budget trading, payoff charts, portfolio, liquidity, market creation |
| `idl` | Anchor IDL generated from the program, with TypeScript types |
| `scripts` | Build, deploy, local demo and IDL generation |

## Run it

Toolchain used and tested: Rust 1.96, Agave 4.4.2 (which ships `cargo-build-sbf` 4.5.0), platform tools v1.58, Anchor crates 1.2.2, Node 24.13 and pnpm 11.8. Regenerating the IDL (`scripts/idl.sh`) also needs anchor-cli 1.2.2. Lockfiles are committed.

```sh
pnpm install
pnpm build:program          # target/deploy/debut.so
cargo test --workspace      # math and program unit tests
pnpm test                   # sdk (parity, quotes, budget sizing, idl drift) and keeper tests
pnpm test:e2e               # the real program in litesvm
```

The end-to-end suite runs whole markets against the compiled program: liquidity, trades priced exactly as quoted, a $50 budget trade charged within budget, rejected collateral claims, undo, a sandwiched pool reading that stays honest, a held manipulation that the median ignores, settlement, and claims that each pay exactly what the math predicts with no more than a few units of dust left in the vault. It also covers SOL-quoted pools priced through real Pyth SOL/USD data, stale and missing prices, bogus pools, Token-2022 collateral being refused, fees of undone trades on a void, and claim permissions. CI runs all of it on every push.

The suite uses a stand-in pool, so there is also a read-only check against live mainnet accounts. `packages/sdk/test/mainnet-check.ts` fetches a real Raydium CPMM pool, its observation account, vaults, mints and (for SOL pools) the Pyth SOL/USD account, loads them into litesvm, and runs the compiled program through create, observe and settle on them. Nothing is sent to mainnet.

```sh
cd packages/sdk && node test/mainnet-check.ts <pool address>
```

Run on Dec 7, 2026 against two of the largest CPMM pools, the program's FDV matched the same figure recomputed outside the program from the same accounts (reserves, mint supply and Pyth price):

| Pool | Quote | Program FDV | Recomputed from the same accounts |
| --- | --- | --- | --- |
| [USELESS / SOL](https://explorer.solana.com/address/Q2sPHPdUWFMg7M7wwrQKLrn619cAucfRsmhVJffodSp) | SOL, through Pyth | $78,941,986 | $78,942,016 (0.000% apart) |
| [DOOD / USDC](https://explorer.solana.com/address/5KXE8RMF7iW9Ptn665AHfzsMFjYb4LV2Ta8eZEtsTwWC) | USDC | $10,819,220 | $10,820,653 (0.013% apart) |

DexScreener's listed price for the same pools, taken a few seconds to a minute later, implied $10.82M for DOOD (within 0.01%) and $79.14M for USELESS (0.25% higher; the Pyth price and the pool snapshot are not from the same instant as DexScreener's). The check reads one snapshot of each pool, so it shows the program decodes real accounts and prices them correctly. Manipulation resistance is covered by the end-to-end tests above, not by this check.

To watch a market from start to finish on a local validator:

```sh
pnpm demo
```

`scripts/local-demo.sh` writes a Raydium CPMM pool for a mock launch in Raydium's real account layouts, starts `solana-test-validator` with it and the program, then creates a market, trades, registers the pool, observes, settles and claims:

```
alice moves the curve to median $512M, posts 1902.05 USDC
bob moves the curve to median $100M, posts 3449.52 USDC
carol thinks ~$671M but only risks $50: median moves to $104M, posts 48.05 USDC
launch pool registered: raydium <pool> (FDV $500M)
settled at FDV $500.0M from 5 samples
alice paid 1902.05 USDC, got 3565.46 USDC
bob paid 3449.52 USDC, got 47.12 USDC
carol paid 48.05 USDC, got 87.02 USDC
liquidity provider put in 10000.00 USDC, got 11700.02 USDC
```

### Web app

```sh
pnpm --filter @debut/web dev     # defaults to devnet; see apps/web/README.md for a local validator
```

Connect a Wallet Standard wallet (Phantom, Solflare) on devnet.

**To trade the live DEMO market:**

1. Get a little devnet SOL for fees from [faucet.solana.com](https://faucet.solana.com).
2. Open the app, connect your wallet and open the DEMO market.
3. Press "Get 1,000 test USDC" under the trade panel. Your wallet signs one transaction that creates your token account and mints you 1,000 test USDC.
4. Enter a belief and a budget, review the exact quote and sign the trade.

The test USDC is worthless and exists only on devnet. Its mint authority is a key anyone can derive from the public seed in [`apps/web/src/faucet.ts`](apps/web/src/faucet.ts), so the faucet needs no server. The faucet only appears on markets whose collateral is that mint; it is never shown on a local validator. `packages/devnet/src/faucet-authority.ts` is the script that handed the mint over.

## Keeper

```sh
RPC_URL=<rpc> node packages/keeper/src/cli.ts status <market>
RPC_URL=<rpc> KEEPER_KEYPAIR=<keypair file> node packages/keeper/src/cli.ts run <market>
```

`status` shows the market's median, how much probability it puts in each valuation band and its settlement pool. `run` checkpoints the pool on the market's spacing during the window, then settles, or voids if the launch never produced enough samples. For SOL-quoted pools it passes Pyth's sponsored SOL/USD account (`SOL_USD_ACCOUNT` overrides it).

## Deploy

```sh
DEPLOY_KEYPAIR=<keypair file> scripts/deploy.sh devnet
```

The program id keypair lives at `target/deploy/debut-keypair.json` and is not committed. The script also publishes `idl/debut.json` on chain so explorers can decode Debut transactions.

## Using the SDK

```ts
import * as sdk from "@debut/sdk";

const market = sdk.decodeMarket(accountData);
const belief = sdk.curveFromBelief({ lowUsd: 300e6, highUsd: 800e6, confidence: 0.8 });
const quote = sdk.quoteForBudget(market, belief, 50_000_000n); // best trade for $50, exact charge
const chart = sdk.payoffCurve(quote, 6, 50e6, 5e9);             // profit or loss at each valuation
const odds = sdk.impliedProbability(market, 300e6, 800e6);
```

`quoteForBudget` picks the curve with the highest expected profit under your belief whose collateral plus fee fits the budget. `quoteTrade` moves the market all the way to a curve you choose. Every builder takes an optional `programId` for other deployments. `idl/debut.json` is the program's Anchor IDL, and `packages/sdk/test/idl.test.ts` checks the hand-written builders and decoders against it so the two can't drift apart.

## Built during the hackathon

Everything in this repository was written for the Solana Perps and Prediction Markets hackathon, starting December 3, 2026; the commit history shows each step. Open-source work it builds on: the design follows Paradigm's [Distribution Markets](https://www.paradigm.xyz/2024/12/distribution-markets) paper; the program uses Anchor and anchor-spl; clients use `@solana/kit` and `@solana-program/token`; tests use litesvm; the devnet setup uses Raydium's SDK to create the pool and swap. Raydium CPMM and Pyth accounts are read on chain, never modified.

## Limits

- Positions are held to resolution. The latest trade can be undone exactly; general early exit is open.
- Settlement reads Raydium CPMM pools quoted in USDC or SOL. Other launch venues (Meteora DLMM and DAMM v2, PumpSwap, Raydium concentrated pools) are not supported yet.
- The market creator registers the launch pool before observation starts, and it can't change after that. See [docs/SECURITY.md](docs/SECURITY.md) for this and the other known limitations.
- Unaudited. The security review in this repo is the team's own.

## License

MIT
