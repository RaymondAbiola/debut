use anchor_lang::prelude::*;
use anchor_spl::token_interface::{Mint, TokenAccount};

use crate::errors::DebutError;
use crate::oracle::*;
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
    /// CHECK: owner and layout are checked against Raydium CPMM below
    pub pool_state: UncheckedAccount<'info>,
    pub base_mint: Box<InterfaceAccount<'info, Mint>>,
}

/// Registers the token's Raydium CPMM launch pool. The pool usually only exists
/// once the token is live, so this is allowed until observation starts, and it
/// can never change afterwards. The other side must be USDC or SOL.
pub fn set_source(ctx: Context<SetSource>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let m = &ctx.accounts.market;
    require!(m.status == MarketStatus::Open, DebutError::NotOpen);
    require!(!m.source_set, DebutError::SourceLocked);
    require!(now < m.settle_time - m.window, DebutError::SourceLocked);

    let info = ctx.accounts.pool_state.to_account_info();
    require!(is_raydium_cpmm(info.owner), DebutError::BadPool);
    let pool = parse_pool(&info.try_borrow_data()?)?;
    let base = ctx.accounts.base_mint.key();
    let (base_is_token0, quote_mint, quote_decimals) = if pool.token_0_mint == base {
        (true, pool.token_1_mint, pool.mint_1_decimals)
    } else if pool.token_1_mint == base {
        (false, pool.token_0_mint, pool.mint_0_decimals)
    } else {
        return err!(DebutError::BadSource);
    };
    let quote = if quote_mint == m.collateral_mint {
        QuoteKind::Usd
    } else if quote_mint == WSOL {
        QuoteKind::Sol
    } else {
        return err!(DebutError::BadSource);
    };

    let m = &mut ctx.accounts.market;
    m.source_set = true;
    m.base_mint = base;
    m.pool = ctx.accounts.pool_state.key();
    m.observation = pool.observation;
    m.base_is_token0 = base_is_token0;
    m.quote = quote;
    m.quote_decimals = quote_decimals;

    emit!(SourceSet {
        market: m.key(),
        base_mint: base,
        pool: m.pool,
        quote_sol: quote == QuoteKind::Sol,
    });
    Ok(())
}

#[derive(Accounts)]
pub struct Observe<'info> {
    #[account(
        mut,
        seeds = [SEED_MARKET, market.creator.as_ref(), &market.id.to_le_bytes()],
        bump = market.bump,
        has_one = base_mint @ DebutError::BadSource
    )]
    pub market: Box<Account<'info, Market>>,
    /// CHECK: must be the registered pool, re-parsed below
    #[account(address = market.pool @ DebutError::BadSource)]
    pub pool_state: UncheckedAccount<'info>,
    /// CHECK: must be the pool's observation account, re-parsed below
    #[account(address = market.observation @ DebutError::BadSource)]
    pub observation_state: UncheckedAccount<'info>,
    pub token_0_vault: Box<InterfaceAccount<'info, TokenAccount>>,
    pub token_1_vault: Box<InterfaceAccount<'info, TokenAccount>>,
    pub base_mint: Box<InterfaceAccount<'info, Mint>>,
    /// CHECK: Pyth SOL/USD price update, only for SOL-quoted pools
    pub sol_usd: Option<UncheckedAccount<'info>>,
}

/// Anyone can checkpoint the pool during the settlement window. Each sample is
/// the pool's time-weighted price since the previous checkpoint, as ln(FDV).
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
        m.last_observed == 0 || now >= m.last_observed + m.spacing,
        DebutError::TooSoon
    );
    require!(
        (m.sample_count as usize) < MAX_SAMPLES,
        DebutError::OutsideWindow
    );

    let pool_info = ctx.accounts.pool_state.to_account_info();
    let obs_info = ctx.accounts.observation_state.to_account_info();
    require!(
        is_raydium_cpmm(pool_info.owner) && obs_info.owner == pool_info.owner,
        DebutError::BadPool
    );
    let pool = parse_pool(&pool_info.try_borrow_data()?)?;
    let obs = parse_observation(&obs_info.try_borrow_data()?)?;
    require!(obs.pool == m.pool, DebutError::BadPool);
    require!(
        ctx.accounts.token_0_vault.key() == pool.token_0_vault
            && ctx.accounts.token_1_vault.key() == pool.token_1_vault,
        DebutError::BadSource
    );

    let total = running_total(
        &pool,
        &obs,
        ctx.accounts.token_0_vault.amount,
        ctx.accounts.token_1_vault.amount,
        m.base_is_token0,
        now,
    )?;

    if m.last_observed == 0 {
        let m = &mut ctx.accounts.market;
        m.checkpoint_total = total;
        m.last_observed = now;
        emit!(Checkpointed {
            market: m.key(),
            at: now
        });
        return Ok(());
    }

    let elapsed = (now - m.last_observed) as u128;
    let avg = total.wrapping_sub(m.checkpoint_total) / elapsed;
    let sol = match m.quote {
        QuoteKind::Usd => None,
        QuoteKind::Sol => {
            let acc = ctx.accounts.sol_usd.as_ref().ok_or(DebutError::BadOracle)?;
            let info = acc.to_account_info();
            require!(*info.owner == PYTH_RECEIVER, DebutError::BadOracle);
            let p = sol_usd(&info.try_borrow_data()?, now)?;
            Some(p)
        }
    };
    let x = ln_fdv(avg, ctx.accounts.base_mint.supply, m.quote_decimals, sol)?;

    let m = &mut ctx.accounts.market;
    let i = m.sample_count as usize;
    m.samples[i] = x;
    m.sample_count += 1;
    m.checkpoint_total = total;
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
    pub pool: Pubkey,
    pub quote_sol: bool,
}

#[event]
pub struct Checkpointed {
    pub market: Pubkey,
    pub at: i64,
}

#[event]
pub struct Observed {
    pub market: Pubkey,
    pub x: i128,
    pub count: u16,
}
