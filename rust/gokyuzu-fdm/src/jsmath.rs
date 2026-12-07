// The following is adapted from fdlibm (http://www.netlib.org/fdlibm).
//
// ====================================================
// Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved.
//
// Developed at SunSoft, a Sun Microsystems, Inc. business.
// Permission to use, copy, modify, and distribute this
// software is freely granted, provided that this notice
// is preserved.
// ====================================================
//
// The original source code covered by the above license above has been
// modified significantly by Google Inc.
// Copyright 2016 the V8 project authors. All rights reserved.
//
// This Rust file is a hand port of V8's src/base/ieee754.cc (V8 14.6.202.34, the version in Node 26.8.2), keeping
// its operation order exactly, plus the JS-semantics helpers of V8's Math builtins (Math.round, Math.hypot, ...).

//! JavaScript `Math.*` exactly as V8 computes it, `no_std`, no dependencies.
//!
//! * `sin cos tan asin acos atan atan2 exp log log2 tanh`: V8's fdlibm port (`src/base/ieee754.cc`). The Node build this
//!   was checked against does not define `V8_USE_LIBM_TRIG_FUNCTIONS` (its libnode exports `v8::base::ieee754::sin`, no
//!   `fdlibm_sin` / `glibc_sin`), so sin/cos are fdlibm too.
//! * `pow` / the `**` operator: V8's `math::pow` (`src/numbers/ieee754.cc`). With the default `--use-std-math-pow` V8
//!   handles NaN exponents, `(±1) ** ±Infinity`, `y == 2` and `y == 0.5` itself and otherwise calls the HOST C library's
//!   `std::pow`, so JS `pow` is platform dependent. Portable mode substitutes V8's own fdlibm `legacy::pow` (what V8
//!   computes with `--no-use-std-math-pow`); with the `v8-arm64-fma` feature the host `pow` is called, which is what
//!   makes Node on the test machine reproducible.
//! * `sqrt`: IEEE correctly rounded (hardware instruction, or fdlibm's bit-by-bit `e_sqrt` as a fallback).
//! * `hypot2/3/4`: V8's `MathHypot` builtin (max scaling + Kahan summation).
//!
//! Two compile modes (cargo feature `v8-arm64-fma` of this crate):
//! * default ("portable"): plain fdlibm operation order, every `a*b + c` rounded twice. This is what V8 computes on
//!   x86-64 (no FMA contraction there) for everything except `pow` (V8 calls the host `std::pow`, see above); identical
//!   natively and in WASM.
//! * `v8-arm64-fma`: V8 on arm64 is compiled by clang with `-ffp-contract=on`, which fuses `a*b + c`, `a*b - c`,
//!   `c - a*b` *within one C expression* into a fused multiply-add (`llvm.fmuladd`; for `a*b + c*d` the left product is
//!   fused: `fma(a, b, c*d)`; across statements nothing is fused). Every such site is written `fma(a, b, c)` below, so
//!   with the feature the result is bit-exact with Node on an arm64 host. Only supported on aarch64.

#![cfg_attr(feature = "host-math", allow(dead_code))]
#![allow(clippy::excessive_precision, clippy::many_single_char_names, clippy::unreadable_literal)]
// fdlibm constants are spelled as in the C source (not core::f64::consts), and `x - x` is its NaN / Inf idiom.
#![allow(clippy::approx_constant, clippy::eq_op)]
// Control flow kept line-for-line with the C source.
#![allow(clippy::misrefactored_assign_op, clippy::needless_range_loop, clippy::needless_late_init, clippy::if_same_then_else)]

#[cfg(all(feature = "v8-arm64-fma", not(target_arch = "aarch64")))]
compile_error!("feature `v8-arm64-fma` reproduces V8 on an arm64 host and is only supported on aarch64 targets");

/// `a*b + c` at a point where clang (with `-ffp-contract=on`) emits a fused multiply-add in V8's arm64 build.
#[cfg(feature = "v8-arm64-fma")]
#[inline(always)]
fn fma(a: f64, b: f64, c: f64) -> f64 {
    use core::arch::aarch64::{vdup_n_f64, vfma_f64, vget_lane_f64};
    // vfma_f64(acc, x, y) = acc + x*y, one rounding (FMADD).
    #[allow(unused_unsafe)]
    unsafe {
        vget_lane_f64::<0>(vfma_f64(vdup_n_f64(c), vdup_n_f64(a), vdup_n_f64(b)))
    }
}

/// `a*b + c` at a point where clang (with `-ffp-contract=on`) emits a fused multiply-add in V8's arm64 build; portable
/// mode: two roundings, as V8 on x86-64.
#[cfg(not(feature = "v8-arm64-fma"))]
#[inline(always)]
fn fma(a: f64, b: f64, c: f64) -> f64 {
    a * b + c
}

// ---------------------------------------------------------------------------------------------------------------------
// Word access (fdlibm's EXTRACT_WORDS & co.)

#[inline(always)]
fn hi(x: f64) -> i32 {
    (x.to_bits() >> 32) as u32 as i32
}
#[inline(always)]
fn lo(x: f64) -> u32 {
    x.to_bits() as u32
}
#[inline(always)]
fn from_words(h: u32, l: u32) -> f64 {
    f64::from_bits(((h as u64) << 32) | l as u64)
}
#[inline(always)]
fn with_hi(x: f64, h: u32) -> f64 {
    f64::from_bits((x.to_bits() & 0x0000_0000_FFFF_FFFF) | ((h as u64) << 32))
}
#[inline(always)]
fn with_lo(x: f64, l: u32) -> f64 {
    f64::from_bits((x.to_bits() & 0xFFFF_FFFF_0000_0000) | l as u64)
}

const SIGN: u64 = 0x8000_0000_0000_0000;

// ---------------------------------------------------------------------------------------------------------------------
// JS-semantics helpers

/// `Math.abs`.
#[inline]
pub fn abs(x: f64) -> f64 {
    f64::from_bits(x.to_bits() & !SIGN)
}

/// `Number.isFinite` / `isFinite` on a number.
#[inline]
pub fn is_finite(x: f64) -> bool {
    x.to_bits() & 0x7FF0_0000_0000_0000 != 0x7FF0_0000_0000_0000
}

/// `Math.trunc` (keeps -0, NaN -> NaN).
#[inline]
pub fn trunc(x: f64) -> f64 {
    let b = x.to_bits();
    let e = ((b >> 52) & 0x7FF) as i32 - 1023;
    if e >= 52 {
        return x; // integral, Inf or NaN
    }
    if e < 0 {
        return f64::from_bits(b & SIGN); // |x| < 1: ±0
    }
    f64::from_bits(b & !((1u64 << (52 - e)) - 1))
}

/// `Math.floor` (exact).
#[inline]
pub fn floor(x: f64) -> f64 {
    let b = x.to_bits();
    let e = ((b >> 52) & 0x7FF) as i32 - 1023;
    if e >= 52 {
        return x;
    }
    if e < 0 {
        if b << 1 == 0 || b & SIGN == 0 {
            return f64::from_bits(b & SIGN); // ±0 stays, (0,1) -> +0
        }
        return -1.0;
    }
    let t = f64::from_bits(b & !((1u64 << (52 - e)) - 1));
    if b & SIGN != 0 && t != x {
        t - 1.0
    } else {
        t
    }
}

/// `Math.ceil` (exact; (-1,0) -> -0).
#[inline]
pub fn ceil(x: f64) -> f64 {
    let b = x.to_bits();
    let e = ((b >> 52) & 0x7FF) as i32 - 1023;
    if e >= 52 {
        return x;
    }
    if e < 0 {
        if b << 1 == 0 || b & SIGN != 0 {
            return f64::from_bits(b & SIGN); // ±0 stays, (-1,0) -> -0
        }
        return 1.0;
    }
    let t = f64::from_bits(b & !((1u64 << (52 - e)) - 1));
    if b & SIGN == 0 && t != x {
        t + 1.0
    } else {
        t
    }
}

/// `Math.round`: V8's `Float64Round` (`r = ceil(x); if r - 0.5 > x { r - 1 }`): halves round toward +Infinity,
/// [-0.5, 0) -> -0, 0.49999999999999994 -> 0, NaN -> NaN.
#[inline]
pub fn round(x: f64) -> f64 {
    let r = ceil(x);
    if r - 0.5 <= x {
        r
    } else {
        r - 1.0
    }
}

/// `Math.sign` (NaN -> NaN, ±0 -> ±0).
#[inline]
pub fn sign(x: f64) -> f64 {
    if x > 0.0 {
        1.0
    } else if x < 0.0 {
        -1.0
    } else {
        x
    }
}

/// `Math.min(a, b)`: NaN if either is NaN, min(+0, -0) = -0.
#[inline]
pub fn min2(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() {
        f64::NAN
    } else if a < b {
        a
    } else if b < a {
        b
    } else {
        f64::from_bits(a.to_bits() | b.to_bits()) // equal: -0 wins
    }
}

/// `Math.max(a, b)`: NaN if either is NaN, max(+0, -0) = +0.
#[inline]
pub fn max2(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() {
        f64::NAN
    } else if a > b {
        a
    } else if b > a {
        b
    } else {
        f64::from_bits(a.to_bits() & b.to_bits()) // equal: +0 wins
    }
}

