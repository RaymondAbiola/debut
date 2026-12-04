# Debut architecture

Debut prices a token's launch before it launches. Each market asks one question, "what will this token's fully diluted valuation be one day after launch?", and trades the whole probability curve for it in a single pool. It is an implementation of Paradigm's [Distribution Markets](https://www.paradigm.xyz/2024/12/distribution-markets) on Solana, with the parts the paper leaves open (fees, liquidity accounting, exits, settlement) filled in.

## Why a curve and not brackets

Launch valuation markets today are ladders of separate yes/no contracts ("FDV above $200M", "above $300M", ...). Each rung has its own thin book, the rungs drift out of line with each other, and a trader can't say "around $400M, and I'm fairly sure" in one trade. Pre-launch perps fix the fragmentation but bring liquidations to a market with no outside price, which is how a single account moved XPL's pre-launch perp about 2.5x in minutes in August 2025 and liquidated everyone on the other side.

Debut keeps one pool per launch and liquidates nobody. Every position is fully collateralized when it is opened.

## The outcome

The market resolves to `x = ln(FDV in USD)`. Valuations span orders of magnitude, so a Normal curve over the log is a lognormal curve over the valuation itself, which matches how people actually think about launches ("2x either way").

## Market state

A market holds a Normal-shaped function `f(x) = A * exp(-(x - mu)^2 / (2 * sigma^2))` with a fixed L2 norm `k`, which gives `A = k / sqrt(sigma * sqrt(pi))`. The pool is backed by `b` USDC. In the paper's accounting the traders and LPs together hold `f` and the pool holds `b - f`, so the pool can always pay as long as `max f = A <= b`. That bounds how narrow a curve can be:

```
sigma >= sigma_min = k^2 / (sqrt(pi) * b^2)
```

The market creator picks `b` and the narrowest curve they are willing to back (`sigma_floor`), and `k` follows from `k = b * sqrt(sqrt(pi) * sigma_floor)`.

## Trading

A trade moves the market from `f` to any Normal `g` with the same norm. The trader holds `g - f`: at resolution they receive `g(x*) - f(x*)`, which can be negative, so they post their worst case as collateral:

```
collateral = max over x of (f(x) - g(x)) = -min over x of (g(x) - f(x))
```

There is no closed form for that minimum. The client finds it and the program only checks it:

1. The candidate `x_hat` must sit on the far side of `f`'s mean from `g`'s mean. The paper shows the only local minimum there is the global one.
2. The derivative `d'(x) = f(x)(x - mu_f)/sigma_f^2 - g(x)(x - mu_g)/sigma_g^2` must be strictly negative at `x_hat - delta` and strictly positive at `x_hat + delta`, so a minimum lies inside that interval. Requiring strict signs rejects points in the tails where both curves have underflowed to zero.
3. The true minimum is at most `M1 * delta` below `d(x_hat)`, where `M1 = A_f / (sigma_f * sqrt(e)) + A_g / (sigma_g * sqrt(e))` bounds the slope. That amount is added to the collateral, along with a rounding buffer, so the check can only overcharge.

`delta` is `min(sigma_f, sigma_g) / 10^6`, which keeps the buffer to a fraction of a cent on normal-sized markets.

Widening the curve is a bet that the launch is less predictable than the market thinks; narrowing it is the opposite. Moving the mean is a directional bet. One trade can do both.

## Fees

Each trade pays `fee_bps` of its collateral into the LP fee pool. The paper has no fee; charging on collateral means traders pay in proportion to the risk they take against the pool.

## Liquidity

The creator seeds the market with `b` and receives LP shares plus the position `f_0` they minted, exactly as in the paper. Anyone can add liquidity before trading closes: depositing `a` USDC is a fraction `lambda = a / b` of the pool, mints `lambda` of the outstanding shares, and hands the depositor the position `lambda * f` at the current curve. The market's `k` and `b` both scale by `1 + lambda`, so `sigma_min` is unchanged and existing trader positions are untouched.

At resolution an LP deposit is worth its minted position plus its share of what the pool holds:

```
lp_payout = lambda_i * f_entry_i(x*) + share_i * (b - f_final(x*)) + share_i * fees
```

Every dollar in the vault is accounted for: traders' positions telescope to `f_final - f_0 - (LP mints)`, so total payouts equal deposits plus collateral plus fees, minus rounding dust.

## Sizing a trade

A trade in the paper moves the market all the way to the trader's curve, so the market's depth decides the collateral, not the trader. Debut's SDK sizes it the other way round: you say what you believe and how much you will risk, and it finds the curve to trade to.

