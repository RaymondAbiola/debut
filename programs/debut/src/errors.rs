use anchor_lang::prelude::*;
use debut_math::{CheckError, MathError};

#[error_code]
pub enum DebutError {
    #[msg("math overflow or out of domain")]
    Math,
    #[msg("curve parameters are out of range")]
    BadCurve,
    #[msg("market parameters are out of range")]
    BadParams,
    #[msg("schedule is inconsistent or already past")]
    BadSchedule,
    #[msg("market is not open")]
    NotOpen,
    #[msg("trading has closed")]
    TradingClosed,
    #[msg("trade does not move the curve")]
    NoMove,
    #[msg("claimed minimum is on the wrong side of the current mean")]
    WrongSide,
    #[msg("claimed point does not bracket the minimum")]
    NotMinimum,
    #[msg("collateral is above the caller's limit")]
    CollateralAboveLimit,
    #[msg("amount must be positive")]
    ZeroAmount,
    #[msg("only the latest untouched trade can be undone")]
    CannotUndo,
    #[msg("price source accounts do not match")]
    BadSource,
    #[msg("not a readable Raydium CPMM pool or observation")]
    BadPool,
    #[msg("SOL/USD price is missing, unverified or too uncertain")]
    BadOracle,
    #[msg("SOL/USD price is too old")]
    StaleOracle,
    #[msg("price source can no longer be set")]
    SourceLocked,
    #[msg("pool has no reserves")]
    EmptyPool,
    #[msg("outside the observation window")]
    OutsideWindow,
    #[msg("observations are too close together")]
    TooSoon,
    #[msg("too early")]
    TooEarly,
    #[msg("not enough observations to settle")]
    NotEnoughSamples,
    #[msg("market has enough observations and must be settled instead")]
    CanSettle,
    #[msg("market has not been settled or voided yet")]
    NotResolved,
    #[msg("collateral must be a classic SPL token mint")]
    UnsupportedCollateral,
}

impl From<MathError> for DebutError {
    fn from(_: MathError) -> Self {
        DebutError::Math
    }
}

impl From<CheckError> for DebutError {
    fn from(e: CheckError) -> Self {
        match e {
            CheckError::Math(_) => DebutError::Math,
            CheckError::NormMismatch => DebutError::BadCurve,
            CheckError::NoMove => DebutError::NoMove,
            CheckError::WrongSide => DebutError::WrongSide,
            CheckError::NotMinimum => DebutError::NotMinimum,
        }
    }
}
