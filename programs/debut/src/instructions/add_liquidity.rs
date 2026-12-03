use anchor_lang::prelude::*;
use anchor_spl::token_interface::{Mint, TokenAccount, TokenInterface};

use crate::errors::DebutError;
use crate::state::*;
use crate::util::*;

#[derive(Accounts)]
pub struct AddLiquidity<'info> {
    #[account(mut)]
    pub provider: Signer<'info>,
    #[account(
        mut,
        seeds = [SEED_MARKET, market.creator.as_ref(), &market.id.to_le_bytes()],
        bump = market.bump,
        has_one = collateral_mint
    )]
    pub market: Box<Account<'info, Market>>,
    #[account(
        mut,
        seeds = [SEED_VAULT, market.key().as_ref()],
        bump = market.vault_bump
    )]
    pub vault: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(
        init,
        payer = provider,
        space = 8 + LpDeposit::INIT_SPACE,
        seeds = [SEED_LP, market.key().as_ref(), &market.deposit_count.to_le_bytes()],
        bump
    )]
    pub deposit: Box<Account<'info, LpDeposit>>,
    pub collateral_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(
        mut,
        token::mint = collateral_mint,
        token::authority = provider,
        token::token_program = token_program
    )]
    pub provider_collateral: Box<InterfaceAccount<'info, TokenAccount>>,
    pub token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,
}

/// Adds `amount` to the pool. The depositor mints the same fraction of the
/// current curve and keeps it, so `k` and `b` scale together and the narrowest
/// allowed curve does not move.
pub fn handler(ctx: Context<AddLiquidity>, amount: u64) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let m = &ctx.accounts.market;
    require!(m.status == MarketStatus::Open, DebutError::NotOpen);
    require!(now < m.trading_end, DebutError::TradingClosed);
    require!(amount > 0, DebutError::ZeroAmount);

    let shares = (amount as u128 * m.total_shares as u128 / m.backing as u128) as u64;
    require!(shares > 0, DebutError::ZeroAmount);
    let minted = m
        .curve()
        .scaled(amount as i128, m.backing as i128)
        .map_err(DebutError::from)?;
    require!(minted.k > 0, DebutError::ZeroAmount);

    pull(
        &ctx.accounts.token_program.to_account_info(),
        &ctx.accounts.provider_collateral,
        &ctx.accounts.vault,
        &ctx.accounts.collateral_mint,
        &ctx.accounts.provider,
        amount,
    )?;

    let market_key = ctx.accounts.market.key();
    let d = &mut ctx.accounts.deposit;
    d.market = market_key;
    d.owner = ctx.accounts.provider.key();
    d.index = ctx.accounts.market.deposit_count;
    d.bump = ctx.bumps.deposit;
    d.amount = amount;
    d.shares = shares;
    d.mu = minted.mu;
    d.sigma = minted.sigma;
    d.k = minted.k;

    let m = &mut ctx.accounts.market;
    m.k = m.k.checked_add(minted.k).ok_or(DebutError::Math)?;
    m.backing = m.backing.checked_add(amount).ok_or(DebutError::Math)?;
    m.total_shares = m.total_shares.checked_add(shares).ok_or(DebutError::Math)?;
    m.deposit_count += 1;

    emit!(LiquidityAdded {
        market: market_key,
        provider: d.owner,
        index: d.index,
        amount,
        shares,
    });
    Ok(())
}

#[event]
pub struct LiquidityAdded {
    pub market: Pubkey,
    pub provider: Pubkey,
    pub index: u64,
    pub amount: u64,
    pub shares: u64,
}
