//! HR+ core engine: compensation planning (this file), payroll and tax (`payroll`),
//! working days (`days`) and safe CSV (`csv`).
//!
//! Plain C ABI over `f64` so it needs no bindings generator: the host copies
//! rows into linear memory (see `hrp_alloc`), calls `plan`, and reads results back.
//! The same `.wasm` runs in Cloudflare Workers (server-side checks) and in the
//! browser (live budget while a manager types), so both always agree.

pub mod billing;
pub mod csv;
pub mod days;
pub mod payroll;

/* ---- Byte buffers for the JSON entry points ---- */

/// Room for `n` bytes in linear memory (UTF-8 input for the JSON functions).
#[no_mangle]
pub extern "C" fn hrp_bytes(n: usize) -> *mut u8 {
    let mut v: Vec<u8> = Vec::with_capacity(n.max(1));
    let p = v.as_mut_ptr();
    std::mem::forget(v);
    p
}

/// # Safety
/// `p` and `cap` must come from `hrp_bytes` or a packed result.
#[no_mangle]
pub unsafe extern "C" fn hrp_bytes_free(p: *mut u8, cap: usize) {
    drop(Vec::from_raw_parts(p, 0, cap.max(1)));
}

/// Hands a string to the host: pointer in the high 32 bits, length in the low 32. Free with `hrp_bytes_free(ptr, len)`.
fn give(s: String) -> u64 {
    let mut b = s.into_bytes().into_boxed_slice();
    let (p, n) = (b.as_mut_ptr() as u64, b.len() as u64);
    std::mem::forget(b);
    (p << 32) | n
}

unsafe fn take<'a>(p: *const u8, n: usize) -> &'a str {
    std::str::from_utf8(std::slice::from_raw_parts(p, n)).unwrap_or("")
}

/// # Safety
/// `p..p+n` is UTF-8 JSON written by the host.
#[no_mangle]
pub unsafe extern "C" fn payslip(p: *const u8, n: usize) -> u64 {
    give(payroll::compute_json(take(p, n)))
}

/// # Safety
/// `p..p+n` is UTF-8 JSON written by the host.
#[no_mangle]
pub unsafe extern "C" fn csv(p: *const u8, n: usize) -> u64 {
    give(csv::to_csv_json(take(p, n)))
}

/// # Safety
/// `out` has room for 4 f64s: list, discount, tax, total.
#[no_mangle]
pub unsafe extern "C" fn billing_quote(
    employees: f64,
    unit: f64,
    yearly: u32,
    tax_pct: f64,
    out: *mut f64,
) {
    let q = billing::quote(employees, unit, yearly != 0, tax_pct);
    std::ptr::copy_nonoverlapping(q.as_ptr(), out, 4);
}

/// # Safety
/// `holidays` holds `n` day numbers.
#[no_mangle]
pub unsafe extern "C" fn working_days(
    start: i32,
    end: i32,
    holidays: *const i32,
    n: usize,
    weekend_mask: u32,
) -> u32 {
    let h = if n == 0 {
        &[][..]
    } else {
        std::slice::from_raw_parts(holidays, n)
    };
    days::working_days(start, end, h, weekend_mask)
}

/// Fields per input row of `plan`.
pub const IN: usize = 6; // pay, band_min, band_mid, band_max, rating (0 = unrated), proposed_pct (NaN = use guideline)
/// Fields per output row of `plan`.
pub const OUT: usize = 6; // compa, guideline_pct, pct, new_pay, new_compa, flags
/// Summary values after the rows.
pub const SUMMARY: usize = 5; // total_current, total_new, spend_pct, flagged, max_pct

pub const ABOVE_MAX: u32 = 1;
pub const BELOW_MIN: u32 = 2;
pub const OFF_GUIDELINE: u32 = 4;
pub const INVERSION: u32 = 8;
pub const NEEDS_ADMIN: u32 = 16;
pub const UNRATED: u32 = 32;

/// Raises above this percentage need an admin.
pub const ADMIN_OVER_PCT: f64 = 15.0;
/// Distance from the guideline, in percentage points, that gets flagged.
pub const GUIDELINE_SLACK: f64 = 3.0;

/// Pay divided by the band midpoint; 1.0 means exactly at the midpoint. 0 when there is no band.
#[no_mangle]
pub extern "C" fn compa_ratio(pay: f64, mid: f64) -> f64 {
    if mid > 0.0 && pay.is_finite() {
        pay / mid
    } else {
        0.0
    }
}

