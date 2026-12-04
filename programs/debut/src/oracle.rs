//! Read-only views of Raydium CPMM pools and Pyth price updates. Layouts are
//! taken from raydium-cp-swap (PoolState, ObservationState, both packed
//! zero-copy) and pyth_solana_receiver_sdk (PriceUpdateV2, borsh).

use anchor_lang::prelude::*;
use debut_math::{ln_u128, ln_u64, LN10, LN2};

use crate::errors::DebutError;

pub const RAYDIUM_CPMM: Pubkey = pubkey!("CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C");
pub const RAYDIUM_CPMM_DEVNET: Pubkey = pubkey!("DRaycpLY18LhpbydsBWbVJtxpNv9oXPgjRSfpF2bWpYb");
pub const PYTH_RECEIVER: Pubkey = pubkey!("rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ");
pub const WSOL: Pubkey = pubkey!("So11111111111111111111111111111111111111112");
pub const SOL_USD_FEED_ID: [u8; 32] = [
    0xef, 0x0d, 0x8b, 0x6f, 0xda, 0x2c, 0xeb, 0xa4, 0x1d, 0xa1, 0x5d, 0x40, 0x95, 0xd1, 0xda, 0x39,
    0x2a, 0x0d, 0x2f, 0x8e, 0xd0, 0xc6, 0xc7, 0xbc, 0x0f, 0x4c, 0xfa, 0xc8, 0xc2, 0x80, 0xb5, 0x6d,
];
pub const MAX_PRICE_AGE: i64 = 120;

const POOL_DISC: [u8; 8] = [247, 237, 227, 245, 215, 195, 222, 70];
const OBSERVATION_DISC: [u8; 8] = [122, 174, 197, 53, 129, 9, 165, 132];
const PRICE_UPDATE_DISC: [u8; 8] = [34, 241, 35, 99, 157, 126, 244, 205];
const Q32: u128 = 1 << 32;

pub fn is_raydium_cpmm(owner: &Pubkey) -> bool {
    *owner == RAYDIUM_CPMM || *owner == RAYDIUM_CPMM_DEVNET
}

fn pubkey_at(d: &[u8], at: usize) -> Pubkey {
    Pubkey::new_from_array(d[at..at + 32].try_into().unwrap())
}
fn u64_at(d: &[u8], at: usize) -> u64 {
    u64::from_le_bytes(d[at..at + 8].try_into().unwrap())
}
fn u128_at(d: &[u8], at: usize) -> u128 {
    u128::from_le_bytes(d[at..at + 16].try_into().unwrap())
}

#[derive(Debug, Clone, PartialEq)]
pub struct RaydiumPool {
    pub token_0_vault: Pubkey,
    pub token_1_vault: Pubkey,
    pub token_0_mint: Pubkey,
    pub token_1_mint: Pubkey,
    pub observation: Pubkey,
    pub mint_0_decimals: u8,
    pub mint_1_decimals: u8,
    /// fees parked in the vaults that are not pool liquidity
    pub fees_0: u64,
    pub fees_1: u64,
}

pub fn parse_pool(d: &[u8]) -> Result<RaydiumPool> {
    require!(d.len() >= 413 && d[..8] == POOL_DISC, DebutError::BadPool);
    let fees = |a: usize, b: usize, c: usize| {
        u64_at(d, a)
            .checked_add(u64_at(d, b))
            .and_then(|v| v.checked_add(u64_at(d, c)))
            .ok_or(DebutError::BadPool)
    };
    Ok(RaydiumPool {
        token_0_vault: pubkey_at(d, 72),
        token_1_vault: pubkey_at(d, 104),
        token_0_mint: pubkey_at(d, 168),
        token_1_mint: pubkey_at(d, 200),
        observation: pubkey_at(d, 296),
        mint_0_decimals: d[331],
        mint_1_decimals: d[332],
        fees_0: fees(341, 357, 397)?,
        fees_1: fees(349, 365, 405)?,
    })
}

#[derive(Debug, Clone, PartialEq)]
pub struct RaydiumObservation {
    pub pool: Pubkey,
    pub cumulative_0: u128,
    pub cumulative_1: u128,
    /// time the latest cumulative is valid at
    pub updated_at: u64,
}

pub fn parse_observation(d: &[u8]) -> Result<RaydiumObservation> {
    require!(
        d.len() >= 4075 && d[..8] == OBSERVATION_DISC,
        DebutError::BadPool
    );
    require!(d[8] == 1, DebutError::BadPool);
    let index = u16::from_le_bytes([d[9], d[10]]) as usize;
    require!(index < 100, DebutError::BadPool);
    let at = 43 + index * 40;
    // within 15s raydium folds new time into the latest entry without moving its
    // timestamp, so the account-level last update is what the cumulative is valid at
    let last_update = u64_at(d, 4043);
    Ok(RaydiumObservation {
        pool: pubkey_at(d, 11),
        cumulative_0: u128_at(d, at + 8),
        cumulative_1: u128_at(d, at + 24),
        updated_at: if last_update == 0 {
            u64_at(d, at)
        } else {
            last_update
        },
    })
}

