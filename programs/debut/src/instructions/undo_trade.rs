use anchor_lang::prelude::*;
use anchor_spl::token_interface::{Mint, TokenAccount, TokenInterface};

use crate::errors::DebutError;
use crate::state::*;
use crate::util::*;

#[derive(Accounts)]
pub struct UndoTrade<'info> {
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
        mut,
        close = trader,
        has_one = market,
        constraint = position.owner == trader.key() @ DebutError::CannotUndo
    )]
    pub position: Box<Account<'info, Position>>,
    pub collateral_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(
        mut,
        token::mint = collateral_mint,
        token::token_program = token_program
    )]
    pub trader_collateral: Box<InterfaceAccount<'info, TokenAccount>>,
    pub token_program: Interface<'info, TokenInterface>,
}

/// Undoes the market's latest trade exactly. Only possible while nothing has
/// touched the curve since, so the pool ends up where it was. The fee stays.
pub fn handler(ctx: Context<UndoTrade>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let m = &ctx.accounts.market;
    let p = &ctx.accounts.position;
    require!(m.status == MarketStatus::Open, DebutError::NotOpen);
    require!(now < m.trading_end, DebutError::TradingClosed);
    require!(
        p.index + 1 == m.trade_count && m.mu == p.g_mu && m.sigma == p.g_sigma && m.k == p.k,
        DebutError::CannotUndo
    );

    pay(
        &ctx.accounts.token_program.to_account_info(),
        &ctx.accounts.vault,
        &ctx.accounts.trader_collateral,
        &ctx.accounts.collateral_mint,
        ctx.accounts.market.to_account_info(),
        &m.creator,
        m.id,
        m.bump,
        p.collateral,
    )?;

    let (f_mu, f_sigma, amount, fee, index) = (p.f_mu, p.f_sigma, p.collateral, p.fee, p.index);
    let m = &mut ctx.accounts.market;
    m.mu = f_mu;
    m.sigma = f_sigma;
    m.trade_count -= 1;
    m.open_collateral -= amount;
    m.retained_fees = m.retained_fees.checked_add(fee).ok_or(DebutError::Math)?;

    emit!(TradeUndone {
        market: m.key(),
        index,
        refunded: amount,
    });
    Ok(())
}

#[event]
pub struct TradeUndone {
    pub market: Pubkey,
    pub index: u64,
    pub refunded: u64,
}