/// JS `x % y` on numbers (exact, = C `fmod`; result has the sign of `x`).
#[inline]
pub fn fmod(x: f64, y: f64) -> f64 {
    // musl fmod (exact bitwise long division).
    let mut uxi = x.to_bits();
    let mut uyi = y.to_bits();
    let mut ex = ((uxi >> 52) & 0x7FF) as i32;
    let mut ey = ((uyi >> 52) & 0x7FF) as i32;
    let sx = uxi >> 63;
    if uyi << 1 == 0 || y.is_nan() || ex == 0x7FF {
        return f64::NAN;
    }
    if uxi << 1 <= uyi << 1 {
        if uxi << 1 == uyi << 1 {
            return 0.0 * x;
        }
        return x;
    }
    if ex == 0 {
        let mut i = uxi << 12;
        while i >> 63 == 0 {
            ex -= 1;
            i <<= 1;
        }
        uxi <<= -ex + 1;
    } else {
        uxi &= u64::MAX >> 12;
        uxi |= 1u64 << 52;
    }
    if ey == 0 {
        let mut i = uyi << 12;
        while i >> 63 == 0 {
            ey -= 1;
            i <<= 1;
        }
        uyi <<= -ey + 1;
    } else {
        uyi &= u64::MAX >> 12;
        uyi |= 1u64 << 52;
    }
    while ex > ey {
        let i = uxi.wrapping_sub(uyi);
        if i >> 63 == 0 {
            if i == 0 {
                return 0.0 * x;
            }
            uxi = i;
        }
        uxi <<= 1;
        ex -= 1;
    }
    let i = uxi.wrapping_sub(uyi);
    if i >> 63 == 0 {
        if i == 0 {
            return 0.0 * x;
        }
        uxi = i;
    }
    while uxi >> 52 == 0 {
        uxi <<= 1;
        ex -= 1;
    }
    if ex > 0 {
        uxi -= 1u64 << 52;
        uxi |= (ex as u64) << 52;
    } else {
        uxi >>= -ex + 1;
    }
    f64::from_bits(uxi | (sx << 63))
}

/// ECMAScript ToUint32 of a number (`x >>> 0`): truncate, modulo 2^32; NaN / ±Infinity -> 0.
#[inline]
pub fn to_uint32(x: f64) -> u32 {
    let b = x.to_bits();
    let e = ((b >> 52) & 0x7FF) as i32;
    if e < 1023 || e == 0x7FF {
        return 0; // |x| < 1, NaN, Inf
    }
    let m = (b & ((1u64 << 52) - 1)) | (1u64 << 52);
    let sh = e - 1075;
    let v: u32 = if sh >= 0 {
        if sh >= 32 {
            0
        } else {
            (m << sh) as u32
        }
    } else {
        (m >> (-sh)) as u32 // -sh <= 52
    };
    if b & SIGN != 0 {
        v.wrapping_neg()
    } else {
        v
    }
}

/// ECMAScript ToInt32 of a number (`x | 0`).
#[inline]
pub fn to_int32(x: f64) -> i32 {
    to_uint32(x) as i32
}

/// `Math.imul(a, b)` on numbers.
#[inline]
pub fn imul(a: f64, b: f64) -> i32 {
    to_int32(a).wrapping_mul(to_int32(b))
}

// ---------------------------------------------------------------------------------------------------------------------
// sqrt (IEEE correctly rounded on every path)

/// `Math.sqrt`: IEEE-754 correctly rounded square root.
#[inline]
pub fn sqrt(x: f64) -> f64 {
    #[cfg(target_arch = "aarch64")]
    {
        let r: f64;
        // SAFETY: FSQRT is part of the base aarch64 FP ISA; pure register operation.
        unsafe {
            core::arch::asm!("fsqrt {0:d}, {1:d}", out(vreg) r, in(vreg) x,
                options(pure, nomem, nostack));
        }
        r
    }
    #[cfg(target_arch = "x86_64")]
    {
        use core::arch::x86_64::{_mm_cvtsd_f64, _mm_set_sd, _mm_sqrt_pd};
        // SAFETY: SSE2 is part of the x86-64 baseline.
        #[allow(unused_unsafe)]
        unsafe {
            _mm_cvtsd_f64(_mm_sqrt_pd(_mm_set_sd(x)))
        }
    }
    // wasm32: `f64.sqrt` (IEEE correctly rounded); core has no stable sqrt, so it comes through std
    #[cfg(all(target_arch = "wasm32", feature = "std"))]
    {
        extern crate std;
        std::primitive::f64::sqrt(x)
    }
    #[cfg(not(any(target_arch = "aarch64", target_arch = "x86_64", all(target_arch = "wasm32", feature = "std"))))]
    {
        sqrt_soft(x)
    }
}

/// fdlibm `e_sqrt.c`: correctly rounded square root computed bit by bit with integer arithmetic (the fallback of
/// [`sqrt`] on targets without a known sqrt instruction; public so the checker can compare it with the hardware).
#[doc(hidden)]
pub fn sqrt_soft(x: f64) -> f64 {
    const SIGN32: u32 = 0x8000_0000;
    let mut ix0 = hi(x);
    let mut ix1 = lo(x);
    if ix0 & 0x7FF0_0000 == 0x7FF0_0000 {
        return x * x + x; // NaN -> NaN, +Inf -> +Inf, -Inf -> NaN
    }
    if ix0 <= 0 {
        if ((ix0 & !(SIGN32 as i32)) as u32 | ix1) == 0 {
            return x; // ±0
        }
        if ix0 < 0 {
            return f64::NAN;
        }
    }
    let mut m = ix0 >> 20;
    if m == 0 {
        while ix0 == 0 {
            m -= 21;
            ix0 |= (ix1 >> 11) as i32;
            ix1 <<= 21;
        }
        let mut i = 0;
        while ix0 & 0x0010_0000 == 0 {
            ix0 <<= 1;
            i += 1;
        }
        m -= i - 1;
        if i > 0 {
            ix0 |= (ix1 >> (32 - i)) as i32;
        }
        ix1 <<= i;
    }
    m -= 1023;
    ix0 = (ix0 & 0x000F_FFFF) | 0x0010_0000;
    if m & 1 != 0 {
        ix0 += ix0 + ((ix1 & SIGN32) >> 31) as i32;
        ix1 = ix1.wrapping_add(ix1);
    }
    m >>= 1;
    ix0 += ix0 + ((ix1 & SIGN32) >> 31) as i32;
    ix1 = ix1.wrapping_add(ix1);
    let (mut q, mut q1, mut s0, mut s1): (i32, u32, i32, u32) = (0, 0, 0, 0);
    let mut r: u32 = 0x0020_0000;
    while r != 0 {
        let t = s0 + r as i32;
        if t <= ix0 {
            s0 = t + r as i32;
            ix0 -= t;
            q += r as i32;
        }
        ix0 += ix0 + ((ix1 & SIGN32) >> 31) as i32;
        ix1 = ix1.wrapping_add(ix1);
        r >>= 1;
    }
    r = SIGN32;
    while r != 0 {
        let t1 = s1.wrapping_add(r);
        let t = s0;
        if t < ix0 || (t == ix0 && t1 <= ix1) {
            s1 = t1.wrapping_add(r);
            if t1 & SIGN32 == SIGN32 && s1 & SIGN32 == 0 {
                s0 += 1;
            }
            ix0 -= t;
            if ix1 < t1 {
                ix0 -= 1;
            }
            ix1 = ix1.wrapping_sub(t1);
            q1 = q1.wrapping_add(r);
        }
        ix0 += ix0 + ((ix1 & SIGN32) >> 31) as i32;
        ix1 = ix1.wrapping_add(ix1);
        r >>= 1;
    }
    // Round to nearest (fdlibm probes the rounding mode with 1 ± tiny; this is its round-to-nearest branch).
    if (ix0 as u32 | ix1) != 0 {
        if q1 == 0xFFFF_FFFF {
            q1 = 0;
            q += 1;
        } else {
            q1 += q1 & 1;
        }
    }
    let mut h = (q >> 1) + 0x3FE0_0000;
    let mut l = q1 >> 1;
    if q & 1 != 0 {
        l |= SIGN32;
    }
    h = h.wrapping_add(m.wrapping_shl(20));
    from_words(h as u32, l)
}

// ---------------------------------------------------------------------------------------------------------------------
// Math.hypot (V8 builtin MathHypot: Infinity beats NaN beats 0, then max scaling and Kahan summation)

#[inline(always)]
fn hypot_n<const N: usize>(v: [f64; N]) -> f64 {
    let mut abs_values = [0.0f64; N];
    let mut one_arg_is_nan = false;
    let mut max = 0.0f64;
    for i in 0..N {
        if v[i].is_nan() {
            one_arg_is_nan = true;
        } else {
            let a = abs(v[i]);
            abs_values[i] = a;
            if a > max {
                max = a;
            }
        }
    }
    if max == f64::INFINITY {
        return f64::INFINITY;
    } else if one_arg_is_nan {
        return f64::NAN;
    } else if max == 0.0 {
        return 0.0;
    }
    let mut sum = 0.0f64;
    let mut compensation = 0.0f64;
    for a in abs_values {
        let n = a / max;
        let summand = n * n - compensation;
        let preliminary = sum + summand;
        compensation = (preliminary - sum) - summand;
        sum = preliminary;
    }
    sqrt(sum) * max
}

/// `Math.hypot(a, b)`.
#[inline]
pub fn hypot2(a: f64, b: f64) -> f64 {
    hypot_n([a, b])
}
/// `Math.hypot(a, b, c)`.
#[inline]
pub fn hypot3(a: f64, b: f64, c: f64) -> f64 {
    hypot_n([a, b, c])
}
/// `Math.hypot(a, b, c, d)`.
#[inline]
pub fn hypot4(a: f64, b: f64, c: f64, d: f64) -> f64 {
    hypot_n([a, b, c, d])
}

// ---------------------------------------------------------------------------------------------------------------------
// Internal exact helpers (C scalbn / floor; any correct implementation gives the same bits)

/// musl `scalbn`: x * 2^n with a single rounding.
fn scalbn(x: f64, mut n: i32) -> f64 {
    let mut y = x;
    if n > 1023 {
        y *= f64::from_bits(0x7FE0_0000_0000_0000); // 2^1023
        n -= 1023;
        if n > 1023 {
            y *= f64::from_bits(0x7FE0_0000_0000_0000);
            n -= 1023;
            if n > 1023 {
                n = 1023;
            }
        }
    } else if n < -1022 {
        // 2^-1022 * 2^53: keep the final n < -53 to avoid double rounding in the subnormal range.
        let s = f64::from_bits(0x0360_0000_0000_0000);
        y *= s;
        n += 1022 - 53;
        if n < -1022 {
            y *= s;
            n += 1022 - 53;
            if n < -1022 {
                n = -1022;
            }
        }
    }
    y * f64::from_bits(((0x3FF + n) as u64) << 52)
}

