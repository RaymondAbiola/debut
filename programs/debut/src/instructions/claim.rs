use anchor_lang::prelude::*;
use anchor_spl::token_interface::{Mint, TokenAccount, TokenInterface};
use debut_math::{floor_to_decimals, position_value};

use crate::errors::DebutError;
use crate::state::*;
use crate::util::*;

#[derive(Accounts)]
pub struct ClaimPosition<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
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
    #[account(mut, close = owner, has_one = market, has_one = owner)]
    pub position: Box<Account<'info, Position>>,
    pub collateral_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(
        mut,
        token::mint = collateral_mint,
        token::token_program = token_program
    )]
    pub owner_collateral: Box<InterfaceAccount<'info, TokenAccount>>,
    pub token_program: Interface<'info, TokenInterface>,
}

/// Settled: collateral + g(x*) - f(x*). Void: collateral and fee back.
pub fn claim_position(ctx: Context<ClaimPosition>) -> Result<()> {
    let m = &ctx.accounts.market;
    let p = &ctx.accounts.position;
    let payout = match m.status {
        MarketStatus::Open => return err!(DebutError::NotResolved),
        MarketStatus::Void => p.collateral.checked_add(p.fee).ok_or(DebutError::Math)?,
        MarketStatus::Settled => {
            let value = to_fixed(p.collateral, m.collateral_decimals)?
                + position_value(&p.from_curve(), &p.to_curve(), m.outcome)
                    .map_err(DebutError::from)?;
            units(
                floor_to_decimals(value, m.collateral_decimals as u32).map_err(DebutError::from)?,
            )?
        }
    };

    pay(
        &ctx.accounts.token_program.to_account_info(),
        &ctx.accounts.vault,
        &ctx.accounts.owner_collateral,
        &ctx.accounts.collateral_mint,
        ctx.accounts.market.to_account_info(),
        &m.creator,
        m.id,
        m.bump,
        payout,
    )?;

    let (index, fee, void) = (p.index, p.fee, m.status == MarketStatus::Void);
    let m = &mut ctx.accounts.market;
    if void {
        m.fee_pool = m.fee_pool.saturating_sub(fee);
    }
    emit!(PositionClaimed {
        market: m.key(),
        index,
        payout,
    });
    Ok(())
}

#[derive(Accounts)]
pub struct ClaimLp<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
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
    #[account(mut, close = owner, has_one = market, has_one = owner)]
    pub deposit: Box<Account<'info, LpDeposit>>,
    pub collateral_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(
        mut,
        token::mint = collateral_mint,
        token::token_program = token_program
    )]
    pub owner_collateral: Box<InterfaceAccount<'info, TokenAccount>>,
    pub token_program: Interface<'info, TokenInterface>,
}

fn pro_rata(v: u128, shares: u64, total: u64) -> u128 {
    let (s, t) = (shares as u128, total as u128);
    v / t * s + v % t * s / t
}

/// Settled: the curve slice this deposit minted, evaluated at x*, plus its
/// share of what the pool holds (b - F(x*)) and of the fees. Void: the deposit back.
pub fn claim_lp(ctx: Context<ClaimLp>) -> Result<()> {
    let m = &ctx.accounts.market;
    let d = &ctx.accounts.deposit;
    let payout = match m.status {
        MarketStatus::Open => return err!(DebutError::NotResolved),
        MarketStatus::Void => d
            .amount
            .checked_add(pro_rata(m.retained_fees as u128, d.shares, m.total_shares) as u64)
            .ok_or(DebutError::Math)?,
        MarketStatus::Settled => {
            let dec = m.collateral_decimals;
            let minted = d.minted().eval(m.outcome).map_err(DebutError::from)?;
            let pool =
                to_fixed(m.backing, dec)? - m.curve().eval(m.outcome).map_err(DebutError::from)?;
            let share = pro_rata(pool.max(0) as u128, d.shares, m.total_shares) as i128;
            let value =
                units(floor_to_decimals(minted + share, dec as u32).map_err(DebutError::from)?)?;
            let fees = pro_rata(m.fee_pool as u128, d.shares, m.total_shares) as u64;
            value.checked_add(fees).ok_or(DebutError::Math)?
        }
    };

    pay(
        &ctx.accounts.token_program.to_account_info(),
        &ctx.accounts.vault,
        &ctx.accounts.owner_collateral,
        &ctx.accounts.collateral_mint,
        ctx.accounts.market.to_account_info(),
        &m.creator,
        m.id,
        m.bump,
        payout,
    )?;

    emit!(LpClaimed {
        market: m.key(),
        index: d.index,
        payout,
    });
    Ok(())
}

#[event]
pub struct PositionClaimed {
    pub market: Pubkey,
    pub index: u64,
    pub payout: u64,
}

#[event]
pub struct LpClaimed {
    pub market: Pubkey,
    pub index: u64,
    pub payout: u64,
}

#[cfg(test)]
mod tests {
    use super::pro_rata;

    #[test]
    fn pro_rata_is_exact_floor_without_overflow() {
        assert_eq!(pro_rata(1_000, 1, 3), 333);
        assert_eq!(pro_rata(10, 3, 3), 10);
        let big = u128::MAX / 4;
        assert_eq!(pro_rata(big, u64::MAX, u64::MAX), big);
        assert_eq!(pro_rata(big, 1, 2), big / 2);
    }
}
