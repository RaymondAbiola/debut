use crate::fixed::*;

/// A Normal-shaped curve `A * exp(-(x - mu)^2 / (2 sigma^2))` with L2 norm `k`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Curve {
    pub mu: i128,
    pub sigma: i128,
    pub k: i128,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CheckError {
    Math(MathError),
    NormMismatch,
    NoMove,
    WrongSide,
    NotMinimum,
}

impl From<MathError> for CheckError {
    fn from(e: MathError) -> Self {
        CheckError::Math(e)
    }
}

/// Narrowest curve a pool with norm `k` and backing `b` can pay out on.
pub fn sigma_min(k: i128, b: i128) -> MathResult<i128> {
    let r = div(k, b)?;
    div(mul(r, r)?, SQRT_PI)
}

/// Norm that makes `sigma_floor` exactly the narrowest allowed curve for backing `b`.
pub fn k_for_backing(b: i128, sigma_floor: i128) -> MathResult<i128> {
    mul(b, sqrt(mul(SQRT_PI, sigma_floor)?)?)
}

impl Curve {
    pub fn new(mu: i128, sigma: i128, k: i128) -> Self {
        Curve { mu, sigma, k }
    }

    /// Peak height, `k / sqrt(sigma * sqrt(pi))`.
    pub fn amplitude(&self) -> MathResult<i128> {
        if self.sigma <= 0 || self.k < 0 {
            return Err(MathError::Domain);
        }
        div(self.k, sqrt(mul(self.sigma, SQRT_PI)?)?)
    }

    fn kernel(&self, x: i128) -> MathResult<(i128, i128)> {
        let t = div(x - self.mu, self.sigma)?;
        let e = exp(-(mul(t, t)? / 2))?;
        Ok((t, e))
    }

    pub fn eval_with(&self, a: i128, x: i128) -> MathResult<i128> {
        let (_, e) = self.kernel(x)?;
        mul(a, e)
    }

    pub fn eval(&self, x: i128) -> MathResult<i128> {
        self.eval_with(self.amplitude()?, x)
    }

    pub fn slope_with(&self, a: i128, x: i128) -> MathResult<i128> {
        let (t, e) = self.kernel(x)?;
        let v = mul(a, e)?;
        Ok(-mul(v, div(t, self.sigma)?)?)
    }

    /// The same curve scaled by `num / den` (used when liquidity is added).
    pub fn scaled(&self, num: i128, den: i128) -> MathResult<Curve> {
        if den == 0 {
            return Err(MathError::DivByZero);
        }
        let k = self.k.checked_mul(num).ok_or(MathError::Overflow)? / den;
        Ok(Curve { k, ..*self })
    }
}

/// Collateral for moving the market from `f` to `g`, given the client's claimed
/// minimum `x_hat` of `g - f`. Errors unless `x_hat` provably brackets the global
/// minimum, and the result can only overstate the true worst case.
pub fn collateral(f: &Curve, g: &Curve, x_hat: i128) -> Result<i128, CheckError> {
    if f.k != g.k {
        return Err(CheckError::NormMismatch);
    }
    if f.mu == g.mu && f.sigma == g.sigma {
        return Err(CheckError::NoMove);
    }
    // the only local minimum on the far side of f's mean is the global one
    if (g.mu > f.mu && x_hat >= f.mu) || (g.mu < f.mu && x_hat <= f.mu) {
        return Err(CheckError::WrongSide);
    }

    let af = f.amplitude()?;
    let ag = g.amplitude()?;
    let delta = f.sigma.min(g.sigma) / 1_000_000;
    if delta == 0 {
        return Err(CheckError::Math(MathError::Domain));
    }

    let dslope = |x: i128| -> MathResult<i128> { Ok(g.slope_with(ag, x)? - f.slope_with(af, x)?) };
    // strict signs reject flat tails where both curves have underflowed
    if dslope(x_hat - delta)? >= 0 || dslope(x_hat + delta)? <= 0 {
        return Err(CheckError::NotMinimum);
    }
    let val = g.eval_with(ag, x_hat)? - f.eval_with(af, x_hat)?;
    if val >= 0 {
        return Err(CheckError::NotMinimum);
    }

    let m1 = div(af, mul(f.sigma, SQRT_E)?)? + div(ag, mul(g.sigma, SQRT_E)?)?;
    let buffer = mul(m1, delta)? + (af + ag) / 1_000_000_000 + 1;
    Ok(-val + buffer)
}

/// What a position that moved `f` to `g` receives at outcome `x`, before collateral.
pub fn position_value(f: &Curve, g: &Curve, x: i128) -> MathResult<i128> {
    Ok(g.eval(x)? - f.eval(x)?)
}

/// Off-chain search for the minimum of `g - f`. Uses floats; the program never
/// trusts the result and re-checks it with [`collateral`].
#[cfg(feature = "solver")]
pub mod solver {
    use super::Curve;
    use crate::fixed::SCALE;

    fn f64_of(v: i128) -> f64 {
        v as f64 / SCALE as f64
    }

    struct C {
        a: f64,
        mu: f64,
        s: f64,
    }