// ---------------------------------------------------------------------------------------------------------------------
// Trig argument reduction and kernels

const TWO_OVER_PI: [i32; 66] = [
    0xA2F983, 0x6E4E44, 0x1529FC, 0x2757D1, 0xF534DD, 0xC0DB62, 0x95993C, 0x439041, 0xFE5163, 0xABDEBB, 0xC561B7,
    0x246E3A, 0x424DD2, 0xE00649, 0x2EEA09, 0xD1921C, 0xFE1DEB, 0x1CB129, 0xA73EE8, 0x8235F5, 0x2EBB44, 0x84E99C,
    0x7026B4, 0x5F7E41, 0x3991D6, 0x398353, 0x39F49C, 0x845F8B, 0xBDF928, 0x3B1FF8, 0x97FFDE, 0x05980F, 0xEF2F11,
    0x8B5A0A, 0x6D1F6D, 0x367ECF, 0x27CB09, 0xB74F46, 0x3F669E, 0x5FEA2D, 0x7527BA, 0xC7EBE5, 0xF17B3D, 0x0739F7,
    0x8A5292, 0xEA6BFB, 0x5FB11F, 0x8D5D08, 0x560330, 0x46FC7B, 0x6BABF0, 0xCFBC20, 0x9AF436, 0x1DA9E3, 0x91615E,
    0xE61B08, 0x659985, 0x5F14A0, 0x68408D, 0xFFD880, 0x4D7327, 0x310606, 0x1556CA, 0x73A8C9, 0x60E27B, 0xC08C6B,
];

const NPIO2_HW: [i32; 32] = [
    0x3FF921FB, 0x400921FB, 0x4012D97C, 0x401921FB, 0x401F6A7A, 0x4022D97C, 0x4025FDBB, 0x402921FB, 0x402C463A,
    0x402F6A7A, 0x4031475C, 0x4032D97C, 0x40346B9C, 0x4035FDBB, 0x40378FDB, 0x403921FB, 0x403AB41B, 0x403C463A,
    0x403DD85A, 0x403F6A7A, 0x40407E4C, 0x4041475C, 0x4042106C, 0x4042D97C, 0x4043A28C, 0x40446B9C, 0x404534AC,
    0x4045FDBB, 0x4046C6CB, 0x40478FDB, 0x404858EB, 0x404921FB,
];

/// `__ieee754_rem_pio2`: returns (n, y0, y1) with x - n*pi/2 = y0 + y1.
fn rem_pio2(x: f64) -> (i32, f64, f64) {
    const TWO24: f64 = 1.67772160000000000000e+07;
    const INVPIO2: f64 = 6.36619772367581382433e-01;
    const PIO2_1: f64 = 1.57079632673412561417e+00;
    const PIO2_1T: f64 = 6.07710050650619224932e-11;
    const PIO2_2: f64 = 6.07710050630396597660e-11;
    const PIO2_2T: f64 = 2.02226624879595063154e-21;
    const PIO2_3: f64 = 2.02226624871116645580e-21;
    const PIO2_3T: f64 = 8.47842766036889956997e-32;

    let hx = hi(x);
    let ix = hx & 0x7FFFFFFF;
    if ix <= 0x3FE921FB {
        return (0, x, 0.0);
    }
    if ix < 0x4002D97C {
        // |x| < 3pi/4, n = ±1
        if hx > 0 {
            let mut z = x - PIO2_1;
            let (y0, y1);
            if ix != 0x3FF921FB {
                y0 = z - PIO2_1T;
                y1 = (z - y0) - PIO2_1T;
            } else {
                z -= PIO2_2;
                y0 = z - PIO2_2T;
                y1 = (z - y0) - PIO2_2T;
            }
            return (1, y0, y1);
        } else {
            let mut z = x + PIO2_1;
            let (y0, y1);
            if ix != 0x3FF921FB {
                y0 = z + PIO2_1T;
                y1 = (z - y0) + PIO2_1T;
            } else {
                z += PIO2_2;
                y0 = z + PIO2_2T;
                y1 = (z - y0) + PIO2_2T;
            }
            return (-1, y0, y1);
        }
    }
    if ix <= 0x413921FB {
        // |x| ~<= 2^19*(pi/2), medium size
        let mut t = abs(x);
        let n = fma(t, INVPIO2, 0.5) as i32;
        let fnn = n as f64;
        let mut r = fma(-fnn, PIO2_1, t);
        let mut w = fnn * PIO2_1T;
        let mut y0;
        if n < 32 && ix != NPIO2_HW[(n - 1) as usize] {
            y0 = r - w;
        } else {
            let j = ix >> 20;
            y0 = r - w;
            let mut i = j - ((hi(y0) >> 20) & 0x7FF);
            if i > 16 {
                t = r;
                w = fnn * PIO2_2;
                r = t - w;
                w = fma(fnn, PIO2_2T, -((t - r) - w));
                y0 = r - w;
                i = j - ((hi(y0) >> 20) & 0x7FF);
                if i > 49 {
                    t = r;
                    w = fnn * PIO2_3;
                    r = t - w;
                    w = fma(fnn, PIO2_3T, -((t - r) - w));
                    y0 = r - w;
                }
            }
        }
        let y1 = (r - y0) - w;
        if hx < 0 {
            return (-n, -y0, -y1);
        }
        return (n, y0, y1);
    }
    if ix >= 0x7FF00000 {
        let v = x - x;
        return (0, v, v);
    }
    // all other (large) arguments: z = scalbn(|x|, ilogb(x) - 23)
    let e0 = (ix >> 20) - 1046;
    let mut z = from_words((ix as u32).wrapping_sub((e0 as u32) << 20), lo(x));
    let mut tx = [0.0f64; 3];
    for v in tx.iter_mut().take(2) {
        *v = (z as i32) as f64;
        z = (z - *v) * TWO24;
    }
    tx[2] = z;
    let mut nx = 3;
    while tx[nx - 1] == 0.0 {
        nx -= 1;
    }
    let (n, y0, y1) = kernel_rem_pio2(&tx, e0, nx);
    if hx < 0 {
        return (-n, -y0, -y1);
    }
    (n, y0, y1)
}

/// `__kernel_rem_pio2` with prec = 2 (64-bit) and ipio2 = two_over_pi, as V8 calls it.
fn kernel_rem_pio2(x: &[f64; 3], e0: i32, nx: usize) -> (i32, f64, f64) {
    const PIO2: [f64; 8] = [
        1.57079625129699707031e+00,
        7.54978941586159635335e-08,
        5.39030252995776476554e-15,
        3.28200341580791294123e-22,
        1.27065575308067607349e-29,
        1.22933308981111328932e-36,
        2.73370053816464559624e-44,
        2.16741683877804819444e-51,
    ];
    const TWO24: f64 = 1.67772160000000000000e+07;
    const TWON24: f64 = 5.96046447753906250000e-08;
    let ipio2 = &TWO_OVER_PI;

    let jk: i32 = 4; // init_jk[prec = 2]
    let jp = jk;
    let jx = nx as i32 - 1;
    let mut jv = (e0 - 3) / 24;
    if jv < 0 {
        jv = 0;
    }
    let mut q0 = e0 - 24 * (jv + 1);

    let mut f = [0.0f64; 20];
    let mut q = [0.0f64; 20];
    let mut fq = [0.0f64; 20];
    let mut iq = [0i32; 20];

    let mut j = jv - jx;
    let m = jx + jk;
    for i in 0..=m {
        f[i as usize] = if j < 0 { 0.0 } else { ipio2[j as usize] as f64 };
        j += 1;
    }
    for i in 0..=jk {
        let mut fw = 0.0;
        for j in 0..=jx {
            fw = fma(x[j as usize], f[(jx + i - j) as usize], fw);
        }
        q[i as usize] = fw;
    }

    let mut jz = jk;
    let (mut z, mut n, ih);
    'recompute: loop {
        // distill q[] into iq[] reversingly
        let mut i = 0i32;
        let mut j = jz;
        z = q[jz as usize];
        while j > 0 {
            let fw = ((TWON24 * z) as i32) as f64;
            iq[i as usize] = fma(-TWO24, fw, z) as i32;
            z = q[(j - 1) as usize] + fw;
            i += 1;
            j -= 1;
        }
        // compute n
        z = scalbn(z, q0);
        z = fma(-8.0, floor(z * 0.125), z);
        n = z as i32;
        z -= n as f64;
        let mut ihv = 0;
        if q0 > 0 {
            let i = iq[(jz - 1) as usize] >> (24 - q0);
            n += i;
            iq[(jz - 1) as usize] -= i << (24 - q0);
            ihv = iq[(jz - 1) as usize] >> (23 - q0);
        } else if q0 == 0 {
            ihv = iq[(jz - 1) as usize] >> 23;
        } else if z >= 0.5 {
            ihv = 2;
        }
        if ihv > 0 {
            n += 1;
            let mut carry = 0;
            for i in 0..jz as usize {
                let j = iq[i];
                if carry == 0 {
                    if j != 0 {
                        carry = 1;
                        iq[i] = 0x1000000 - j;
                    }
                } else {
                    iq[i] = 0xFFFFFF - j;
                }
            }
            if q0 > 0 {
                match q0 {
                    1 => iq[(jz - 1) as usize] &= 0x7FFFFF,
                    2 => iq[(jz - 1) as usize] &= 0x3FFFFF,
                    _ => {}
                }
            }
            if ihv == 2 {
                z = 1.0 - z;
                if carry != 0 {
                    z -= scalbn(1.0, q0);
                }
            }
        }
        // check if recomputation is needed
        if z == 0.0 {
            let mut j = 0;
            let mut i = jz - 1;
            while i >= jk {
                j |= iq[i as usize];
                i -= 1;
            }
            if j == 0 {
                let mut k = 1;
                while jk >= k && iq[(jk - k) as usize] == 0 {
                    k += 1;
                }
                for i in (jz + 1)..=(jz + k) {
                    f[(jx + i) as usize] = ipio2[(jv + i) as usize] as f64;
                    let mut fw = 0.0;
                    for j in 0..=jx {
                        fw = fma(x[j as usize], f[(jx + i - j) as usize], fw);
                    }
                    q[i as usize] = fw;
                }
                jz += k;
                continue 'recompute;
            }
        }
        ih = ihv;
        break;
    }

    // chop off zero terms
    if z == 0.0 {
        jz -= 1;
        q0 -= 24;
        while iq[jz as usize] == 0 {
            jz -= 1;
            q0 -= 24;
        }
    } else {
        z = scalbn(z, -q0);
        if z >= TWO24 {
            let fw = ((TWON24 * z) as i32) as f64;
            iq[jz as usize] = fma(-TWO24, fw, z) as i32;
            jz += 1;
            q0 += 24;
            iq[jz as usize] = fw as i32;
        } else {
            iq[jz as usize] = z as i32;
        }
    }

    // convert integer "bit" chunk to floating-point value
    let mut fw = scalbn(1.0, q0);
    let mut i = jz;
    while i >= 0 {
        q[i as usize] = fw * iq[i as usize] as f64;
        fw *= TWON24;
        i -= 1;
    }

    // compute PIo2[0,...,jp]*q[jz,...,0]
    let mut i = jz;
    while i >= 0 {
        let mut fw = 0.0;
        let mut k = 0;
        while k <= jp && k <= jz - i {
            fw = fma(PIO2[k as usize], q[(i + k) as usize], fw);
            k += 1;
        }
        fq[(jz - i) as usize] = fw;
        i -= 1;
    }

    // compress fq[] into y[] (prec 2)
    let mut fw = 0.0;
    let mut i = jz;
    while i >= 0 {
        fw += fq[i as usize];
        i -= 1;
    }
    let y0 = if ih == 0 { fw } else { -fw };
    fw = fq[0] - fw;
    for i in 1..=jz {
        fw += fq[i as usize];
    }
    let y1 = if ih == 0 { fw } else { -fw };
    (n & 7, y0, y1)
}