/// Where pay sits in the band, 0 = minimum, 1 = maximum (can go outside).
#[no_mangle]
pub extern "C" fn range_position(pay: f64, min: f64, max: f64) -> f64 {
    if max > min {
        (pay - min) / (max - min)
    } else {
        0.0
    }
}

/// Round to the nearest multiple of `step` (100 rupees, 1 dollar, 1000 yen). Step <= 0 rounds to cents.
#[no_mangle]
pub extern "C" fn round_to(amount: f64, step: f64) -> f64 {
    if step > 0.0 {
        (amount / step).round() * step
    } else {
        (amount * 100.0).round() / 100.0
    }
}

/// Compa-ratio zone: 0 below 0.9, 1 between 0.9 and 1.1, 2 above 1.1. Unbanded people sit in the middle.
pub fn zone(compa: f64) -> usize {
    if compa <= 0.0 {
        1
    } else if compa < 0.9 {
        0
    } else if compa <= 1.1 {
        1
    } else {
        2
    }
}

/// Merit guideline: a 5 ratings x 3 zones matrix of percentages, row-major.
/// Lower in the band and higher rated means a bigger raise.
pub fn guideline_pct(rating: f64, compa: f64, matrix: &[f64]) -> f64 {
    let r = rating.round();
    if !(1.0..=5.0).contains(&r) || matrix.len() < 15 {
        return 0.0;
    }
    matrix[(r as usize - 1) * 3 + zone(compa)]
}

/// # Safety
/// `matrix` must point to 15 readable f64s.
#[no_mangle]
pub unsafe extern "C" fn guideline(rating: f64, compa: f64, matrix: *const f64) -> f64 {
    guideline_pct(rating, compa, std::slice::from_raw_parts(matrix, 15))
}

/// Plan a merit cycle. Returns `out` rows followed by the summary.
pub fn plan_rows(rows: &[f64], matrix: &[f64], step: f64) -> Vec<f64> {
    let n = rows.len() / IN;
    let mut out = vec![0.0; n * OUT + SUMMARY];
    let (mut cur, mut new, mut flagged, mut max_pct) = (0.0, 0.0, 0.0, 0.0f64);
    // First pass: raises.
    for i in 0..n {
        let r = &rows[i * IN..(i + 1) * IN];
        let (pay, min, mid, max, rating, proposed) = (r[0], r[1], r[2], r[3], r[4], r[5]);
        let compa = compa_ratio(pay, mid);
        let g = guideline_pct(rating, compa, matrix);
        let pct = if proposed.is_finite() {
            proposed.max(0.0)
        } else {
            g
        };
        let new_pay = round_to(pay * (1.0 + pct / 100.0), step);
        let mut flags = 0u32;
        if max > 0.0 && new_pay > max {
            flags |= ABOVE_MAX;
        }
        if min > 0.0 && new_pay < min {
            flags |= BELOW_MIN;
        }
        if rating >= 1.0 && (pct - g).abs() > GUIDELINE_SLACK {
            flags |= OFF_GUIDELINE;
        }
        if pct > ADMIN_OVER_PCT {
            flags |= NEEDS_ADMIN;
        }
        if rating < 1.0 {
            flags |= UNRATED;
        }
        let o = &mut out[i * OUT..(i + 1) * OUT];
        o[0] = compa;
        o[1] = g;
        o[2] = pct;
        o[3] = new_pay;
        o[4] = compa_ratio(new_pay, mid);
        o[5] = flags as f64;
        cur += pay;
        new += new_pay;
        max_pct = max_pct.max(pct);
    }
    // Second pass: fairness. Someone rated higher getting less than the average of the rating below them.
    let mut sum = [0.0; 6];
    let mut cnt = [0.0; 6];
    for i in 0..n {
        let rating = rows[i * IN + 4].round();
        if (1.0..=5.0).contains(&rating) {
            sum[rating as usize] += out[i * OUT + 2];
            cnt[rating as usize] += 1.0;
        }
    }
    for i in 0..n {
        let rating = rows[i * IN + 4].round();
        if (2.0..=5.0).contains(&rating) {
            let below = rating as usize - 1;
            if cnt[below] > 0.0 && out[i * OUT + 2] + 0.5 < sum[below] / cnt[below] {
                out[i * OUT + 5] = (out[i * OUT + 5] as u32 | INVERSION) as f64;
            }
        }
        if out[i * OUT + 5] as u32 & (ABOVE_MAX | BELOW_MIN | OFF_GUIDELINE | INVERSION) != 0 {
            flagged += 1.0;
        }
    }
    let s = n * OUT;
    out[s] = cur;
    out[s + 1] = new;
    out[s + 2] = if cur > 0.0 {
        (new - cur) / cur * 100.0
    } else {
        0.0
    };
    out[s + 3] = flagged;
    out[s + 4] = max_pct;
    out
}