/// Running total of the base token's price in quote units (Q32 per second), as
/// of `now`. Raydium accumulates the pre-swap price on every swap; the spot
/// price only fills the time since its last update, which a swap in the same
/// second resets to zero. So nothing done within one block can move it.
pub fn running_total(
    pool: &RaydiumPool,
    obs: &RaydiumObservation,
    vault_0: u64,
    vault_1: u64,
    base_is_token0: bool,
    now: i64,
) -> Result<u128> {
    let a0 = vault_0
        .checked_sub(pool.fees_0)
        .ok_or(DebutError::EmptyPool)? as u128;
    let a1 = vault_1
        .checked_sub(pool.fees_1)
        .ok_or(DebutError::EmptyPool)? as u128;
    require!(a0 > 0 && a1 > 0, DebutError::EmptyPool);
    let (spot, cumulative) = if base_is_token0 {
        (a1 * Q32 / a0, obs.cumulative_0)
    } else {
        (a0 * Q32 / a1, obs.cumulative_1)
    };
    let elapsed = (now.max(0) as u64).saturating_sub(obs.updated_at) as u128;
    Ok(cumulative.wrapping_add(spot.checked_mul(elapsed).ok_or(DebutError::Math)?))
}

/// SOL/USD from a Pyth PriceUpdateV2 account: fully verified, fresh, and with a
/// confidence band under 2%. Returns (price, exponent).
pub fn sol_usd(d: &[u8], now: i64) -> Result<(i64, i32)> {
    require!(
        d.len() >= 8 + 32 + 1 + 84 && d[..8] == PRICE_UPDATE_DISC,
        DebutError::BadOracle
    );
    // VerificationLevel is borsh: Partial is tag 0 plus a byte, Full is tag 1 alone
    require!(d[40] == 1, DebutError::BadOracle);
    let m = 41;
    require!(d[m..m + 32] == SOL_USD_FEED_ID, DebutError::BadOracle);
    let price = i64::from_le_bytes(d[m + 32..m + 40].try_into().unwrap());
    let conf = u64_at(d, m + 40);
    let exponent = i32::from_le_bytes(d[m + 48..m + 52].try_into().unwrap());
    let published = i64::from_le_bytes(d[m + 52..m + 60].try_into().unwrap());
    require!(
        price > 0 && (conf as u128) * 50 <= price as u128,
        DebutError::BadOracle
    );
    require!(now - published <= MAX_PRICE_AGE, DebutError::StaleOracle);
    Ok((price, exponent))
}

/// ln(FDV in USD) from an average price (quote per base, raw units, Q32), the
/// token's raw supply and the quote's decimals. SOL quotes are converted with
/// `sol_usd` = (price, exponent).
pub fn ln_fdv(
    avg_price_x32: u128,
    supply: u64,
    quote_decimals: u8,
    sol_usd: Option<(i64, i32)>,
) -> Result<i128> {
    require!(avg_price_x32 > 0 && supply > 0, DebutError::EmptyPool);
    let l128 = ln_u128(avg_price_x32).map_err(|_| error!(DebutError::Math))?;
    let ls = ln_u64(supply).map_err(|_| error!(DebutError::Math))?;
    let mut x = l128 - 32 * LN2 + ls - quote_decimals as i128 * LN10;
    if let Some((price, exponent)) = sol_usd {
        x += ln_u64(price as u64).map_err(|_| error!(DebutError::Math))? + exponent as i128 * LN10;
    }
    Ok(x)
}

#[cfg(test)]
pub mod tests {
    use super::*;

    pub fn pool_bytes(
        vault0: Pubkey,
        vault1: Pubkey,
        mint0: Pubkey,
        mint1: Pubkey,
        obs: Pubkey,
        fees: (u64, u64),
    ) -> Vec<u8> {
        let mut d = vec![0u8; 637];
        d[..8].copy_from_slice(&POOL_DISC);
        d[72..104].copy_from_slice(vault0.as_ref());
        d[104..136].copy_from_slice(vault1.as_ref());
        d[168..200].copy_from_slice(mint0.as_ref());
        d[200..232].copy_from_slice(mint1.as_ref());
        d[296..328].copy_from_slice(obs.as_ref());
        d[331] = 6;
        d[332] = 6;
        d[341..349].copy_from_slice(&fees.0.to_le_bytes());
        d[349..357].copy_from_slice(&fees.1.to_le_bytes());
        d
    }

    pub fn observation_bytes(
        pool: Pubkey,
        index: u16,
        cum0: u128,
        cum1: u128,
        entry_ts: u64,
        last_update: u64,
    ) -> Vec<u8> {
        let mut d = vec![0u8; 4075];
        d[..8].copy_from_slice(&OBSERVATION_DISC);
        d[8] = 1;
        d[9..11].copy_from_slice(&index.to_le_bytes());
        d[11..43].copy_from_slice(pool.as_ref());
        let at = 43 + index as usize * 40;
        d[at..at + 8].copy_from_slice(&entry_ts.to_le_bytes());
        d[at + 8..at + 24].copy_from_slice(&cum0.to_le_bytes());
        d[at + 24..at + 40].copy_from_slice(&cum1.to_le_bytes());
        d[4043..4051].copy_from_slice(&last_update.to_le_bytes());
        d
    }