/// `__kernel_cos(x, y)` on [-pi/4, pi/4].
#[inline(always)]
fn k_cos(x: f64, y: f64) -> f64 {
    const C1: f64 = 4.16666666666666019037e-02;
    const C2: f64 = -1.38888888888741095749e-03;
    const C3: f64 = 2.48015872894767294178e-05;
    const C4: f64 = -2.75573143513906633035e-07;
    const C5: f64 = 2.08757232129817482790e-09;
    const C6: f64 = -1.13596475577881948265e-11;
    let ix = hi(x) & 0x7FFFFFFF;
    if ix < 0x3E400000 && x as i32 == 0 {
        return 1.0;
    }
    let z = x * x;
    let r = z * fma(z, fma(z, fma(z, fma(z, fma(z, C6, C5), C4), C3), C2), C1);
    if ix < 0x3FD33333 {
        1.0 - fma(0.5, z, -fma(z, r, -(x * y)))
    } else {
        let qx = if ix > 0x3FE90000 { 0.28125 } else { from_words((ix - 0x00200000) as u32, 0) };
        let iz = fma(0.5, z, -qx);
        let a = 1.0 - qx;
        a - (iz - fma(z, r, -(x * y)))
    }
}

/// `__kernel_sin(x, y, iy)` on [-pi/4, pi/4].
#[inline(always)]
fn k_sin(x: f64, y: f64, iy: i32) -> f64 {
    const S1: f64 = -1.66666666666666324348e-01;
    const S2: f64 = 8.33333333332248946124e-03;
    const S3: f64 = -1.98412698298579493134e-04;
    const S4: f64 = 2.75573137070700676789e-06;
    const S5: f64 = -2.50507602534068634195e-08;
    const S6: f64 = 1.58969099521155010221e-10;
    let ix = hi(x) & 0x7FFFFFFF;
    if ix < 0x3E400000 && x as i32 == 0 {
        return x;
    }
    let z = x * x;
    let v = z * x;
    let r = fma(z, fma(z, fma(z, fma(z, S6, S5), S4), S3), S2);
    if iy == 0 {
        fma(v, fma(z, r, S1), x)
    } else {
        x - fma(-v, S1, fma(z, fma(0.5, y, -(v * r)), -y))
    }
}

/// `__kernel_tan(x, y, k)` on [-pi/4, pi/4]: tan (k = 1) or -1/tan (k = -1).
fn k_tan(mut x: f64, mut y: f64, iy: i32) -> f64 {
    const T: [f64; 13] = [
        3.33333333333334091986e-01,
        1.33333333333201242699e-01,
        5.39682539762260521377e-02,
        2.18694882948595424599e-02,
        8.86323982359930005737e-03,
        3.59207910759131235356e-03,
        1.45620945432529025516e-03,
        5.88041240820264096874e-04,
        2.46463134818469906812e-04,
        7.81794442939557092300e-05,
        7.14072491382608190305e-05,
        -1.85586374855275456654e-05,
        2.59073051863633712884e-05,
    ];
    const PIO4: f64 = 7.85398163397448278999e-01;
    const PIO4LO: f64 = 3.06161699786838301793e-17;
    let hx = hi(x);
    let ix = hx & 0x7FFFFFFF;
    if ix < 0x3E300000 && x as i32 == 0 {
        if ((ix as u32 | lo(x)) | (iy + 1) as u32) == 0 {
            return 1.0 / abs(x);
        } else if iy == 1 {
            return x;
        } else {
            let w = x + y;
            let z = with_lo(w, 0);
            let v = y - (z - x);
            let a = -1.0 / w;
            let t = with_lo(a, 0);
            let s = fma(t, z, 1.0);
            return fma(a, fma(t, v, s), t);
        }
    }
    if ix >= 0x3FE59428 {
        if hx < 0 {
            x = -x;
            y = -y;
        }
        let z = PIO4 - x;
        let w = PIO4LO - y;
        x = z + w;
        y = 0.0;
    }
    let z = x * x;
    let w = z * z;
    let mut r = fma(w, fma(w, fma(w, fma(w, fma(w, T[11], T[9]), T[7]), T[5]), T[3]), T[1]);
    let v = z * fma(w, fma(w, fma(w, fma(w, fma(w, T[12], T[10]), T[8]), T[6]), T[4]), T[2]);
    let s = z * x;
    r = fma(z, fma(s, r + v, y), y);
    r = fma(T[0], s, r);
    let w = x + r;
    if ix >= 0x3FE59428 {
        let v = iy as f64;
        return ((1 - ((hx >> 30) & 2)) as f64) * fma(-2.0, x - (w * w / (w + v) - r), v);
    }
    if iy == 1 {
        w
    } else {
        let z = with_lo(w, 0);
        let v = r - (z - x);
        let a = -1.0 / w;
        let t = with_lo(a, 0);
        let s = fma(t, z, 1.0);
        fma(a, fma(t, v, s), t)
    }
}

// ---------------------------------------------------------------------------------------------------------------------
// Public transcendental functions

#[inline(always)]
fn sin_impl(x: f64) -> f64 {
    let ix = hi(x) & 0x7FFFFFFF;
    if ix <= 0x3FE921FB {
        k_sin(x, 0.0, 0)
    } else if ix >= 0x7FF00000 {
        x - x
    } else {
        let (n, y0, y1) = rem_pio2(x);
        match n & 3 {
            0 => k_sin(y0, y1, 1),
            1 => k_cos(y0, y1),
            2 => -k_sin(y0, y1, 1),
            _ => -k_cos(y0, y1),
        }
    }
}

#[inline(always)]
fn cos_impl(x: f64) -> f64 {
    let ix = hi(x) & 0x7FFFFFFF;
    if ix <= 0x3FE921FB {
        k_cos(x, 0.0)
    } else if ix >= 0x7FF00000 {
        x - x
    } else {
        let (n, y0, y1) = rem_pio2(x);
        match n & 3 {
            0 => k_cos(y0, y1),
            1 => -k_sin(y0, y1, 1),
            2 => -k_cos(y0, y1),
            _ => k_sin(y0, y1, 1),
        }
    }
}

#[inline(always)]
fn tan_impl(x: f64) -> f64 {
    let ix = hi(x) & 0x7FFFFFFF;
    if ix <= 0x3FE921FB {
        k_tan(x, 0.0, 1)
    } else if ix >= 0x7FF00000 {
        x - x
    } else {
        let (n, y0, y1) = rem_pio2(x);
        k_tan(y0, y1, 1 - ((n & 1) << 1))
    }
}

const PS0: f64 = 1.66666666666666657415e-01;
const PS1: f64 = -3.25565818622400915405e-01;
const PS2: f64 = 2.01212532134862925881e-01;
const PS3: f64 = -4.00555345006794114027e-02;
const PS4: f64 = 7.91534994289814532176e-04;
const PS5: f64 = 3.47933107596021167570e-05;
const QS1: f64 = -2.40339491173441421878e+00;
const QS2: f64 = 2.02094576023350569471e+00;
const QS3: f64 = -6.88283971605453293030e-01;
const QS4: f64 = 7.70381505559019352791e-02;
const PIO2_HI: f64 = 1.57079632679489655800e+00;
const PIO2_LO: f64 = 6.12323399573676603587e-17;

#[inline(always)]
fn asin_p(z: f64) -> f64 {
    z * fma(z, fma(z, fma(z, fma(z, fma(z, PS5, PS4), PS3), PS2), PS1), PS0)
}
#[inline(always)]
fn asin_q(z: f64) -> f64 {
    fma(z, fma(z, fma(z, fma(z, QS4, QS3), QS2), QS1), 1.0)
}