/// # Safety
/// `rows` holds `n * IN` f64s, `matrix` 15, and `out` has room for `n * OUT + SUMMARY`.
#[no_mangle]
pub unsafe extern "C" fn plan(
    n: usize,
    rows: *const f64,
    matrix: *const f64,
    step: f64,
    out: *mut f64,
) -> f64 {
    let res = plan_rows(
        std::slice::from_raw_parts(rows, n * IN),
        std::slice::from_raw_parts(matrix, 15),
        step,
    );
    std::ptr::copy_nonoverlapping(res.as_ptr(), out, res.len());
    res[n * OUT + 2]
}

/// Room for `n` f64s in linear memory.
#[no_mangle]
pub extern "C" fn hrp_alloc(n: usize) -> *mut f64 {
    let mut v: Vec<f64> = Vec::with_capacity(n);
    let p = v.as_mut_ptr();
    std::mem::forget(v);
    p
}

/// # Safety
/// `p` and `n` must come from `hrp_alloc`.
#[no_mangle]
pub unsafe extern "C" fn hrp_free(p: *mut f64, n: usize) {
    drop(Vec::from_raw_parts(p, 0, n));
}

#[cfg(test)]
mod tests {
    use super::*;

    // ratings 1..5 x zones (below, at, above)
    const M: [f64; 15] = [
        0.0, 0.0, 0.0, 2.0, 1.5, 1.0, 5.0, 4.0, 3.0, 8.0, 6.5, 5.0, 12.0, 10.0, 8.0,
    ];

    #[test]
    fn compa_and_position() {
        assert_eq!(compa_ratio(90.0, 100.0), 0.9);
        assert_eq!(compa_ratio(90.0, 0.0), 0.0);
        assert_eq!(range_position(100.0, 80.0, 120.0), 0.5);
    }

    #[test]
    fn rounding() {
        assert_eq!(round_to(1_234_567.0, 100.0), 1_234_600.0);
        assert_eq!(round_to(10.555, 0.0), 10.56);
    }

    #[test]
    fn guideline_by_zone() {
        assert_eq!(guideline_pct(5.0, 0.8, &M), 12.0);
        assert_eq!(guideline_pct(5.0, 1.0, &M), 10.0);
        assert_eq!(guideline_pct(5.0, 1.2, &M), 8.0);
        assert_eq!(guideline_pct(0.0, 1.0, &M), 0.0);
        assert_eq!(guideline_pct(3.0, 0.0, &M), 4.0); // unbanded: middle zone
    }

    #[test]
    fn plans_budget_and_flags() {
        let nan = f64::NAN;
        let rows = [
            100.0, 80.0, 100.0, 120.0, 4.0, nan, // guideline 6.5
            100.0, 80.0, 100.0, 120.0, 3.0, 20.0, // way off, needs admin, ends at max
            100.0, 80.0, 100.0, 120.0, 5.0,
            1.0, // rated 5 gets less than the 4s: inversion + off guideline
            100.0, 0.0, 0.0, 0.0, 0.0, nan, // unrated, unbanded
        ];
        let out = plan_rows(&rows, &M, 0.0);
        let f = |i: usize| out[i * OUT + 5] as u32;
        assert_eq!(out[2], 6.5);
        assert_eq!(out[3], 106.5);
        assert!(f(1) & NEEDS_ADMIN != 0 && f(1) & OFF_GUIDELINE != 0);
        assert!(f(2) & INVERSION != 0);
        assert!(f(3) & UNRATED != 0);
        assert_eq!(out[3 * OUT + 2], 0.0);
        let s = 4 * OUT;
        assert_eq!(out[s], 400.0);
        assert_eq!(out[s + 1], 106.5 + 120.0 + 101.0 + 100.0);
        assert!((out[s + 2] - 6.875).abs() < 1e-9);
        assert!(f(0) & INVERSION != 0); // rated 4, got less than the rated 3
        assert_eq!(out[s + 3], 3.0);
        assert_eq!(out[s + 4], 20.0);
    }

    #[test]
    fn above_band_max_is_flagged() {
        let rows = [118.0, 80.0, 100.0, 120.0, 5.0, f64::NAN];
        let out = plan_rows(&rows, &M, 0.0);
        assert!(out[5] as u32 & ABOVE_MAX != 0);
    }
}
