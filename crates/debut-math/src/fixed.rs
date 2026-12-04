/// One unit in 12-decimal fixed point.
pub const SCALE: i128 = 1_000_000_000_000;

// exp and ln run internally at 18 decimals and round back to 12
const S18: i128 = 1_000_000_000_000_000_000;
const UP: i128 = S18 / SCALE;
const LN2_18: i128 = 693_147_180_559_945_309;

pub const LN2: i128 = 693_147_180_560;
pub const LN10: i128 = 2_302_585_092_994;
pub const SQRT_PI: i128 = 1_772_453_850_906;
pub const SQRT_E: i128 = 1_648_721_270_700;

/// Below this exponent exp() is under one unit and returns 0.
pub const EXP_MIN: i128 = -29 * SCALE;
/// Above this exponent exp() could overflow i128.
pub const EXP_MAX: i128 = 40 * SCALE;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MathError {
    Overflow,
    DivByZero,
    Domain,
}

pub type MathResult<T> = Result<T, MathError>;

pub fn mul(a: i128, b: i128) -> MathResult<i128> {
    a.checked_mul(b)
        .map(|p| p / SCALE)
        .ok_or(MathError::Overflow)
}

pub fn div(a: i128, b: i128) -> MathResult<i128> {
    if b == 0 {
        return Err(MathError::DivByZero);
    }
    a.checked_mul(SCALE)
        .map(|n| n / b)
        .ok_or(MathError::Overflow)
}

/// Rounds a 12-decimal value up to the nearest multiple of `10^(12 - decimals)`.
pub fn ceil_to_decimals(v: i128, decimals: u32) -> MathResult<i128> {
    if decimals > 12 {
        return Err(MathError::Domain);
    }
    let step = 10i128.pow(12 - decimals);
    let q = v.div_euclid(step);
    let r = v.rem_euclid(step);
    Ok(if r == 0 { q } else { q + 1 })
}

/// Rounds a 12-decimal value down to token units with `decimals` places.
pub fn floor_to_decimals(v: i128, decimals: u32) -> MathResult<i128> {
    if decimals > 12 {
        return Err(MathError::Domain);
    }
    Ok(v.div_euclid(10i128.pow(12 - decimals)))
}

fn isqrt(n: u128) -> u128 {
    if n < 2 {
        return n;
    }
    let mut x = 1u128 << ((128 - n.leading_zeros()).div_ceil(2));
    loop {
        let y = (x + n / x) / 2;
        if y >= x {
            return x;
        }
        x = y;
    }
}

pub fn sqrt(x: i128) -> MathResult<i128> {
    if x < 0 {
        return Err(MathError::Domain);
    }
    let n = x.checked_mul(SCALE).ok_or(MathError::Overflow)?;
    Ok(isqrt(n as u128) as i128)
}

fn round_div(a: i128, b: i128) -> i128 {
    let q = a / b;
    let r = a % b;
    if 2 * r.abs() >= b.abs() {
        q + a.signum() * b.signum()
    } else {
        q
    }
}

pub fn exp(x: i128) -> MathResult<i128> {
    if x < EXP_MIN {
        return Ok(0);
    }
    if x > EXP_MAX {
        return Err(MathError::Overflow);
    }
    let x18 = x * UP;
    let n = round_div(x18, LN2_18);
    let r = x18 - n * LN2_18;

    let mut sum = S18;
    let mut term = S18;
    let mut i = 1i128;
    while term != 0 && i < 40 {
        term = term * r / S18 / i;
        sum += term;
        i += 1;
    }

    let v = if n >= 0 {
        sum.checked_shl(n as u32)
            .filter(|s| s >> n == sum)
            .ok_or(MathError::Overflow)?
    } else if n <= -127 {
        0
    } else {
        let sh = (-n) as u32;
        (sum + (1i128 << (sh - 1))) >> sh
    };
    Ok(round_div(v, UP))
}

fn ln18(x18: i128) -> MathResult<i128> {
    if x18 <= 0 {
        return Err(MathError::Domain);
    }
    // normalize to m in [1, 2)
    let mut k: i128 = 0;
    let mut m = x18;
    while m >= 2 * S18 {
        m >>= 1;
        k += 1;
    }
    while m < S18 {
        m <<= 1;
        k -= 1;
    }
    let y = (m - S18) * S18 / (m + S18);
    let y2 = y * y / S18;
    let mut pow = y;
    let mut sum = 0i128;
    let mut j = 1i128;
    while pow != 0 && j < 80 {
        sum += pow / j;
        pow = pow * y2 / S18;
        j += 2;
    }
    Ok(k * LN2_18 + 2 * sum)
}

pub fn ln(x: i128) -> MathResult<i128> {
    let x18 = x.checked_mul(UP).ok_or(MathError::Overflow)?;
    Ok(round_div(ln18(x18)?, UP))
}