If the outcome follows your belief `N(m, s)`, the expected value of holding a curve `g` has a closed form:

```
E[g(X)] = A_g * sigma_g / sqrt(sigma_g^2 + s^2) * exp(-(mu_g - m)^2 / (2 (sigma_g^2 + s^2)))
```

so the expected profit of a trade is `E[g] - E[f] - fee`. `quoteForBudget` searches curves between the market's and yours (moving the centre and the log-width independently), keeps those whose collateral plus fee fit the budget, and takes the one with the highest expected profit. The search ranks candidates with float estimates; the winner is re-quoted with the exact fixed-point math and shrunk until it fits, so the trader is never charged more than they said. With no fee and enough budget it lands exactly on the trader's own curve, which is the paper's optimal trade; with a fee it can stop just short when that earns more.

## Exits

Positions are held to resolution. A trader whose trade is still the latest one on the market can undo it exactly, which moves the curve back and refunds the collateral (the fee stays with LPs). General early exit is open research and is listed in the roadmap.

## Settlement

Launch tokens have no oracle feed on day one, so Debut reads the launch pool directly, and it reads the pool's own time-weighted price rather than its reserves.

**Source.** Before observation starts the creator registers the token's Raydium CPMM pool. The program checks that the account is owned by Raydium CPMM (mainnet or devnet), that one side is the token and that the other side is either the market's USDC or wrapped SOL. After that the source can't change.

**Why not the reserves.** A spot reading of the reserves can be bought: bundle a swap, the reading and a swap back into one block, and the reading is whatever the attacker wants for the price of two swap fees. With $1M in the pool and a 0.25% fee, doubling the recorded price costs about $2k per reading.

**What Debut reads instead.** On every swap Raydium CPMM adds the pre-swap price times the seconds since its last update to a running total (`ObservationState`), and records when it last did so. Debut extends that total to the present with the current spot price:

```
total(now) = cumulative + spot * (now - last_update)
```

Any swap in the current second first sets `last_update = now`, so the spot term weighs zero exactly when the spot price could have been pushed in the same block. Nothing done inside one block moves the total. (Raydium folds updates within 15 seconds into the latest entry without moving its timestamp, so the account-level `last_update_timestamp` is the time the latest cumulative is valid at, not the entry's own timestamp.)

**Samples.** During the settlement window (for example the hour before launch + 24h) anyone can call `observe`. The first call only sets a checkpoint. Each later call, at least `spacing` seconds after the previous one, records the time-weighted average price since the last checkpoint:

```
price = (total(now) - total(checkpoint)) / (now - checkpoint)          quote per base, Q32
x     = ln(price) - 32 ln 2 + ln(supply) - quote_decimals * ln 10      ln(FDV in quote units)
```

For a SOL-quoted pool, `x` adds `ln(SOL/USD)` from Pyth's SOL/USD price update account, which must be fully verified, at most 120 seconds old and have a confidence band under 2% of the price.

`settle` takes the median of the samples. To move the outcome an attacker has to hold a distorted price, against arbitrage, for most of most segments, not for one transaction. The end-to-end tests stage exactly this: a sandwich around a reading leaves that sample at the honest value, and a manipulation held for half a segment shows up only in that segment and not in the median.

If the token never launches or too few samples were taken, anyone can void the market after a grace period and everyone is refunded.

## Fixed-point math

All on-chain math is in `i128` with 12 decimal places. `exp` uses range reduction to `[-ln2/2, ln2/2]` and a Taylor series, `ln` normalizes to `[1, 2)` and uses the `atanh` series, and `sqrt` is integer Newton. The TypeScript SDK mirrors the same algorithms with `BigInt`, and both sides are tested against the same vectors so a client knows exactly what the program will charge.

## Accounts

| Account | Seeds | Holds |
| --- | --- | --- |
| `Market` | `market`, creator, id | curve, backing, shares, fees, settlement config and samples, outcome |
| vault | `vault`, market | all USDC: backing, collateral, fees |
| `Position` | `position`, market, index | one trade: `f`, `g`, collateral, fee |
| `LpDeposit` | `lp`, market, index | shares and the minted curve |

## Roadmap

- General early exit (sell a position back against the curve)
- More launch venues: Raydium concentrated pools, Meteora DLMM and DAMM v2, PumpSwap
- Lognormal and mixture families for launches with two plausible outcomes
- Hedging the pool's exposure on perps once a token lists
