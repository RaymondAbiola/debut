# Internal security review

This is the team's own review of the Debut program, SDK and keeper, done during the hackathon. It is not an audit. Nothing here has been reviewed by an outside firm.

## Scope

- `programs/debut` (Anchor 1.2.2 program: markets, trades, undo, liquidity, settlement source, observation, settlement, claims)
- `crates/debut-math` (fixed-point math and the collateral check)
- `packages/sdk`, `packages/keeper`, `apps/web` (clients; they hold no keys and the program re-checks everything they send)

## What was checked

**Access control.** Only a market's creator can register its settlement source (`has_one = creator`), and only before observation starts; after that the source is locked. Positions and LP deposits can only be claimed by their owner (`has_one = owner`) and only after the market is settled or voided. Undo is limited to the owner of the market's latest trade while the curve is untouched (same mean, width and norm) and trading is open. `observe`, `settle` and `void` are permissionless by design; each checks its own timing and state.

**Account validation.** Every market, vault, position and deposit is a PDA checked by seeds. The vault's token authority is the market PDA. The Raydium pool and observation accounts must be owned by Raydium CPMM (mainnet or devnet program id), must be the ones registered, and the observation must point back at the pool; the vaults passed to `observe` must be the pool's own. The Pyth account must be owned by the Pyth receiver program, carry the SOL/USD feed id and be fully verified.

**Arithmetic.** All on-chain math is checked `i128`/`u128`; overflow returns an error rather than wrapping. Collateral is rounded up and every payout is rounded down, so the vault can only be left with dust, never short. The end-to-end tests check that payouts plus the remaining dust equal everything deposited.

**The collateral check.** The client supplies the point where a trade's loss is largest; the program never trusts it. It requires the point on the far side of the current mean, a strict sign change in the slope around it, and adds a bound on how far the true minimum can be, so an accepted point can only overcharge. A property test feeds random points and asserts no accepted point ever undercharges.

**Settlement manipulation.** Reading pool reserves directly can be bought with a sandwich in one block. Debut reads Raydium's own time-weighted running total instead and extends it with the spot price only for the time since Raydium's last update, which a swap in the same block resets to zero. Each sample is a time-weighted average between checkpoints and settlement takes the median. Tests stage a sandwich (sample unchanged) and a manipulation held for half a segment (only that sample moves; the median does not).

**Front-running a trade.** A trade's position account is derived from the market's trade count, so any trade that lands first changes the count and the original transaction fails instead of executing against a curve the trader did not see. Collateral is also capped by the trader's `max_collateral`.

**Dependencies.** `cargo audit` and `pnpm audit --prod` were run on Dec 7, 2026 (results below).

## Fixed during the review

1. **Collateral could be a Token-2022 mint.** Extensions such as transfer fees, transfer hooks or a permanent delegate would let the vault receive less than it records, or let a third party move funds out of it. `create_market` now requires the collateral mint to be owned by the classic SPL Token program (USDC on Solana is). Test: `collateral must be a classic SPL token, not Token-2022`.
2. **Fees from undone trades were stranded when a market voided.** Undo keeps the trade's fee in the pool; on void, traders get their collateral and fee back and LPs got only their deposit, so those fees had no claimant. The market now tracks them (`retained_fees`) and a void pays them to LPs pro rata. Test: `fees kept from undone trades go to LPs if the market voids` (the vault ends at zero).
3. **serde_json advisories (RUSTSEC-2026-0649, RUSTSEC-2026-0650).** Updated 1.0.154 to 1.0.157. It is only used at build time by Anchor's IDL macros.

## Known limitations

- **The creator chooses the settlement pool.** Any Raydium CPMM pool holding the token against USDC or SOL is accepted, and anyone can create such a pool. A creator could register a thin pool and try to hold its price over the window. Arbitrage against the token's main pool works against this, and the source is public and locked before observation, but traders are trusting the creator's choice. A permissionless "deepest pool wins" rule is future work.
- **Supply is read at each observation.** FDV is price times the mint's current supply. If the token still has a mint authority, its holder can change supply during the window. Markets on tokens with a revoked mint authority do not have this issue.
- **Oracle trust.** USDC-quoted markets depend only on Raydium's pool state. SOL-quoted markets also depend on Pyth SOL/USD (rejected if older than 120 seconds, not fully verified, or with a confidence band above 2%).
- **Observation timing.** Anyone can call `observe`, at least `spacing` seconds apart. Short spacing makes each sample cheaper to skew for its own segment; the median limits the effect to a minority of samples.
- **Early exit.** Positions are held to settlement; only the latest untouched trade can be undone.
- **curve25519-dalek 4.1.3 (RUSTSEC-2026-0620),** an arithmetic bug in its AVX-512 backend. It is pulled in through `spl-token-2022` by `anchor-spl`; the fix is a new major version that the Anchor dependency tree does not accept yet. The deployed program runs on SBF, which has no AVX-512, so the affected code path cannot run on chain.
- **bincode 1.3.3 is unmaintained (RUSTSEC-2025-0141),** a warning with no known vulnerability, pulled in by the Solana crates.
- **The devnet test USDC has an open mint.** Its authority is a key derived from a public seed so the web app can mint demo money without a server. Anyone can mint any amount. That is intended for the devnet demo (the token has no value, and the program only requires collateral to be a classic SPL Token mint), and it is not how a mainnet market would be set up: those use real USDC.
- **Upgrade authority.** The program is deployed upgradeable; whoever holds the upgrade key can change it.
