use anchor_lang::prelude::*;
use anchor_spl::token_interface::{Mint, TokenAccount};
use debut_math::{ln_u64, LN10};

use crate::errors::DebutError;
use crate::state::*;

#[derive(Accounts)]
pub struct SetSource<'info> {
    pub creator: Signer<'info>,
    #[account(
        mut,
        seeds = [SEED_MARKET, market.creator.as_ref(), &market.id.to_le_bytes()],
        bump = market.bump,
        has_one = creator
    )]
    pub market: Box<Account<'info, Market>>,
    pub base_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(constraint = base_vault.mint == base_mint.key() @ DebutError::BadSource)]
    pub base_vault: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(constraint = quote_vault.mint == market.collateral_mint @ DebutError::BadSource)]
    pub quote_vault: Box<InterfaceAccount<'info, TokenAccount>>,
}

/// Registers the launch pool's two reserve accounts. The pool usually only
/// exists once the token is live, so this is allowed until observation starts,
/// and it can never change afterwards.
pub fn set_source(ctx: Context<SetSource>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let m = &mut ctx.accounts.market;
    require!(m.status == MarketStatus::Open, DebutError::NotOpen);
    require!(!m.source_set, DebutError::SourceLocked);
    require!(now < m.settle_time - m.window, DebutError::SourceLocked);
    require!(
        ctx.accounts.base_vault.key() != ctx.accounts.quote_vault.key(),
        DebutError::BadSource
    );
    m.source_set = true;
    m.base_mint = ctx.accounts.base_mint.key();
    m.base_vault = ctx.accounts.base_vault.key();
    m.quote_vault = ctx.accounts.quote_vault.key();

    emit!(SourceSet {
        market: m.key(),
        base_mint: m.base_mint,
        base_vault: m.base_vault,
        quote_vault: m.quote_vault,
    });
    Ok(())
}

#[derive(Accounts)]
pub struct Observe<'info> {
    #[account(
        mut,
        seeds = [SEED_MARKET, market.creator.as_ref(), &market.id.to_le_bytes()],
        bump = market.bump,
        has_one = base_mint @ DebutError::BadSource,
        has_one = base_vault @ DebutError::BadSource,
        has_one = quote_vault @ DebutError::BadSource
    )]
    pub market: Box<Account<'info, Market>>,
    pub base_mint: Box<InterfaceAccount<'info, Mint>>,
    pub base_vault: Box<InterfaceAccount<'info, TokenAccount>>,
    pub quote_vault: Box<InterfaceAccount<'info, TokenAccount>>,
}

/// ln(FDV) from the pool's reserves and the token's supply:
/// price = (Q / 10^qd) / (B / 10^bd), FDV = price * S / 10^bd = Q * S / (B * 10^qd)
pub fn ln_fdv(quote: u64, base: u64, supply: u64, quote_decimals: u8) -> Result<i128> {
    require!(quote > 0 && base > 0 && supply > 0, DebutError::EmptyPool);
    let l = |n: u64| ln_u64(n).map_err(|_| error!(DebutError::Math));
    Ok(l(quote)? + l(supply)? - l(base)? - quote_decimals as i128 * LN10)
}

/// Anyone can record a sample during the settlement window.
pub fn observe(ctx: Context<Observe>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let m = &ctx.accounts.market;
    require!(m.status == MarketStatus::Open, DebutError::NotOpen);
    require!(m.source_set, DebutError::BadSource);
    require!(
        now >= m.settle_time - m.window && now <= m.settle_time,
        DebutError::OutsideWindow
    );
    require!(
        m.sample_count == 0 || now >= m.last_observed + m.spacing,
        DebutError::TooSoon
    );
    require!(
        (m.sample_count as usize) < MAX_SAMPLES,
        DebutError::OutsideWindow
    );

    let x = ln_fdv(
        ctx.accounts.quote_vault.amount,
        ctx.accounts.base_vault.amount,
        ctx.accounts.base_mint.supply,
        m.collateral_decimals,
    )?;

    let m = &mut ctx.accounts.market;
    let i = m.sample_count as usize;
    m.samples[i] = x;
    m.sample_count += 1;
    m.last_observed = now;

    emit!(Observed {
        market: m.key(),
        x,
        count: m.sample_count,
    });
    Ok(())
}

#[event]
pub struct SourceSet {
    pub market: Pubkey,
    pub base_mint: Pubkey,
    pub base_vault: Pubkey,
    pub quote_vault: Pubkey,
}

#[event]
pub struct Observed {
    pub market: Pubkey,
    pub x: i128,
    pub count: u16,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fdv_from_reserves() {
        // 1,000,000 USDC against 2,000,000 tokens (6 dp each), 1B supply -> $0.50 * 1B = $500M
        let x = ln_fdv(
            1_000_000_000_000,
            2_000_000_000_000,
            1_000_000_000_000_000,
            6,
        )
        .unwrap();
        let fdv = (x as f64 / 1e12).exp();
        assert!((fdv - 5e8).abs() / 5e8 < 1e-9, "{fdv}");
        assert!(ln_fdv(0, 1, 1, 6).is_err());
    }
}
