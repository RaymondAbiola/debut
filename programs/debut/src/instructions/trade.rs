use anchor_lang::prelude::*;
use anchor_spl::token_interface::{Mint, TokenAccount, TokenInterface};
use debut_math::{ceil_to_decimals, collateral, Curve};

use crate::errors::DebutError;
use crate::state::*;
use crate::util::*;

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct TradeArgs {
    pub mu: i128,
    pub sigma: i128,
    /// client-found minimum of g - f, re-checked on chain
    pub x_hat: i128,
    pub max_collateral: u64,
}

#[derive(Accounts)]
pub struct Trade<'info> {
    #[account(mut)]
    pub trader: Signer<'info>,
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
        payer = trader,
        space = 8 + Position::INIT_SPACE,
        seeds = [SEED_POSITION, market.key().as_ref(), &market.trade_count.to_le_bytes()],
        bump
    )]
    pub position: Box<Account<'info, Position>>,
    pub collateral_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(
        mut,
        token::mint = collateral_mint,
        token::authority = trader,
        token::token_program = token_program
    )]
    pub trader_collateral: Box<InterfaceAccount<'info, TokenAccount>>,
    pub token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<Trade>, args: TradeArgs) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let m = &ctx.accounts.market;
    require!(m.status == MarketStatus::Open, DebutError::NotOpen);
    require!(now < m.trading_end, DebutError::TradingClosed);
    check_curve(args.mu, args.sigma, m.sigma_floor)?;

    let f = m.curve();
    let g = Curve::new(args.mu, args.sigma, m.k);
    let need = collateral(&f, &g, args.x_hat).map_err(DebutError::from)?;
    let amount =
        units(ceil_to_decimals(need, m.collateral_decimals as u32).map_err(DebutError::from)?)?;
    require!(
        amount <= args.max_collateral,
        DebutError::CollateralAboveLimit
    );
    let fee = (amount as u128 * m.fee_bps as u128).div_ceil(10_000) as u64;

    pull(
        &ctx.accounts.token_program.to_account_info(),
        &ctx.accounts.trader_collateral,
        &ctx.accounts.vault,
        &ctx.accounts.collateral_mint,
        &ctx.accounts.trader,
        amount.checked_add(fee).ok_or(DebutError::Math)?,
    )?;

    let market_key = ctx.accounts.market.key();
    let p = &mut ctx.accounts.position;
    p.market = market_key;
    p.owner = ctx.accounts.trader.key();
    p.index = ctx.accounts.market.trade_count;
    p.bump = ctx.bumps.position;
    p.f_mu = f.mu;
    p.f_sigma = f.sigma;
    p.g_mu = g.mu;
    p.g_sigma = g.sigma;
    p.k = g.k;
    p.collateral = amount;
    p.fee = fee;

    let m = &mut ctx.accounts.market;
    m.mu = g.mu;
    m.sigma = g.sigma;
    m.trade_count += 1;
    m.open_collateral = m
        .open_collateral
        .checked_add(amount)
        .ok_or(DebutError::Math)?;
    m.fee_pool = m.fee_pool.checked_add(fee).ok_or(DebutError::Math)?;

    emit!(Traded {
        market: market_key,
        trader: p.owner,
        index: p.index,
        mu: g.mu,
        sigma: g.sigma,
        collateral: amount,
        fee,
    });
    Ok(())
}

#[event]
pub struct Traded {
    pub market: Pubkey,
    pub trader: Pubkey,
    pub index: u64,
    pub mu: i128,
    pub sigma: i128,
    pub collateral: u64,
    pub fee: u64,
}
