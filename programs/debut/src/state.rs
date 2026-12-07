use anchor_lang::prelude::*;
use debut_math::Curve;

pub const MAX_SAMPLES: usize = 64;

pub const SEED_MARKET: &[u8] = b"market";
pub const SEED_VAULT: &[u8] = b"vault";
pub const SEED_POSITION: &[u8] = b"position";
pub const SEED_LP: &[u8] = b"lp";

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum MarketStatus {
    Open,
    Settled,
    Void,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum QuoteKind {
    /// quoted in the market's collateral (USDC)
    Usd,
    /// quoted in wrapped SOL, converted with Pyth SOL/USD
    Sol,
}

#[account]
#[derive(InitSpace)]
pub struct Market {
    pub creator: Pubkey,
    pub id: u64,
    pub label: [u8; 32],
    pub bump: u8,
    pub vault_bump: u8,
    pub status: MarketStatus,

    pub collateral_mint: Pubkey,
    pub collateral_decimals: u8,

    // current curve, 12-decimal fixed point over x = ln(FDV in USD)
    pub mu: i128,
    pub sigma: i128,
    pub k: i128,
    pub sigma_floor: i128,

    pub backing: u64,
    pub total_shares: u64,
    pub fee_bps: u16,
    pub fee_pool: u64,
    pub open_collateral: u64,
    /// fees kept from undone trades; nobody can claim them back, so a void pays them to LPs
    pub retained_fees: u64,
    pub trade_count: u64,
    pub deposit_count: u64,

    pub trading_end: i64,
    pub settle_time: i64,
    pub window: i64,
    pub spacing: i64,
    pub grace: i64,
    pub min_samples: u16,

    // settlement source: a Raydium CPMM launch pool
    pub source_set: bool,
    pub base_mint: Pubkey,
    pub pool: Pubkey,
    pub observation: Pubkey,
    pub base_is_token0: bool,
    pub quote: QuoteKind,
    pub quote_decimals: u8,
    /// running price total at the last checkpoint (wrapping, Q32 per second)
    pub checkpoint_total: u128,
    /// time of the last checkpoint, 0 before the first
    pub last_observed: i64,
    pub sample_count: u16,
    pub samples: [i128; MAX_SAMPLES],

    pub outcome: i128,
}

impl Market {
    pub fn curve(&self) -> Curve {
        Curve::new(self.mu, self.sigma, self.k)
    }
}

#[account]
#[derive(InitSpace)]
pub struct Position {
    pub market: Pubkey,
    pub owner: Pubkey,
    pub index: u64,
    pub bump: u8,
    pub f_mu: i128,
    pub f_sigma: i128,
    pub g_mu: i128,
    pub g_sigma: i128,
    pub k: i128,
    pub collateral: u64,
    pub fee: u64,
}

impl Position {
    pub fn from_curve(&self) -> Curve {
        Curve::new(self.f_mu, self.f_sigma, self.k)
    }
    pub fn to_curve(&self) -> Curve {
        Curve::new(self.g_mu, self.g_sigma, self.k)
    }
}

#[account]
#[derive(InitSpace)]
pub struct LpDeposit {
    pub market: Pubkey,
    pub owner: Pubkey,
    pub index: u64,
    pub bump: u8,
    pub amount: u64,
    pub shares: u64,
    // the slice of the curve this deposit minted and keeps
    pub mu: i128,
    pub sigma: i128,
    pub k: i128,
}

impl LpDeposit {
    pub fn minted(&self) -> Curve {
        Curve::new(self.mu, self.sigma, self.k)
    }
}