    impl C {
        fn of(c: &Curve) -> C {
            let s = f64_of(c.sigma);
            C {
                a: f64_of(c.k) / (s * std::f64::consts::PI.sqrt()).sqrt(),
                mu: f64_of(c.mu),
                s,
            }
        }
        fn eval(&self, x: f64) -> f64 {
            let t = (x - self.mu) / self.s;
            self.a * (-t * t / 2.0).exp()
        }
        fn slope(&self, x: f64) -> f64 {
            -self.eval(x) * (x - self.mu) / (self.s * self.s)
        }
    }

    /// Returns `x_hat` in fixed point.
    pub fn x_hat(f: &Curve, g: &Curve) -> i128 {
        let (cf, cg) = (C::of(f), C::of(g));
        let d = |x: f64| cg.eval(x) - cf.eval(x);
        let ds = |x: f64| cg.slope(x) - cf.slope(x);
        let span = 12.0 * cf.s.max(cg.s) + (cg.mu - cf.mu).abs();
        let (lo, hi) = if cg.mu > cf.mu {
            (cf.mu - span, cf.mu)
        } else if cg.mu < cf.mu {
            (cf.mu, cf.mu + span)
        } else if cg.s > cf.s {
            return f.mu;
        } else {
            (cf.mu - span, cf.mu)
        };

        let n = 4000;
        let step = (hi - lo) / n as f64;
        let mut best = lo;
        let mut best_v = f64::INFINITY;
        for i in 0..=n {
            let x = lo + step * i as f64;
            let v = d(x);
            if v < best_v {
                best_v = v;
                best = x;
            }
        }
        let (mut a, mut b) = (best - step, best + step);
        for _ in 0..200 {
            let m = (a + b) / 2.0;
            if ds(m) < 0.0 {
                a = m;
            } else {
                b = m;
            }
        }
        let x = ((a + b) / 2.0 * SCALE as f64).round() as i128;
        // when g sits far from f the minimum is a hair from f's mean and rounds onto it
        if g.mu > f.mu {
            x.min(f.mu - 1)
        } else if g.mu < f.mu {
            x.max(f.mu + 1)
        } else {
            x
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fx(v: f64) -> i128 {
        (v * SCALE as f64).round() as i128
    }
    fn fl(v: i128) -> f64 {
        v as f64 / SCALE as f64
    }

    struct Lcg(u64);
    impl Lcg {
        fn next(&mut self) -> f64 {
            self.0 = self
                .0
                .wrapping_mul(6364136223846793005)
                .wrapping_add(1442695040888963407);
            (self.0 >> 11) as f64 / (1u64 << 53) as f64
        }
        fn range(&mut self, lo: f64, hi: f64) -> f64 {
            lo + (hi - lo) * self.next()
        }
    }

    fn true_max_loss(f: &Curve, g: &Curve) -> f64 {
        let (af, ag) = (fl(f.amplitude().unwrap()), fl(g.amplitude().unwrap()));
        let ev = |a: f64, c: &Curve, x: f64| {
            let t = (x - fl(c.mu)) / fl(c.sigma);
            a * (-t * t / 2.0).exp()
        };
        let lo = fl(f.mu.min(g.mu)) - 15.0 * fl(f.sigma.max(g.sigma));
        let hi = fl(f.mu.max(g.mu)) + 15.0 * fl(f.sigma.max(g.sigma));
        let n = 400_000;
        let mut worst = 0.0f64;
        for i in 0..=n {
            let x = lo + (hi - lo) * i as f64 / n as f64;
            worst = worst.max(ev(af, f, x) - ev(ag, g, x));
        }
        worst
    }

    fn market(b: f64, floor: f64) -> i128 {
        k_for_backing(fx(b), fx(floor)).unwrap()
    }

    #[test]
    fn norm_and_peak() {
        let k = fx(10.0);
        let c = Curve::new(fx(100.0), fx(3.0), k);
        let peak = fl(c.amplitude().unwrap());
        let want = 10.0 * std::f64::consts::PI.powf(-0.25) / 3.0f64.sqrt();
        assert!((peak - want).abs() < 1e-10);
        assert!((fl(c.eval(fx(100.0)).unwrap()) - want).abs() < 1e-10);
    }

    #[test]
    fn sigma_floor_is_where_peak_hits_backing() {
        let b = fx(5_000.0);
        let floor = fx(0.05);
        let k = k_for_backing(b, floor).unwrap();
        let smin = sigma_min(k, b).unwrap();
        assert!((smin - floor).abs() < 10, "{smin} vs {floor}");
        let peak = Curve::new(fx(20.0), smin, k).amplitude().unwrap();
        assert!((peak - b).abs() < b / 1_000_000_000);
    }

    #[test]
    fn paper_example_matches_brute_force() {
        let k = fx(10.0);
        let f = Curve::new(fx(100.0), fx(3.0), k);
        let g = Curve::new(fx(104.0), fx(2.0), k);
        let x = solver::x_hat(&f, &g);
        assert!(fl(x) < 100.0);
        let c = fl(collateral(&f, &g, x).unwrap());
        let truth = true_max_loss(&f, &g);
        assert!((c - truth).abs() < 1e-4 && c >= truth, "{c} vs {truth}");
    }

    #[test]
    fn solver_and_check_agree_on_random_moves() {
        let mut r = Lcg(7);
        let k = market(10_000.0, 0.05);
        for _ in 0..300 {
            let mu_f = r.range(15.0, 25.0);
            let f = Curve::new(fx(mu_f), fx(r.range(0.05, 3.0)), k);
            let g = Curve::new(fx(mu_f + r.range(-3.0, 3.0)), fx(r.range(0.05, 3.0)), k);
            let x = solver::x_hat(&f, &g);
            let c = fl(collateral(&f, &g, x).unwrap());
            let truth = true_max_loss(&f, &g);
            assert!(c >= truth - 1e-9, "undercharged: {c} < {truth}");
            assert!(c <= truth * 1.0001 + 0.01, "overcharged: {c} vs {truth}");
        }
    }

    #[test]
    fn same_mean_moves() {
        let k = market(1_000.0, 0.05);
        let f = Curve::new(fx(20.0), fx(1.0), k);
        let wider = Curve::new(fx(20.0), fx(2.0), k);
        let x = solver::x_hat(&f, &wider);
        assert_eq!(x, f.mu);
        let c = fl(collateral(&f, &wider, x).unwrap());
        assert!(c >= true_max_loss(&f, &wider));

        let narrower = Curve::new(fx(20.0), fx(0.5), k);
        let x = solver::x_hat(&f, &narrower);
        let c = fl(collateral(&f, &narrower, x).unwrap());
        assert!(c >= true_max_loss(&f, &narrower));
        // either symmetric minimum is fine
        assert!(collateral(&f, &narrower, 2 * f.mu - x).is_ok());
    }

    #[test]
    fn any_accepted_point_covers_the_worst_case() {
        // whatever x_hat a client sends, an Ok result must never undercharge
        let mut r = Lcg(99);
        let k = market(2_000.0, 0.05);
        let mut accepted = 0;
        for _ in 0..60 {
            let mu_f = r.range(18.0, 22.0);
            let f = Curve::new(fx(mu_f), fx(r.range(0.1, 2.0)), k);
            let g = Curve::new(fx(mu_f + r.range(-2.0, 2.0)), fx(r.range(0.1, 2.0)), k);
            let truth = true_max_loss(&f, &g);
            for _ in 0..200 {
                let x = fx(mu_f + r.range(-12.0, 12.0));
                if let Ok(c) = collateral(&f, &g, x) {
                    accepted += 1;
                    assert!(fl(c) >= truth - 1e-9, "undercharged at {}", fl(x));
                }
            }
            let x = solver::x_hat(&f, &g);
            for off in [1, 10, 1_000, 1_000_000] {
                for x in [x - off, x + off] {
                    if let Ok(c) = collateral(&f, &g, x) {
                        assert!(fl(c) >= truth - 1e-9);
                    }
                }
            }
        }
        // random points almost never bracket the minimum
        assert!(accepted < 10);
    }

    #[test]
    fn rejects_bad_points() {
        let k = market(1_000.0, 0.05);
        let f = Curve::new(fx(20.0), fx(1.0), k);
        let g = Curve::new(fx(21.0), fx(0.8), k);
        let x = solver::x_hat(&f, &g);
        assert!(collateral(&f, &g, x).is_ok());
        assert_eq!(collateral(&f, &g, fx(20.5)), Err(CheckError::WrongSide));
        assert_eq!(collateral(&f, &g, fx(-40.0)), Err(CheckError::NotMinimum));
        assert_eq!(collateral(&f, &g, x - fx(0.3)), Err(CheckError::NotMinimum));
        assert_eq!(collateral(&f, &f, x), Err(CheckError::NoMove));
        let other = Curve::new(fx(21.0), fx(0.8), k + 1);
        assert_eq!(collateral(&f, &other, x), Err(CheckError::NormMismatch));
    }

    #[test]
    fn payouts_never_go_negative() {
        let mut r = Lcg(3);
        let k = market(10_000.0, 0.05);
        for _ in 0..100 {
            let mu_f = r.range(15.0, 25.0);
            let f = Curve::new(fx(mu_f), fx(r.range(0.05, 3.0)), k);
            let g = Curve::new(fx(mu_f + r.range(-3.0, 3.0)), fx(r.range(0.05, 3.0)), k);
            let c = collateral(&f, &g, solver::x_hat(&f, &g)).unwrap();
            for _ in 0..50 {
                let x = fx(mu_f + r.range(-10.0, 10.0));
                assert!(c + position_value(&f, &g, x).unwrap() >= 0);
            }
        }
    }

    #[test]
    fn scaling_keeps_shape() {
        let c = Curve::new(fx(20.0), fx(1.0), fx(50.0));
        let s = c.scaled(1, 4).unwrap();
        assert_eq!(s.mu, c.mu);
        assert_eq!(s.k, fx(12.5));
        let ratio = fl(s.eval(fx(20.7)).unwrap()) / fl(c.eval(fx(20.7)).unwrap());
        assert!((ratio - 0.25).abs() < 1e-9);
    }
}
