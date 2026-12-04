use anchor_lang::prelude::*;

pub mod errors;
pub mod instructions;
pub mod oracle;
pub mod state;
pub mod util;

use instructions::*;

declare_id!("2xHEH5W7Gct8cNFKZ9rnfNKSxsRK17r3ZvJe8M1HXFDh");

#[program]
pub mod debut {
    use super::*;

    pub fn create_market(ctx: Context<CreateMarket>, args: CreateMarketArgs) -> Result<()> {
        instructions::create_market::handler(ctx, args)
    }

    pub fn trade(ctx: Context<Trade>, args: TradeArgs) -> Result<()> {
        instructions::trade::handler(ctx, args)
    }

    pub fn undo_trade(ctx: Context<UndoTrade>) -> Result<()> {
        instructions::undo_trade::handler(ctx)
    }

    pub fn add_liquidity(ctx: Context<AddLiquidity>, amount: u64) -> Result<()> {
        instructions::add_liquidity::handler(ctx, amount)
    }

    pub fn set_source(ctx: Context<SetSource>) -> Result<()> {
        instructions::source::set_source(ctx)
    }

    pub fn observe(ctx: Context<Observe>) -> Result<()> {
        instructions::source::observe(ctx)
    }

    pub fn settle(ctx: Context<Resolve>) -> Result<()> {
        instructions::settle::settle(ctx)
    }

    pub fn void(ctx: Context<Resolve>) -> Result<()> {
        instructions::settle::void(ctx)
    }

    pub fn claim_position(ctx: Context<ClaimPosition>) -> Result<()> {
        instructions::claim::claim_position(ctx)
    }

    pub fn claim_lp(ctx: Context<ClaimLp>) -> Result<()> {
        instructions::claim::claim_lp(ctx)
    }
}
