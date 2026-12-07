//! Compares `gokyuzu_fdm::jsmath` with a Node oracle file (records of 6 little-endian f64:
//! [fn index, a, b, c, d, JS result]; written by the oracle generator gen.mjs, kept outside the repo).
//!
//!   cargo run --release -p gokyuzu-parity --bin mathcheck -- cases.bin                          # portable
//!   cargo run --release -p gokyuzu-parity --features v8-arm64-fma --bin mathcheck -- cases.bin # arm64 V8
use gokyuzu_fdm::jsmath as m;

const NAMES: [&str; 30] = [
    "sin", "cos", "tan", "asin", "acos", "atan", "atan2", "exp", "log", "log2", "pow", "powop", "tanh", "sqrt", "hypot2",
    "hypot3", "hypot4", "abs", "floor", "ceil", "trunc", "round", "sign", "min2", "max2", "fmod", "toInt32", "toUint32",
    "imul", "isFinite",
];

fn eval(i: usize, a: f64, b: f64, c: f64, d: f64) -> f64 {
    match i {
        0 => m::sin(a),
        1 => m::cos(a),
        2 => m::tan(a),
        3 => m::asin(a),
        4 => m::acos(a),
        5 => m::atan(a),
        6 => m::atan2(a, b),
        7 => m::exp(a),
        8 => m::log(a),
        9 => m::log2(a),
        10 | 11 => m::pow(a, b),
        12 => m::tanh(a),
        13 => m::sqrt(a),
        14 => m::hypot2(a, b),
        15 => m::hypot3(a, b, c),
        16 => m::hypot4(a, b, c, d),
        17 => m::abs(a),
        18 => m::floor(a),
        19 => m::ceil(a),
        20 => m::trunc(a),
        21 => m::round(a),
        22 => m::sign(a),
        23 => m::min2(a, b),
        24 => m::max2(a, b),
        25 => m::fmod(a, b),
        26 => m::to_int32(a) as f64,
        27 => m::to_uint32(a) as f64,
        28 => m::imul(a, b) as f64,
        29 => m::is_finite(a) as u8 as f64,
        _ => unreachable!(),
    }
}

fn same(a: f64, b: f64) -> bool {
    a.to_bits() == b.to_bits() || (a.is_nan() && b.is_nan())
}

fn ulps(a: f64, b: f64) -> u64 {
    let o = |x: f64| {
        let v = x.to_bits() as i64;
        if v < 0 { i64::MIN - v } else { v }
    };
    o(a).wrapping_sub(o(b)).unsigned_abs()
}

fn main() {
    let path = std::env::args().nth(1).expect("usage: mathcheck <cases.bin> [show]");
    let show: usize = std::env::args().nth(2).map(|s| s.parse().unwrap()).unwrap_or(3);
    let bytes = std::fs::read(&path).expect("read oracle");
    let mut tot = [0u64; 30];
    let mut bad = [0u64; 30];
    let mut maxu = [0u64; 30];
    let mut soft_bad = 0u64;
    for r in bytes.chunks_exact(48) {
        let f = |k: usize| f64::from_le_bytes(r[k * 8..k * 8 + 8].try_into().unwrap());
        let (i, a, b, c, d, want) = (f(0) as usize, f(1), f(2), f(3), f(4), f(5));
        assert!(i < NAMES.len(), "bad function index {i} in oracle");
        tot[i] += 1;
        let got = eval(i, a, b, c, d);
        if !same(got, want) {
            bad[i] += 1;
            maxu[i] = maxu[i].max(ulps(got, want));
            if bad[i] as usize <= show {
                println!("  {} ({a:e}, {b:e}, {c:e}, {d:e}): js {want:e} rust {got:e}", NAMES[i]);
            }
        }
        if i <= 13 && !same(m::sqrt_soft(a.abs()), m::sqrt(a.abs())) {
            soft_bad += 1;
        }
    }
    let mode = if cfg!(feature = "v8-arm64-fma") { "v8-arm64-fma" } else { "portable" };
    println!("mode: {mode}");
    println!("{:<10} {:>9} {:>9} {:>8}", "fn", "cases", "mismatch", "max ulp");
    let mut all = 0;
    for i in 0..30 {
        println!("{:<10} {:>9} {:>9} {:>8}", NAMES[i], tot[i], bad[i], maxu[i]);
        all += bad[i];
    }
    println!("total mismatches: {all}; sqrt_soft vs hardware sqrt disagreements: {soft_bad}");
    // portable mode differs from V8 on arm64 by design (1 ulp, no FMAs): only the FMA mode gates on mismatches
    if soft_bad > 0 || (cfg!(feature = "v8-arm64-fma") && all > 0) {
        std::process::exit(1);
    }
}
