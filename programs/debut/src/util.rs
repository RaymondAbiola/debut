use anchor_lang::prelude::*;
use anchor_spl::token_interface::{self, Mint, TokenAccount, TransferChecked};
use debut_math::SCALE;

use crate::errors::DebutError;

// x is ln(FDV in USD): roughly $10k to $100T
pub const MU_MIN: i128 = 9 * SCALE;
pub const MU_MAX: i128 = 32 * SCALE;
pub const SIGMA_MIN: i128 = SCALE / 100;
pub const SIGMA_MAX: i128 = 10 * SCALE;
pub const MAX_FEE_BPS: u16 = 1_000;

pub fn check_curve(mu: i128, sigma: i128, floor: i128) -> Result<()> {
    require!((MU_MIN..=MU_MAX).contains(&mu), DebutError::BadCurve);
    require!(sigma >= floor && sigma <= SIGMA_MAX, DebutError::BadCurve);
    Ok(())
}

/// 12-decimal fixed point from token units.
pub fn to_fixed(units: u64, decimals: u8) -> Result<i128> {
    require!(decimals <= 12, DebutError::BadParams);
    (units as i128)
        .checked_mul(10i128.pow(12 - decimals as u32))
        .ok_or_else(|| error!(DebutError::Math))
}

pub fn units(v: i128) -> Result<u64> {
    u64::try_from(v.max(0)).map_err(|_| error!(DebutError::Math))
}

pub fn pull<'info>(
    token_program: &AccountInfo<'info>,
    from: &InterfaceAccount<'info, TokenAccount>,
    to: &InterfaceAccount<'info, TokenAccount>,
    mint: &InterfaceAccount<'info, Mint>,
    authority: &Signer<'info>,
    amount: u64,
) -> Result<()> {
    if amount == 0 {
        return Ok(());
    }
    let accounts = TransferChecked {
        from: from.to_account_info(),
        mint: mint.to_account_info(),
        to: to.to_account_info(),
        authority: authority.to_account_info(),
    };
    token_interface::transfer_checked(
        CpiContext::new(token_program.key(), accounts),
        amount,
        mint.decimals,
    )
}

#[allow(clippy::too_many_arguments)]
pub fn pay<'info>(
    token_program: &AccountInfo<'info>,
    vault: &InterfaceAccount<'info, TokenAccount>,
    to: &InterfaceAccount<'info, TokenAccount>,
    mint: &InterfaceAccount<'info, Mint>,
    market: AccountInfo<'info>,
    creator: &Pubkey,
    id: u64,
    bump: u8,
    amount: u64,
) -> Result<()> {
    if amount == 0 {
        return Ok(());
    }
    let id = id.to_le_bytes();
    let seeds: &[&[u8]] = &[crate::state::SEED_MARKET, creator.as_ref(), &id, &[bump]];
    let accounts = TransferChecked {
        from: vault.to_account_info(),
        mint: mint.to_account_info(),
        to: to.to_account_info(),
        authority: market,
    };
    token_interface::transfer_checked(
        CpiContext::new(token_program.key(), accounts).with_signer(&[seeds]),
        amount,
        mint.decimals,
    )
}