#[inline(always)]
fn acos_impl(x: f64) -> f64 {
    const PI: f64 = 3.14159265358979311600e+00;
    let hx = hi(x);
    let ix = hx & 0x7FFFFFFF;
    if ix >= 0x3FF00000 {
        if ((ix - 0x3FF00000) as u32 | lo(x)) == 0 {
            return if hx > 0 { 0.0 } else { fma(2.0, PIO2_LO, PI) };
        }
        return f64::NAN;
    }
    if ix < 0x3FE00000 {
        if ix <= 0x3C600000 {
            return PIO2_HI + PIO2_LO;
        }
        let z = x * x;
        let r = asin_p(z) / asin_q(z);
        PIO2_HI - (x - fma(-x, r, PIO2_LO))
    } else if hx < 0 {
        let z = (1.0 + x) * 0.5;
        let p = asin_p(z);
        let q = asin_q(z);
        let s = sqrt(z);
        let r = p / q;
        let w = fma(r, s, -PIO2_LO);
        fma(-2.0, s + w, PI)
    } else {
        let z = (1.0 - x) * 0.5;
        let s = sqrt(z);
        let df = with_lo(s, 0);
        let c = fma(-df, df, z) / (s + df);
        let p = asin_p(z);
        let q = asin_q(z);
        let r = p / q;
        let w = fma(r, s, c);
        2.0 * (df + w)
    }
}

#[inline(always)]
fn asin_impl(x: f64) -> f64 {
    const PIO4_HI: f64 = 7.85398163397448278999e-01;
    let hx = hi(x);
    let ix = hx & 0x7FFFFFFF;
    if ix >= 0x3FF00000 {
        if ((ix - 0x3FF00000) as u32 | lo(x)) == 0 {
            return fma(x, PIO2_HI, x * PIO2_LO);
        }
        return f64::NAN;
    } else if ix < 0x3FE00000 {
        let mut t = 0.0;
        if ix < 0x3E400000 {
            if 1.0e300 + x > 1.0 {
                return x;
            }
        } else {
            t = x * x;
        }
        let w = asin_p(t) / asin_q(t);
        return fma(x, w, x);
    }
    let w = 1.0 - abs(x);
    let mut t = w * 0.5;
    let mut p = asin_p(t);
    let mut q = asin_q(t);
    let s = sqrt(t);
    if ix >= 0x3FEF3333 {
        let w = p / q;
        t = PIO2_HI - fma(2.0, fma(s, w, s), -PIO2_LO);
    } else {
        let w = with_lo(s, 0);
        let c = fma(-w, w, t) / (s + w);
        let r = p / q;
        p = fma(2.0 * s, r, -fma(-2.0, c, PIO2_LO));
        q = fma(-2.0, w, PIO4_HI);
        t = PIO4_HI - (p - q);
    }
    if hx > 0 {
        t
    } else {
        -t
    }
}

#[inline(always)]
fn atan_impl(x: f64) -> f64 {
    const ATANHI: [f64; 4] = [
        4.63647609000806093515e-01,
        7.85398163397448278999e-01,
        9.82793723247329054082e-01,
        1.57079632679489655800e+00,
    ];
    const ATANLO: [f64; 4] = [
        2.26987774529616870924e-17,
        3.06161699786838301793e-17,
        1.39033110312309984516e-17,
        6.12323399573676603587e-17,
    ];
    const AT: [f64; 11] = [
        3.33333333333329318027e-01,
        -1.99999999998764832476e-01,
        1.42857142725034663711e-01,
        -1.11111104054623557880e-01,
        9.09088713343650656196e-02,
        -7.69187620504482999495e-02,
        6.66107313738753120669e-02,
        -5.83357013379057348645e-02,
        4.97687799461593236017e-02,
        -3.65315727442169155270e-02,
        1.62858201153657823623e-02,
    ];
    let mut x = x;
    let hx = hi(x);
    let ix = hx & 0x7FFFFFFF;
    if ix >= 0x44100000 {
        if ix > 0x7FF00000 || (ix == 0x7FF00000 && lo(x) != 0) {
            return x + x;
        }
        return if hx > 0 { ATANHI[3] + ATANLO[3] } else { -ATANHI[3] - ATANLO[3] };
    }
    let id: i32;
    if ix < 0x3FDC0000 {
        if ix < 0x3E400000 && 1.0e300 + x > 1.0 {
            return x;
        }
        id = -1;
    } else {
        x = abs(x);
        if ix < 0x3FF30000 {
            if ix < 0x3FE60000 {
                id = 0;
                x = fma(2.0, x, -1.0) / (2.0 + x);
            } else {
                id = 1;
                x = (x - 1.0) / (x + 1.0);
            }
        } else if ix < 0x40038000 {
            id = 2;
            x = (x - 1.5) / fma(1.5, x, 1.0);
        } else {
            id = 3;
            x = -1.0 / x;
        }
    }
    let z = x * x;
    let w = z * z;
    let s1 = z * fma(w, fma(w, fma(w, fma(w, fma(w, AT[10], AT[8]), AT[6]), AT[4]), AT[2]), AT[0]);
    let s2 = w * fma(w, fma(w, fma(w, fma(w, AT[9], AT[7]), AT[5]), AT[3]), AT[1]);
    if id < 0 {
        fma(-x, s1 + s2, x)
    } else {
        let id = id as usize;
        let z = ATANHI[id] - (fma(x, s1 + s2, -ATANLO[id]) - x);
        if hx < 0 {
            -z
        } else {
            z
        }
    }
}

#[inline(always)]
fn atan2_impl(y: f64, x: f64) -> f64 {
    const TINY: f64 = 1.0e-300;
    const PI_O_4: f64 = 7.8539816339744827900E-01;
    const PI_O_2: f64 = 1.5707963267948965580E+00;
    const PI: f64 = 3.1415926535897931160E+00;
    const PI_LO: f64 = 1.2246467991473531772E-16;
    let hx = hi(x);
    let lx = lo(x);
    let ix = hx & 0x7FFFFFFF;
    let hy = hi(y);
    let ly = lo(y);
    let iy = hy & 0x7FFFFFFF;
    if (ix | ((lx | lx.wrapping_neg()) >> 31) as i32) > 0x7FF00000
        || (iy | ((ly | ly.wrapping_neg()) >> 31) as i32) > 0x7FF00000
    {
        return x + y; // NaN
    }
    if (hx.wrapping_sub(0x3FF00000) as u32 | lx) == 0 {
        return atan_impl(y); // x = 1.0
    }
    let mut m = ((hy >> 31) & 1) | ((hx >> 30) & 2);
    if (iy as u32 | ly) == 0 {
        match m {
            0 | 1 => return y,
            2 => return PI + TINY,
            _ => return -PI - TINY,
        }
    }
    if (ix as u32 | lx) == 0 {
        return if hy < 0 { -PI_O_2 - TINY } else { PI_O_2 + TINY };
    }
    if ix == 0x7FF00000 {
        if iy == 0x7FF00000 {
            return match m {
                0 => PI_O_4 + TINY,
                1 => -PI_O_4 - TINY,
                2 => fma(3.0, PI_O_4, TINY),
                _ => fma(-3.0, PI_O_4, -TINY),
            };
        } else {
            return match m {
                0 => 0.0,
                1 => -0.0,
                2 => PI + TINY,
                _ => -PI - TINY,
            };
        }
    }
    if iy == 0x7FF00000 {
        return if hy < 0 { -PI_O_2 - TINY } else { PI_O_2 + TINY };
    }
    let k = (iy - ix) >> 20;
    let z;
    if k > 60 {
        z = fma(0.5, PI_LO, PI_O_2);
        m &= 1;
    } else if hx < 0 && k < -60 {
        z = 0.0;
    } else {
        z = atan_impl(abs(y / x));
    }
    match m {
        0 => z,
        1 => -z,
        2 => PI - (z - PI_LO),
        _ => (z - PI_LO) - PI,
    }
}

#[inline(always)]
fn exp_impl(x: f64) -> f64 {
    const HALF: [f64; 2] = [0.5, -0.5];
    const O_THRESHOLD: f64 = 7.09782712893383973096e+02;
    const U_THRESHOLD: f64 = -7.45133219101941108420e+02;
    const LN2HI: [f64; 2] = [6.93147180369123816490e-01, -6.93147180369123816490e-01];
    const LN2LO: [f64; 2] = [1.90821492927058770002e-10, -1.90821492927058770002e-10];
    const INVLN2: f64 = 1.44269504088896338700e+00;
    const P1: f64 = 1.66666666666666019037e-01;
    const P2: f64 = -2.77777777770155933842e-03;
    const P3: f64 = 6.61375632143793436117e-05;
    const P4: f64 = -1.65339022054652515390e-06;
    const P5: f64 = 4.13813679705723846039e-08;
    const E: f64 = 2.718281828459045;
    const HUGE: f64 = 1.0e+300;
    const TWOM1000: f64 = 9.33263618503218878990e-302;
    const TWO1023: f64 = 8.988465674311579539e307;

    let mut x = x;
    let mut hx = hi(x) as u32;
    let xsb = ((hx >> 31) & 1) as usize;
    hx &= 0x7FFFFFFF;
    let (mut hi_, mut lo_) = (0.0, 0.0);
    let mut k: i32 = 0;

    if hx >= 0x40862E42 {
        if hx >= 0x7FF00000 {
            if ((hx & 0xFFFFF) | lo(x)) != 0 {
                return x + x;
            }
            return if xsb == 0 { x } else { 0.0 };
        }
        if x > O_THRESHOLD {
            return HUGE * HUGE;
        }
        if x < U_THRESHOLD {
            return TWOM1000 * TWOM1000;
        }
    }
    if hx > 0x3FD62E42 {
        if hx < 0x3FF0A2B2 {
            if x == 1.0 {
                return E;
            }
            hi_ = x - LN2HI[xsb];
            lo_ = LN2LO[xsb];
            k = 1 - xsb as i32 - xsb as i32;
        } else {
            k = fma(INVLN2, x, HALF[xsb]) as i32;
            let t = k as f64;
            hi_ = fma(-t, LN2HI[0], x);
            lo_ = t * LN2LO[0];
        }
        x = hi_ - lo_;
    } else if hx < 0x3E300000 {
        if HUGE + x > 1.0 {
            return 1.0 + x;
        }
    } else {
        k = 0;
    }
    let t = x * x;
    let twopk = if k >= -1021 {
        from_words(0x3FF00000u32.wrapping_add((k as u32) << 20), 0)
    } else {
        from_words(0x3FF00000u32.wrapping_add(((k + 1000) as u32) << 20), 0)
    };
    let c = fma(-t, fma(t, fma(t, fma(t, fma(t, P5, P4), P3), P2), P1), x);
    let y;
    if k == 0 {
        return 1.0 - ((x * c) / (c - 2.0) - x);
    } else {
        y = 1.0 - ((lo_ - (x * c) / (2.0 - c)) - hi_);
    }
    if k >= -1021 {
        if k == 1024 {
            return y * 2.0 * TWO1023;
        }
        y * twopk
    } else {
        y * twopk * TWOM1000
    }
}