/// Natural log of a plain integer such as a token balance.
pub fn ln_u64(n: u64) -> MathResult<i128> {
    if n == 0 {
        return Err(MathError::Domain);
    }
    Ok(round_div(ln18(n as i128 * S18)?, UP))
}

/// Natural log of a wide integer, such as a Q32 price.
pub fn ln_u128(n: u128) -> MathResult<i128> {
    if n <= u64::MAX as u128 {
        return ln_u64(n as u64);
    }
    let shift = 64 - n.leading_zeros();
    Ok(ln_u64((n >> shift) as u64)? + shift as i128 * LN2)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn to_f(v: i128) -> f64 {
        v as f64 / SCALE as f64
    }
    fn from_f(v: f64) -> i128 {
        (v * SCALE as f64).round() as i128
    }

    #[test]
    fn exp_matches_f64() {
        let mut x = -28.0;
        while x < 39.9 {
            let got = to_f(exp(from_f(x)).unwrap());
            let want = x.exp();
            let tol = want * 2e-12 + 2e-12;
            assert!((got - want).abs() <= tol, "exp({x}) = {got}, want {want}");
            x += 0.137;
        }
    }

    #[test]
    fn exp_edges() {
        assert_eq!(exp(0).unwrap(), SCALE);
        assert_eq!(exp(EXP_MIN - 1).unwrap(), 0);
        assert!(exp(EXP_MAX + 1).is_err());
        assert!(exp(EXP_MAX).is_ok());
    }

    #[test]
    fn ln_matches_f64() {
        for &v in &[
            1e-9,
            0.001,
            0.5,
            1.0,
            1.5,
            2.0,
            std::f64::consts::E,
            10.0,
            12345.678,
            3.3e10,
        ] {
            let got = to_f(ln(from_f(v)).unwrap());
            let want = v.ln();
            assert!(
                (got - want).abs() < 2e-12 + v.ln().abs() * 1e-12,
                "ln({v}) = {got}, want {want}"
            );
        }
        assert!(ln(0).is_err());
        assert!(ln(-5).is_err());
    }

    #[test]
    fn ln_of_integers() {
        for &n in &[1u64, 2, 10, 999_999, 1_000_000_000, u64::MAX] {
            let got = to_f(ln_u64(n).unwrap());
            let want = (n as f64).ln();
            assert!((got - want).abs() < 1e-11, "ln({n}) = {got}, want {want}");
        }
        assert_eq!(ln_u64(10).unwrap(), LN10);
    }

    #[test]
    fn ln_of_wide_integers() {
        for &n in &[
            3u128,
            u64::MAX as u128 + 1,
            1u128 << 90,
            123_456_789u128 << 70,
            u128::MAX,
        ] {
            let got = to_f(ln_u128(n).unwrap());
            let want = (n as f64).ln();
            assert!((got - want).abs() < 1e-10, "ln({n}) = {got}, want {want}");
        }
        assert!(ln_u128(0).is_err());
    }

    #[test]
    fn exp_ln_round_trip() {
        for &v in &[0.01, 0.7, 1.0, 3.0, 25.5, 1e6] {
            let x = from_f(v);
            let back = exp(ln(x).unwrap()).unwrap();
            assert!(
                (back - x).abs() <= x / 100_000_000_000 + 2,
                "round trip {v}"
            );
        }
    }

    #[test]
    fn sqrt_is_floor() {
        for &v in &[0.0, 1e-12, 0.25, 2.0, 3.25, 1e9] {
            let s = sqrt(from_f(v)).unwrap();
            let x = from_f(v);
            assert!(
                s * s <= x * SCALE && (s + 1) * (s + 1) > x * SCALE,
                "sqrt({v})"
            );
        }
        assert_eq!(sqrt(4 * SCALE).unwrap(), 2 * SCALE);
        assert!(sqrt(-1).is_err());
    }

    #[test]
    fn constants() {
        assert!((to_f(sqrt(from_f(std::f64::consts::PI)).unwrap()) - to_f(SQRT_PI)).abs() < 2e-12);
        assert!((to_f(exp(SCALE / 2).unwrap()) - to_f(SQRT_E)).abs() < 2e-12);
        assert!((to_f(LN2) - std::f64::consts::LN_2).abs() < 1e-12);
    }

    #[test]
    fn rounding_helpers() {
        assert_eq!(ceil_to_decimals(1_000_001, 6).unwrap(), 2);
        assert_eq!(ceil_to_decimals(2_000_000, 6).unwrap(), 2);
        assert_eq!(floor_to_decimals(1_999_999, 6).unwrap(), 1);
        assert_eq!(floor_to_decimals(-1, 6).unwrap(), -1);
    }
}
