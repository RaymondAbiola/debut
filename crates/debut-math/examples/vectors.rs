//! Writes parity vectors for the TypeScript SDK: cargo run -p debut-math --example vectors > packages/sdk/test/vectors.json

use debut_math::*;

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

fn fx(v: f64) -> i128 {
    (v * SCALE as f64).round() as i128
}

fn res(r: Result<i128, impl std::fmt::Debug>) -> String {
    match r {
        Ok(v) => format!("\"{v}\""),
        Err(e) => format!("\"err:{e:?}\""),
    }
}

fn main() {
    let mut r = Lcg(2026);
    let mut out = Vec::new();

    for _ in 0..200 {
        let x = fx(r.range(-30.0, 39.0));
        out.push(format!(
            "{{\"op\":\"exp\",\"x\":\"{x}\",\"out\":{}}}",
            res(exp(x))
        ));
    }
    for _ in 0..200 {
        let x = fx(r.range(0.0, 1.0).powi(3) * 1e9) + 1;
        out.push(format!(
            "{{\"op\":\"ln\",\"x\":\"{x}\",\"out\":{}}}",
            res(ln(x))
        ));
        let s = fx(r.range(0.0, 1e6));
        out.push(format!(
            "{{\"op\":\"sqrt\",\"x\":\"{s}\",\"out\":{}}}",
            res(sqrt(s))
        ));
    }
    for _ in 0..100 {
        let n = (r.next() * r.next() * 1.8e19) as u64 + 1;
        out.push(format!(
            "{{\"op\":\"lnU64\",\"x\":\"{n}\",\"out\":{}}}",
            res(ln_u64(n))
        ));
    }

    let k = k_for_backing(fx(10_000.0), fx(0.05)).unwrap();
    out.push(format!(
        "{{\"op\":\"kForBacking\",\"b\":\"{}\",\"floor\":\"{}\",\"out\":\"{k}\"}}",
        fx(10_000.0),
        fx(0.05)
    ));
    for _ in 0..150 {
        let mu_f = r.range(15.0, 25.0);
        let f = Curve::new(fx(mu_f), fx(r.range(0.05, 3.0)), k);
        let g = Curve::new(fx(mu_f + r.range(-3.0, 3.0)), fx(r.range(0.05, 3.0)), k);
        let x_hat = solver::x_hat(&f, &g);
        let at = fx(mu_f + r.range(-6.0, 6.0));
        out.push(format!(
            "{{\"op\":\"curve\",\"k\":\"{k}\",\"fMu\":\"{}\",\"fSigma\":\"{}\",\"gMu\":\"{}\",\"gSigma\":\"{}\",\"xHat\":\"{x_hat}\",\"at\":\"{at}\",\"amp\":{},\"eval\":{},\"slope\":{},\"collateral\":{},\"value\":{}}}",
            f.mu,
            f.sigma,
            g.mu,
            g.sigma,
            res(f.amplitude()),
            res(f.eval(at)),
            res(f.slope_with(f.amplitude().unwrap(), at)),
            res(collateral(&f, &g, x_hat)),
            res(position_value(&f, &g, at)),
        ));
        // a nearby point that must be rejected or still be safe
        let bad = x_hat + fx(0.01);
        out.push(format!(
            "{{\"op\":\"collateral\",\"k\":\"{k}\",\"fMu\":\"{}\",\"fSigma\":\"{}\",\"gMu\":\"{}\",\"gSigma\":\"{}\",\"xHat\":\"{bad}\",\"out\":{}}}",
            f.mu,
            f.sigma,
            g.mu,
            g.sigma,
            res(collateral(&f, &g, bad))
        ));
    }

    println!("[\n{}\n]", out.join(",\n"));
}