const LN2_HI: f64 = 6.93147180369123816490e-01;
const LN2_LO: f64 = 1.90821492927058770002e-10;
const TWO54: f64 = 1.80143985094819840000e+16;
const LG1: f64 = 6.666666666666735130e-01;
const LG2: f64 = 3.999999999940941908e-01;
const LG3: f64 = 2.857142874366239149e-01;
const LG4: f64 = 2.222219843214978396e-01;
const LG5: f64 = 1.818357216161805012e-01;
const LG6: f64 = 1.531383769920937332e-01;
const LG7: f64 = 1.479819860511658591e-01;

#[inline(always)]
fn log_impl(x: f64) -> f64 {
    let mut x = x;
    let mut hx = hi(x);
    let lx = lo(x);
    let mut k: i32 = 0;
    if hx < 0x00100000 {
        if ((hx & 0x7FFFFFFF) as u32 | lx) == 0 {
            return f64::NEG_INFINITY;
        }
        if hx < 0 {
            return f64::NAN;
        }
        k -= 54;
        x *= TWO54;
        hx = hi(x);
    }
    if hx >= 0x7FF00000 {
        return x + x;
    }
    k += (hx >> 20) - 1023;
    hx &= 0x000FFFFF;
    let i = (hx + 0x95F64) & 0x100000;
    x = with_hi(x, (hx | (i ^ 0x3FF00000)) as u32);
    k += i >> 20;
    let f = x - 1.0;
    if (0x000FFFFF & (2 + hx)) < 3 {
        if f == 0.0 {
            if k == 0 {
                return 0.0;
            }
            let dk = k as f64;
            return fma(dk, LN2_HI, dk * LN2_LO);
        }
        let r = f * f * fma(-0.33333333333333333, f, 0.5);
        if k == 0 {
            return f - r;
        }
        let dk = k as f64;
        return fma(dk, LN2_HI, -(fma(-dk, LN2_LO, r) - f));
    }
    let s = f / (2.0 + f);
    let dk = k as f64;
    let z = s * s;
    let mut i = hx - 0x6147A;
    let w = z * z;
    let j = 0x6B851 - hx;
    let t1 = w * fma(w, fma(w, LG6, LG4), LG2);
    let t2 = z * fma(w, fma(w, fma(w, LG7, LG5), LG3), LG1);
    i |= j;
    let r = t2 + t1;
    if i > 0 {
        let hfsq = 0.5 * f * f;
        if k == 0 {
            f - fma(-s, hfsq + r, hfsq)
        } else {
            fma(dk, LN2_HI, -((hfsq - fma(s, hfsq + r, dk * LN2_LO)) - f))
        }
    } else if k == 0 {
        fma(-s, f - r, f)
    } else {
        fma(dk, LN2_HI, -(fma(s, f - r, -(dk * LN2_LO)) - f))
    }
}

#[inline(always)]
fn log2_impl(x: f64) -> f64 {
    const IVLN2HI: f64 = 1.44269504072144627571e+00;
    const IVLN2LO: f64 = 1.67517131648865118353e-10;
    let mut x = x;
    let mut hx = hi(x);
    let lx = lo(x);
    let mut k: i32 = 0;
    if hx < 0x00100000 {
        if ((hx & 0x7FFFFFFF) as u32 | lx) == 0 {
            return f64::NEG_INFINITY;
        }
        if hx < 0 {
            return f64::NAN;
        }
        k -= 54;
        x *= TWO54;
        hx = hi(x);
    }
    if hx >= 0x7FF00000 {
        return x + x;
    }
    if hx == 0x3FF00000 && lx == 0 {
        return 0.0;
    }
    k += (hx >> 20) - 1023;
    hx &= 0x000FFFFF;
    let i = (hx + 0x95F64) & 0x100000;
    x = with_hi(x, (hx | (i ^ 0x3FF00000)) as u32);
    k += i >> 20;
    let y = k as f64;
    let f = x - 1.0;
    let hfsq = 0.5 * f * f;
    // k_log1p(f)
    let r = {
        let s = f / (2.0 + f);
        let z = s * s;
        let w = z * z;
        let t1 = w * fma(w, fma(w, LG6, LG4), LG2);
        let t2 = z * fma(w, fma(w, fma(w, LG7, LG5), LG3), LG1);
        let rr = t2 + t1;
        let hfsq = 0.5 * f * f;
        s * (hfsq + rr)
    };
    let hi_ = with_lo(f - hfsq, 0);
    let lo_ = (f - hi_) - hfsq + r;
    let mut val_hi = hi_ * IVLN2HI;
    let mut val_lo = fma(lo_ + hi_, IVLN2LO, lo_ * IVLN2HI);
    let w = y + val_hi;
    val_lo += (y - w) + val_hi;
    val_hi = w;
    val_lo + val_hi
}

/// fdlibm `expm1` (used by [`tanh`]).
fn expm1(x: f64) -> f64 {
    const O_THRESHOLD: f64 = 7.09782712893383973096e+02;
    const INVLN2: f64 = 1.44269504088896338700e+00;
    const Q1: f64 = -3.33333333333331316428e-02;
    const Q2: f64 = 1.58730158725481460165e-03;
    const Q3: f64 = -7.93650757867487942473e-05;
    const Q4: f64 = 4.00821782732936239552e-06;
    const Q5: f64 = -2.01099218183624371326e-07;
    const HUGE: f64 = 1.0e+300;
    const TINY: f64 = 1.0e-300;

    let mut x = x;
    let mut hx = hi(x) as u32;
    let xsb = hx & 0x80000000;
    hx &= 0x7FFFFFFF;
    let k: i32;
    let mut c = 0.0;

    if hx >= 0x4043687A {
        if hx >= 0x40862E42 {
            if hx >= 0x7FF00000 {
                if ((hx & 0xFFFFF) | lo(x)) != 0 {
                    return x + x;
                }
                return if xsb == 0 { x } else { -1.0 };
            }
            if x > O_THRESHOLD {
                return HUGE * HUGE;
            }
        }
        if xsb != 0 && x + TINY < 0.0 {
            return TINY - 1.0;
        }
    }
    if hx > 0x3FD62E42 {
        let (hi_, lo_);
        if hx < 0x3FF0A2B2 {
            if xsb == 0 {
                hi_ = x - LN2_HI;
                lo_ = LN2_LO;
                k = 1;
            } else {
                hi_ = x + LN2_HI;
                lo_ = -LN2_LO;
                k = -1;
            }
        } else {
            k = fma(INVLN2, x, if xsb == 0 { 0.5 } else { -0.5 }) as i32;
            let t = k as f64;
            hi_ = fma(-t, LN2_HI, x);
            lo_ = t * LN2_LO;
        }
        x = hi_ - lo_;
        c = (hi_ - x) - lo_;
    } else if hx < 0x3C900000 {
        let t = HUGE + x;
        return x - (t - (HUGE + x));
    } else {
        k = 0;
    }
    let hfx = 0.5 * x;
    let hxs = x * hfx;
    let r1 = fma(hxs, fma(hxs, fma(hxs, fma(hxs, fma(hxs, Q5, Q4), Q3), Q2), Q1), 1.0);
    let t = fma(-r1, hfx, 3.0);
    let mut e = hxs * ((r1 - t) / fma(-x, t, 6.0));
    if k == 0 {
        return x - fma(x, e, -hxs);
    }
    let twopk = from_words(0x3FF00000u32.wrapping_add((k as u32) << 20), 0);
    e = fma(x, e - c, -c);
    e -= hxs;
    if k == -1 {
        return fma(0.5, x - e, -0.5);
    }
    if k == 1 {
        if x < -0.25 {
            return -2.0 * (e - (x + 0.5));
        } else {
            return fma(2.0, x - e, 1.0);
        }
    }
    if k <= -2 || k > 56 {
        let mut y = 1.0 - (e - x);
        if k == 1024 {
            y = y * 2.0 * 8.98846567431158e+307;
        } else {
            y *= twopk;
        }
        return y - 1.0;
    }
    let mut y;
    if k < 20 {
        let t = with_hi(1.0, 0x3FF00000 - (0x200000u32 >> k));
        y = t - (e - x);
        y *= twopk;
    } else {
        let t = with_hi(1.0, ((0x3FF - k) << 20) as u32);
        y = x - (e + t);
        y += 1.0;
        y *= twopk;
    }
    y
}

