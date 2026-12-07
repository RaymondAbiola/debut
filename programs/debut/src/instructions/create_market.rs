use anchor_lang::prelude::*;
use anchor_spl::token_interface::{Mint, TokenAccount, TokenInterface};
use debut_math::k_for_backing;

use crate::errors::DebutError;
use crate::state::*;
use crate::util::*;

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct CreateMarketArgs {
    pub id: u64,
    pub label: [u8; 32],
    pub mu: i128,
    pub sigma: i128,
    pub sigma_floor: i128,
    pub backing: u64,
    pub fee_bps: u16,
    pub trading_end: i64,
    pub settle_time: i64,
    pub window: i64,
    pub spacing: i64,
    pub grace: i64,
    pub min_samples: u16,
}

#[derive(Accounts)]
#[instruction(args: CreateMarketArgs)]
pub struct CreateMarket<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    #[account(
        init,
        payer = creator,
        space = 8 + Market::INIT_SPACE,
        seeds = [SEED_MARKET, creator.key().as_ref(), &args.id.to_le_bytes()],
        bump
    )]
    pub market: Box<Account<'info, Market>>,
    #[account(
        init,
        payer = creator,
        seeds = [SEED_VAULT, market.key().as_ref()],
        bump,
        token::mint = collateral_mint,
        token::authority = market,
        token::token_program = token_program
    )]
    pub vault: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(
        init,
        payer = creator,
        space = 8 + LpDeposit::INIT_SPACE,
        seeds = [SEED_LP, market.key().as_ref(), &0u64.to_le_bytes()],
        bump
    )]
    pub deposit: Box<Account<'info, LpDeposit>>,
    pub collateral_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(
        mut,
        token::mint = collateral_mint,
        token::authority = creator,
        token::token_program = token_program
    )]
    pub creator_collateral: Box<InterfaceAccount<'info, TokenAccount>>,
    pub token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<CreateMarket>, args: CreateMarketArgs) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    // token-2022 extensions (transfer fees, permanent delegate, hooks) could short or drain the vault
    require_keys_eq!(
        *ctx.accounts.collateral_mint.to_account_info().owner,
        anchor_spl::token::ID,
        DebutError::UnsupportedCollateral
    );
    let decimals = ctx.accounts.collateral_mint.decimals;
    require!(decimals <= 12, DebutError::BadParams);
    require!(
        args.sigma_floor >= SIGMA_MIN && args.sigma_floor <= SIGMA_MAX,
        DebutError::BadCurve
    );
    check_curve(args.mu, args.sigma, args.sigma_floor)?;
    require!(args.backing > 0, DebutError::ZeroAmount);
    require!(args.fee_bps <= MAX_FEE_BPS, DebutError::BadParams);
    require!(
        args.min_samples > 0 && args.min_samples as usize <= MAX_SAMPLES,
        DebutError::BadParams
    );
    require!(
        args.spacing > 0 && args.window > 0 && args.grace >= 0,
        DebutError::BadSchedule
    );
    require!(
        // the first observation only sets a checkpoint
        args.window / args.spacing >= args.min_samples as i64,
        DebutError::BadSchedule
    );
    require!(
        now < args.trading_end && args.trading_end <= args.settle_time - args.window,
        DebutError::BadSchedule
    );

    let k = k_for_backing(to_fixed(args.backing, decimals)?, args.sigma_floor)
        .map_err(DebutError::from)?;

    pull(
        &ctx.accounts.token_program.to_account_info(),
        &ctx.accounts.creator_collateral,
        &ctx.accounts.vault,
        &ctx.accounts.collateral_mint,
        &ctx.accounts.creator,
        args.backing,
    )?;

    let market_key = ctx.accounts.market.key();
    let m = &mut ctx.accounts.market;
    m.creator = ctx.accounts.creator.key();
    m.id = args.id;
    m.label = args.label;
    m.bump = ctx.bumps.market;
    m.vault_bump = ctx.bumps.vault;
    m.status = MarketStatus::Open;
    m.collateral_mint = ctx.accounts.collateral_mint.key();
    m.collateral_decimals = decimals;
    m.mu = args.mu;
    m.sigma = args.sigma;
    m.k = k;
    m.sigma_floor = args.sigma_floor;
    m.backing = args.backing;
    m.total_shares = args.backing;
    m.fee_bps = args.fee_bps;
    m.deposit_count = 1;
    m.trading_end = args.trading_end;
    m.settle_time = args.settle_time;
    m.window = args.window;
    m.spacing = args.spacing;
    m.grace = args.grace;
    m.min_samples = args.min_samples;

    // the seed liquidity keeps the opening curve, as in the paper
    let d = &mut ctx.accounts.deposit;
    d.market = market_key;
    d.owner = m.creator;
    d.index = 0;
    d.bump = ctx.bumps.deposit;
    d.amount = args.backing;
    d.shares = args.backing;
    d.mu = args.mu;
    d.sigma = args.sigma;
    d.k = k;

    emit!(MarketCreated {
        market: market_key,
        creator: m.creator,
        label: args.label,
        mu: args.mu,
        sigma: args.sigma,
        k,
        backing: args.backing,
    });
    Ok(())
}

#[event]
pub struct MarketCreated {
    pub market: Pubkey,
    pub creator: Pubkey,
    pub label: [u8; 32],
    pub mu: i128,
    pub sigma: i128,
    pub k: i128,
    pub backing: u64,
}