    fn price_update(full: bool, price: i64, conf: u64, exponent: i32, published: i64) -> Vec<u8> {
        let mut d = PRICE_UPDATE_DISC.to_vec();
        d.extend([0u8; 32]);
        if full {
            d.push(1);
        } else {
            d.extend([0, 5]);
        }
        d.extend(SOL_USD_FEED_ID);
        d.extend(price.to_le_bytes());
        d.extend(conf.to_le_bytes());
        d.extend(exponent.to_le_bytes());
        d.extend(published.to_le_bytes());
        d.extend([0u8; 8 * 4]);
        d
    }

    fn keys() -> [Pubkey; 5] {
        [
            Pubkey::new_unique(),
            Pubkey::new_unique(),
            Pubkey::new_unique(),
            Pubkey::new_unique(),
            Pubkey::new_unique(),
        ]
    }

    #[test]
    fn parses_pool_and_observation() {
        let [v0, v1, m0, m1, o] = keys();
        let pool = parse_pool(&pool_bytes(v0, v1, m0, m1, o, (7, 9))).unwrap();
        assert_eq!(
            (pool.token_0_vault, pool.token_1_mint, pool.observation),
            (v0, m1, o)
        );
        assert_eq!((pool.fees_0, pool.fees_1), (7, 9));
        let obs = parse_observation(&observation_bytes(o, 42, 11, 22, 1_000, 1_010)).unwrap();
        assert_eq!(
            (obs.pool, obs.cumulative_0, obs.cumulative_1, obs.updated_at),
            (o, 11, 22, 1_010)
        );
        // legacy accounts without last_update fall back to the entry timestamp
        assert_eq!(
            parse_observation(&observation_bytes(o, 3, 0, 0, 1_000, 0))
                .unwrap()
                .updated_at,
            1_000
        );
        assert!(parse_pool(&[0u8; 637]).is_err());
    }

    #[test]
    fn same_second_swaps_cannot_move_the_total() {
        let [v0, v1, m0, m1, o] = keys();
        let pool = parse_pool(&pool_bytes(v0, v1, m0, m1, o, (0, 0))).unwrap();
        // honest price: 2 quote per base, cumulative valid at t=1_000
        let honest = 2 * Q32;
        let obs =
            parse_observation(&observation_bytes(o, 0, honest * 1_000, 0, 1_000, 1_000)).unwrap();
        let fair = running_total(&pool, &obs, 1_000_000, 2_000_000, true, 1_060).unwrap();
        assert_eq!(fair, honest * 1_060);
        // a sandwich at t=1_060 swaps first, which makes raydium fold the honest price
        // up to now, then leaves the pool 100x off while we read it
        let obs =
            parse_observation(&observation_bytes(o, 0, honest * 1_060, 0, 1_000, 1_060)).unwrap();
        let pumped = running_total(&pool, &obs, 1_000_000, 200_000_000, true, 1_060).unwrap();
        assert_eq!(pumped, fair);
    }

    #[test]
    fn fdv_from_average_price() {
        // $0.50 a token in USDC, 1B supply -> $500M
        let avg = Q32 / 2;
        let x = ln_fdv(avg, 1_000_000_000_000_000, 6, None).unwrap();
        let fdv = (x as f64 / 1e12).exp();
        assert!((fdv / 5e8 - 1.0).abs() < 1e-9, "{fdv}");
        // 0.004 SOL a token (raw: lamports per raw unit) at $125/SOL -> $500M
        let avg = (0.004f64 * 1e9 / 1e6 * Q32 as f64) as u128;
        let x = ln_fdv(avg, 1_000_000_000_000_000, 9, Some((12_500_000_000, -8))).unwrap();
        let fdv = (x as f64 / 1e12).exp();
        assert!((fdv / 5e8 - 1.0).abs() < 1e-6, "{fdv}");
    }

    #[test]
    fn sol_usd_checks() {
        assert_eq!(
            sol_usd(&price_update(true, 12_500_000_000, 1_000_000, -8, 100), 150).unwrap(),
            (12_500_000_000, -8)
        );
        assert!(sol_usd(&price_update(false, 12_500_000_000, 0, -8, 100), 150).is_err());
        assert!(sol_usd(
            &price_update(true, 12_500_000_000, 0, -8, 100),
            100 + MAX_PRICE_AGE + 1
        )
        .is_err());
        assert!(sol_usd(
            &price_update(true, 12_500_000_000, 500_000_000, -8, 100),
            150
        )
        .is_err());
        assert!(sol_usd(&price_update(true, -1, 0, -8, 100), 150).is_err());
    }
}