#[inline(always)]
fn tanh_impl(x: f64) -> f64 {
    const TINY: f64 = 1.0e-300;
    let jx = hi(x);
    let ix = jx & 0x7FFFFFFF;
    if ix >= 0x7FF00000 {
        return if jx >= 0 { 1.0 / x + 1.0 } else { 1.0 / x - 1.0 };
    }
    let z;
    if ix < 0x40360000 {
        if ix < 0x3E300000 && 1.0e300 + x > 1.0 {
            return x;
        }
        if ix >= 0x3FF00000 {
            let t = expm1(2.0 * abs(x));
            z = 1.0 - 2.0 / (t + 2.0);
        } else {
            let t = expm1(-2.0 * abs(x));
            z = -t / (t + 2.0);
        }
    } else {
        z = 1.0 - TINY;
    }
    if jx >= 0 {
        z
    } else {
        -z
    }
}

// ---------------------------------------------------------------------------------------------------------------------
// pow

#[cfg(feature = "v8-arm64-fma")]
mod host {
    extern "C" {
        /// The host C library's `pow` (what V8's `std::pow` resolves to).
        pub fn pow(x: f64, y: f64) -> f64;
    }
}

/// V8 `math::pow` wrapper around `std::pow` (see [`pow`]).
#[inline(always)]
fn pow_impl(x: f64, y: f64) -> f64 {
    if y.is_nan() {
        return f64::NAN;
    }
    if !is_finite(y) && (x == 1.0 || x == -1.0) {
        return f64::NAN;
    }
    // x is NaN: std::pow distinguishes quiet / signaling NaN; every NaN is the same JS value.
    if y == 2.0 {
        return x * x;
    } else if y == 0.5 {
        if x.is_infinite() {
            return f64::INFINITY;
        }
        return sqrt(x + 0.0); // +0 so that (-0) ** 0.5 is +0
    }
    #[cfg(feature = "v8-arm64-fma")]
    {
        // Called through an opaque pointer: LLVM knows `pow` as a libm builtin and, once this is inlined with a
        // constant base, rewrites pow(2, y) to exp2(y) etc., which differs from the host pow in the last bit.
        let f = core::hint::black_box(host::pow as unsafe extern "C" fn(f64, f64) -> f64);
        // SAFETY: plain C library function on two doubles.
        unsafe { f(x, y) }
    }
    #[cfg(not(feature = "v8-arm64-fma"))]
    {
        legacy_pow(x, y)
    }
}

/// V8's `base::ieee754::legacy::pow` (fdlibm `e_pow.c`; what `Math.pow` computes with `--no-use-std-math-pow`). Note
/// fdlibm's `(±1) ** ±Infinity = NaN` (the ES5 result) is handled by [`pow`] before it gets here.
pub fn legacy_pow(x: f64, y: f64) -> f64 {
    const BP: [f64; 2] = [1.0, 1.5];
    const DP_H: [f64; 2] = [0.0, 5.84962487220764160156e-01];
    const DP_L: [f64; 2] = [0.0, 1.35003920212974897128e-08];
    const TWO53: f64 = 9007199254740992.0;
    const HUGE: f64 = 1.0e300;
    const TINY: f64 = 1.0e-300;
    const L1: f64 = 5.99999999999994648725e-01;
    const L2: f64 = 4.28571428578550184252e-01;
    const L3: f64 = 3.33333329818377432918e-01;
    const L4: f64 = 2.72728123808534006489e-01;
    const L5: f64 = 2.30660745775561754067e-01;
    const L6: f64 = 2.06975017800338417784e-01;
    const P1: f64 = 1.66666666666666019037e-01;
    const P2: f64 = -2.77777777770155933842e-03;
    const P3: f64 = 6.61375632143793436117e-05;
    const P4: f64 = -1.65339022054652515390e-06;
    const P5: f64 = 4.13813679705723846039e-08;
    const LG2: f64 = 6.93147180559945286227e-01;
    const LG2_H: f64 = 6.93147182464599609375e-01;
    const LG2_L: f64 = -1.90465429995776804525e-09;
    const OVT: f64 = 8.0085662595372944372e-0017;
    const CP: f64 = 9.61796693925975554329e-01;
    const CP_H: f64 = 9.61796700954437255859e-01;
    const CP_L: f64 = -7.02846165095275826516e-09;
    const IVLN2: f64 = 1.44269504088896338700e+00;
    const IVLN2_H: f64 = 1.44269502162933349609e+00;
    const IVLN2_L: f64 = 1.92596299112661746887e-08;

    let hx = hi(x);
    let lx = lo(x);
    let hy = hi(y);
    let ly = lo(y);
    let mut ix = hx & 0x7fffffff;
    let iy = hy & 0x7fffffff;

    if (iy as u32 | ly) == 0 {
        return 1.0;
    }
    if ix > 0x7ff00000 || (ix == 0x7ff00000 && lx != 0) || iy > 0x7ff00000 || (iy == 0x7ff00000 && ly != 0) {
        return x + y;
    }
    let mut yisint = 0;
    if hx < 0 {
        if iy >= 0x43400000 {
            yisint = 2;
        } else if iy >= 0x3ff00000 {
            let k = (iy >> 20) - 0x3ff;
            if k > 20 {
                let j = (ly >> (52 - k)) as i32;
                if j.wrapping_shl((52 - k) as u32) == ly as i32 {
                    yisint = 2 - (j & 1);
                }
            } else if ly == 0 {
                let j = iy >> (20 - k);
                if (j << (20 - k)) == iy {
                    yisint = 2 - (j & 1);
                }
            }
        }
    }
    if ly == 0 {
        if iy == 0x7ff00000 {
            if ((ix - 0x3ff00000) as u32 | lx) == 0 {
                return y - y;
            } else if ix >= 0x3ff00000 {
                return if hy >= 0 { y } else { 0.0 };
            } else {
                return if hy < 0 { -y } else { 0.0 };
            }
        }
        if iy == 0x3ff00000 {
            return if hy < 0 { 1.0 / x } else { x };
        }
        if hy == 0x40000000 {
            return x * x;
        }
        if hy == 0x3fe00000 && hx >= 0 {
            return sqrt(x);
        }
    }
    let mut ax = abs(x);
    if lx == 0 && (ix == 0x7ff00000 || ix == 0 || ix == 0x3ff00000) {
        let mut z = ax;
        if hy < 0 {
            z = 1.0 / z;
        }
        if hx < 0 {
            if ((ix - 0x3ff00000) | yisint) == 0 {
                z = f64::NAN;
            } else if yisint == 1 {
                z = -z;
            }
        }
        return z;
    }
    let mut n = (hx >> 31) + 1;
    if (n | yisint) == 0 {
        return f64::NAN;
    }
    let mut s = 1.0;
    if (n | (yisint - 1)) == 0 {
        s = -1.0;
    }
    let (t1, t2);
    if iy > 0x41e00000 {
        if iy > 0x43f00000 {
            if ix <= 0x3fefffff {
                return if hy < 0 { HUGE * HUGE } else { TINY * TINY };
            }
            if ix >= 0x3ff00000 {
                return if hy > 0 { HUGE * HUGE } else { TINY * TINY };
            }
        }
        if ix < 0x3fefffff {
            return if hy < 0 { s * HUGE * HUGE } else { s * TINY * TINY };
        }
        if ix > 0x3ff00000 {
            return if hy > 0 { s * HUGE * HUGE } else { s * TINY * TINY };
        }
        let t = ax - 1.0;
        let w = (t * t) * fma(-t, fma(-t, 0.25, 0.3333333333333333333333), 0.5);
        let u = IVLN2_H * t;
        let v = fma(t, IVLN2_L, -(w * IVLN2));
        t1 = with_lo(u + v, 0);
        t2 = v - (t1 - u);
    } else {
        n = 0;
        if ix < 0x00100000 {
            ax *= TWO53;
            n -= 53;
            ix = hi(ax);
        }
        n += (ix >> 20) - 0x3ff;
        let j = ix & 0x000fffff;
        ix = j | 0x3ff00000;
        let k: usize;
        if j <= 0x3988E {
            k = 0;
        } else if j < 0xBB67A {
            k = 1;
        } else {
            k = 0;
            n += 1;
            ix -= 0x00100000;
        }
        ax = with_hi(ax, ix as u32);
        let mut u = ax - BP[k];
        let mut v = 1.0 / (ax + BP[k]);
        let ss = u * v;
        let s_h = with_lo(ss, 0);
        let mut t_h = from_words((((ix >> 1) | 0x20000000) + 0x00080000 + ((k as i32) << 18)) as u32, 0);
        let mut t_l = ax - (t_h - BP[k]);
        let s_l = v * fma(-s_h, t_l, fma(-s_h, t_h, u));
        let mut s2 = ss * ss;
        let mut r = s2 * s2 * fma(s2, fma(s2, fma(s2, fma(s2, fma(s2, L6, L5), L4), L3), L2), L1);
        r = fma(s_l, s_h + ss, r);
        s2 = s_h * s_h;
        t_h = with_lo(3.0 + s2 + r, 0);
        t_l = r - ((t_h - 3.0) - s2);
        u = s_h * t_h;
        v = fma(s_l, t_h, t_l * ss);
        let p_h = with_lo(u + v, 0);
        let p_l = v - (p_h - u);
        let z_h = CP_H * p_h;
        let z_l = fma(CP_L, p_h, p_l * CP) + DP_L[k];
        let t = n as f64;
        t1 = with_lo(((z_h + z_l) + DP_H[k]) + t, 0);
        t2 = z_l - (((t1 - t) - DP_H[k]) - z_h);
    }
    let y1 = with_lo(y, 0);
    let p_l = fma(y - y1, t1, y * t2);
    let mut p_h = y1 * t1;
    let mut z = p_l + p_h;
    let mut j = hi(z);
    let i = lo(z);
    if j >= 0x40900000 {
        if ((j - 0x40900000) as u32 | i) != 0 {
            return s * HUGE * HUGE;
        } else if p_l + OVT > z - p_h {
            return s * HUGE * HUGE;
        }
    } else if (j & 0x7fffffff) >= 0x4090cc00 {
        if ((j as u32).wrapping_sub(0xc090cc00) | i) != 0 {
            return s * TINY * TINY;
        } else if p_l <= z - p_h {
            return s * TINY * TINY;
        }
    }
    let i = j & 0x7fffffff;
    let mut k = (i >> 20) - 0x3ff;
    n = 0;
    if i > 0x3fe00000 {
        n = j + (0x00100000 >> (k + 1));
        k = ((n & 0x7fffffff) >> 20) - 0x3ff;
        let t = from_words((n & !(0x000fffff >> k)) as u32, 0);
        n = ((n & 0x000fffff) | 0x00100000) >> (20 - k);
        if j < 0 {
            n = -n;
        }
        p_h -= t;
    }
    let t = with_lo(p_l + p_h, 0);
    let u = t * LG2_H;
    let v = fma(p_l - (t - p_h), LG2, t * LG2_L);
    z = u + v;
    let w = v - (z - u);
    let t = z * z;
    let t1 = fma(-t, fma(t, fma(t, fma(t, fma(t, P5, P4), P3), P2), P1), z);
    let r = (z * t1) / ((t1 - 2.0) - fma(z, w, w));
    z = 1.0 - (r - z);
    j = hi(z);
    j = j.wrapping_add((n as u32).wrapping_shl(20) as i32);
    if (j >> 20) <= 0 {
        z = scalbn(z, n);
    } else {
        let tmp = hi(z);
        z = with_hi(z, tmp.wrapping_add((n as u32).wrapping_shl(20) as i32) as u32);
    }
    s * z
}


