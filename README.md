# Debut

Price a token's launch before it launches.

Debut is a prediction market for launch valuations on Solana. Instead of a ladder of separate "FDV above $X" contracts, each launch gets one pool where you trade the whole probability curve: where you think the valuation lands and how sure you are. Every position is fully collateralized when it is opened, so a thin pre-launch book can't liquidate anyone.

It is the first Solana implementation of Paradigm's [Distribution Markets](https://www.paradigm.xyz/2024/12/distribution-markets), with the parts the paper leaves open (fees, liquidity accounting, exits and settlement) designed and built here.

## Why

Launch valuation markets are popular and broken in two different ways.

- **Ladders split the money.** A launch is listed as four to six separate thresholds. Each has its own thin book, they drift out of line with each other, and there is no way to say "around $400M, and I'm fairly sure" in one trade.
- **Pre-launch perps liquidate people.** With no outside price to anchor them, whoever moves the book controls the mark. In August 2025 one account pushed XPL's pre-launch perp about 2.5x in minutes and liquidated the other side.

Debut keeps one pool per launch and has no liquidations at all.

## How it works

The market resolves to `x = ln(FDV)`. Its state is a Normal curve over `x` with a fixed L2 norm, backed by USDC.

1. **Trade the curve.** Moving the market from curve `f` to curve `g` gives you the position `g - f`. At resolution you receive `g(x*) - f(x*)`, so you win where your curve is above the old one. Moving the centre is a directional bet; making the curve narrower or wider is a bet on how predictable the launch is.
2. **Post your worst case.** Your collateral is the largest amount `g - f` can lose. There is no closed form, so the client finds the minimum and the program verifies it: the point must be on the correct side of the old mean, the slope must change sign strictly around it, and a bound on the slope is added so the check can only overcharge.
3. **Liquidity scales the curve.** LPs keep the slice of the curve they mint, as in the paper, and share what the pool holds at resolution plus fees.
4. **Settle from the launch pool's own clock.** Once the token is live on Raydium CPMM (against USDC, or against SOL priced through Pyth), anyone checkpoints the pool's time-weighted price during a window ending one day after launch, and settlement takes the median of those averages. Swaps inside a block can't move the running total, so sandwiching a reading does nothing; moving the outcome means holding a distorted price against arbitrage for most of the window. If the launch never happens, the market voids and everyone is refunded.

The full design, including the math and the accounting proof, is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Repository

| Path | What |
| --- | --- |
| `programs/debut` | Anchor 1.2 program: markets, trades, undo, liquidity, price source, settlement, claims |
| `crates/debut-math` | 12-decimal fixed-point `exp`, `ln`, `sqrt`, Normal curves and the collateral check |
| `packages/sdk` | TypeScript SDK: a BigInt mirror of the math, PDAs, instruction builders, account decoders, exact quotes |
| `packages/keeper` | CLI that records observations and settles or voids markets |
| `packages/demo` | Runs a complete launch market against any cluster |
| `idl` | Anchor IDL generated from the program, with TypeScript types |
| `scripts` | Build, deploy, local demo and IDL generation |

Program id: `2xHEH5W7Gct8cNFKZ9rnfNKSxsRK17r3ZvJe8M1HXFDh`

## Run it

Requirements: Rust, the Agave CLI (4.4+, which ships `cargo-build-sbf`), platform tools v1.58, Node 22.18+ and pnpm. Regenerating the IDL (`scripts/idl.sh`) also needs anchor-cli 1.2.2.

```sh
pnpm install
pnpm build:program          # target/deploy/debut.so
cargo test --workspace      # math and program unit tests
pnpm test                   # sdk parity tests and keeper tests
pnpm test:e2e               # the real program in litesvm
```

The end-to-end suite runs whole markets: liquidity, trades priced exactly as quoted, rejected collateral claims, undo, a sandwiched pool reading that stays honest, a held manipulation that the median ignores, settlement, and claims that each pay exactly what the math predicts with no more than a few units of dust left in the vault. It also covers SOL-quoted pools priced through real Pyth SOL/USD data, stale and missing prices, bogus pools, the void path and claim permissions.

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

## Interface

`idl/debut.json` is the program's Anchor IDL: every instruction, account, event and error. The SDK's builders and decoders are written by hand for speed and size, and `packages/sdk/test/idl.test.ts` checks them against the IDL (discriminators, account order and flags, argument and field order, the error table), so the two can't drift apart. `sdk.debutError(codeOrLog)` turns a failed transaction into the program's error name and message.

## Using the SDK

```ts
import * as sdk from "@debut/sdk";

const market = sdk.decodeMarket(accountData);
const belief = sdk.curveFromBelief({ lowUsd: 300e6, highUsd: 800e6, confidence: 0.8 });
const quote = sdk.quoteForBudget(market, belief, 50_000_000n); // best trade for $50, exact charge
const chart = sdk.payoffCurve(quote, 6, 50e6, 5e9);             // profit or loss at each valuation
const odds = sdk.impliedProbability(market, 300e6, 800e6);
```

`quoteForBudget` picks the curve with the highest expected profit under your belief whose collateral plus fee fits the budget. `quoteTrade` moves the market all the way to a curve you choose.

## Limits

- Positions are held to resolution. The latest trade can be undone exactly; general early exit is open.
- Settlement reads Raydium CPMM pools quoted in USDC or SOL. Other launch venues (Meteora DLMM and DAMM v2, PumpSwap, Raydium concentrated pools) are not supported yet.
- The market creator registers the launch pool before observation starts, and it can't change after that.
- Unaudited.

## License

MIT
