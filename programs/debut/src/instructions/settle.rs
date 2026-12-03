use anchor_lang::prelude::*;

use crate::errors::DebutError;
use crate::state::*;

#[derive(Accounts)]
pub struct Resolve<'info> {
    #[account(
        mut,
        seeds = [SEED_MARKET, market.creator.as_ref(), &market.id.to_le_bytes()],
        bump = market.bump
    )]
    pub market: Box<Account<'info, Market>>,
}

pub fn median(samples: &[i128]) -> i128 {
    let mut s = samples.to_vec();
    s.sort_unstable();
    let n = s.len();
    if n % 2 == 1 {
        s[n / 2]
    } else {
        (s[n / 2 - 1] + s[n / 2]) / 2
    }
}

/// Anyone can settle once the window has closed with enough samples.
pub fn settle(ctx: Context<Resolve>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let m = &mut ctx.accounts.market;
    require!(m.status == MarketStatus::Open, DebutError::NotOpen);
    require!(now > m.settle_time, DebutError::TooEarly);
    require!(
        m.sample_count >= m.min_samples,
        DebutError::NotEnoughSamples
    );

    m.outcome = median(&m.samples[..m.sample_count as usize]);
    m.status = MarketStatus::Settled;

    emit!(MarketSettled {
        market: m.key(),
        outcome: m.outcome,
        samples: m.sample_count,
    });
    Ok(())
}

/// If the token never launched or nobody observed it, anyone can void the
/// market after the grace period and everyone gets their money back.
pub fn void(ctx: Context<Resolve>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let m = &mut ctx.accounts.market;
    require!(m.status == MarketStatus::Open, DebutError::NotOpen);
    require!(now > m.settle_time + m.grace, DebutError::TooEarly);
    require!(m.sample_count < m.min_samples, DebutError::CanSettle);

    m.status = MarketStatus::Void;
    emit!(MarketVoided {
        market: m.key(),
        samples: m.sample_count,
    });
    Ok(())
}

#[event]
pub struct MarketSettled {
    pub market: Pubkey,
    pub outcome: i128,
    pub samples: u16,
}

#[event]
pub struct MarketVoided {
    pub market: Pubkey,
    pub samples: u16,
}

#[cfg(test)]
mod tests {
    use super::median;

    #[test]
    fn median_odd_even_and_outliers() {
        assert_eq!(median(&[5]), 5);
        assert_eq!(median(&[3, 1, 2]), 2);
        assert_eq!(median(&[4, 1, 3, 2]), 2);
        // one wild sample can't move it
        assert_eq!(median(&[10, 11, 12, 1_000_000, 13]), 12);
    }
}