// ---------------------------------------------------------------------------------------------------------------------
// Public transcendental entry points and the `host-math` backend
//
// With the `host-math` feature (wasm32 only) every transcendental below is imported from the embedding JS instead
// (import module `gokyuzu_math`, names `gk_*`: deliberately not `sin`/`pow`, so LLVM cannot recognise and fold them),
// so the shipped WASM computes with the very same `Math.*` as the JS it runs next to. sqrt, hypot and the exact
// helpers stay local (they are exact / platform independent).

#[cfg(all(feature = "host-math", not(target_arch = "wasm32")))]
compile_error!("feature `host-math` imports Math.* from JS and is only supported on wasm32");
#[cfg(all(feature = "host-math", feature = "v8-arm64-fma"))]
compile_error!("features `host-math` and `v8-arm64-fma` are mutually exclusive");

#[cfg(feature = "host-math")]
mod host_math {
    #[link(wasm_import_module = "gokyuzu_math")]
    extern "C" {
        pub fn gk_sin(x: f64) -> f64;
        pub fn gk_cos(x: f64) -> f64;
        pub fn gk_tan(x: f64) -> f64;
        pub fn gk_asin(x: f64) -> f64;
        pub fn gk_acos(x: f64) -> f64;
        pub fn gk_atan(x: f64) -> f64;
        pub fn gk_atan2(y: f64, x: f64) -> f64;
        pub fn gk_exp(x: f64) -> f64;
        pub fn gk_log(x: f64) -> f64;
        pub fn gk_log2(x: f64) -> f64;
        pub fn gk_tanh(x: f64) -> f64;
        pub fn gk_pow(x: f64, y: f64) -> f64;
    }
}

macro_rules! js_math_fn {
    ($(#[$doc:meta])* $name:ident, $imp:ident, $gk:ident, ($($a:ident),*)) => {
        $(#[$doc])*
        #[inline]
        pub fn $name($($a: f64),*) -> f64 {
            #[cfg(feature = "host-math")]
            {
                // SAFETY: imported pure JS function on doubles.
                unsafe { host_math::$gk($($a),*) }
            }
            #[cfg(not(feature = "host-math"))]
            {
                $imp($($a),*)
            }
        }
    };
}

js_math_fn!(/// `Math.sin`.
    sin, sin_impl, gk_sin, (x));
js_math_fn!(/// `Math.cos`.
    cos, cos_impl, gk_cos, (x));
js_math_fn!(/// `Math.tan`.
    tan, tan_impl, gk_tan, (x));
js_math_fn!(/// `Math.asin`.
    asin, asin_impl, gk_asin, (x));
js_math_fn!(/// `Math.acos`.
    acos, acos_impl, gk_acos, (x));
js_math_fn!(/// `Math.atan`.
    atan, atan_impl, gk_atan, (x));
js_math_fn!(/// `Math.atan2(y, x)`.
    atan2, atan2_impl, gk_atan2, (y, x));
js_math_fn!(/// `Math.exp`.
    exp, exp_impl, gk_exp, (x));
js_math_fn!(/// `Math.log`.
    log, log_impl, gk_log, (x));
js_math_fn!(/// `Math.log2`.
    log2, log2_impl, gk_log2, (x));
js_math_fn!(/// `Math.tanh`.
    tanh, tanh_impl, gk_tanh, (x));
js_math_fn!(/// `Math.pow(x, y)` and the `**` operator: V8's `math::pow` with `--use-std-math-pow` (the default).
    ///
    /// V8 then calls the host C library's `pow`, which differs between platforms. Portable mode uses V8's fdlibm
    /// [`legacy_pow`] in its place (deterministic everywhere); with the `v8-arm64-fma` feature the host `pow` itself is
    /// called, which is bit-exact with Node on the same host; with `host-math` JS `Math.pow` is imported.
    pow, pow_impl, gk_pow, (x, y));

// ---------------------------------------------------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    extern crate std;
    use super::*;

    fn same(a: f64, b: f64) -> bool {
        a.to_bits() == b.to_bits() || (a.is_nan() && b.is_nan())
    }

    #[test]
    fn round_js_semantics() {
        let cases: &[(f64, f64)] = &[
            (0.5, 1.0),
            (1.5, 2.0),
            (2.5, 3.0),
            (-0.5, -0.0),
            (-1.5, -1.0),
            (-2.5, -2.0),
            (-0.2, -0.0),
            (-0.0, -0.0),
            (0.0, 0.0),
            (0.49999999999999994, 0.0),
            (-0.5000000000000001, -1.0),
            (4503599627370495.5, 4503599627370496.0),
            (-4503599627370495.5, -4503599627370495.0),
            (f64::INFINITY, f64::INFINITY),
            (f64::NEG_INFINITY, f64::NEG_INFINITY),
        ];
        for &(x, want) in cases {
            assert!(same(round(x), want), "round({x:e}) = {:e}, want {want:e}", round(x));
        }
        assert!(round(f64::NAN).is_nan());
    }

    #[test]
    fn floor_ceil_trunc_zero_signs() {
        assert!(same(floor(-0.0), -0.0));
        assert!(same(floor(0.3), 0.0));
        assert!(same(floor(-0.3), -1.0));
        assert!(same(ceil(-0.3), -0.0));
        assert!(same(ceil(0.3), 1.0));
        assert!(same(trunc(-0.7), -0.0));
        assert!(same(trunc(-2.7), -2.0));
        assert!(floor(f64::NAN).is_nan());
    }

    #[test]
    fn sign_min_max() {
        assert!(same(sign(-0.0), -0.0));
        assert!(same(sign(0.0), 0.0));
        assert!(same(sign(-3.0), -1.0));
        assert!(same(sign(1e-320), 1.0));
        assert!(sign(f64::NAN).is_nan());
        assert!(same(max2(0.0, -0.0), 0.0));
        assert!(same(max2(-0.0, 0.0), 0.0));
        assert!(same(min2(0.0, -0.0), -0.0));
        assert!(same(min2(-0.0, 0.0), -0.0));
        assert!(min2(f64::NAN, 1.0).is_nan());
        assert!(max2(1.0, f64::NAN).is_nan());
        assert!(same(max2(-1.0, -2.0), -1.0));
        assert!(same(min2(-1.0, -2.0), -2.0));
    }

    #[test]
    fn fmod_and_int_conversions() {
        assert!(same(fmod(-5.5, 2.0), -1.5));
        assert!(same(fmod(-4.0, 2.0), -0.0));
        assert!(same(fmod(5.0, f64::INFINITY), 5.0));
        assert!(fmod(5.0, 0.0).is_nan());
        assert_eq!(to_int32(4294967295.0), -1);
        assert_eq!(to_int32(-2147483649.0), 2147483647);
        assert_eq!(to_uint32(-1.0), 4294967295);
        assert_eq!(to_int32(f64::NAN), 0);
        assert_eq!(to_int32(1e300), 0);
        assert_eq!(imul(0xffffffffu32 as f64, 5.0), -5);
        assert!(same(fmod(-0.0, 3.0), -0.0));
        assert!(same(fmod(-0.0, f64::INFINITY), -0.0));
        assert!(fmod(f64::INFINITY, 3.0).is_nan());
        assert!(fmod(f64::NEG_INFINITY, f64::INFINITY).is_nan());
        assert!(same(fmod(-5.0, f64::NEG_INFINITY), -5.0));
    }

    #[test]
    fn pow_special_cases() {
        assert!(pow(1.0, f64::INFINITY).is_nan());
        assert!(pow(-1.0, f64::NEG_INFINITY).is_nan());
        assert!(same(pow(f64::NAN, 0.0), 1.0));
        assert!(same(pow(-0.0, 0.5), 0.0));
        assert!(same(pow(f64::NEG_INFINITY, 0.5), f64::INFINITY));
        assert!(same(pow(-8.0, 3.0), -512.0));
        assert!(pow(-8.0, 1.0 / 3.0).is_nan());
        // a constant base must not be folded into exp2 (LLVM's pow builtin rewrite): same bits as a runtime base
        let y = -949.92261667736261;
        assert!(same(pow(2.0, y), pow(core::hint::black_box(2.0), y)));
        assert!(same(pow(8.0, 0.3), pow(core::hint::black_box(8.0), 0.3)));
    }

    #[test]
    fn sqrt_paths_agree() {
        for &x in &[0.0, -0.0, 2.0, 1e-310, 5e-324, 1.7976931348623157e308, 0.5, 3.0, f64::INFINITY] {
            assert!(same(sqrt(x), sqrt_soft(x)), "{x:e}");
        }
        assert!(sqrt_soft(-1.0).is_nan() && sqrt(-1.0).is_nan());
    }
}
