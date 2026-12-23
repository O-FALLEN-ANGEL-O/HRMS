//! Subscription quotes: per-employee price, yearly discount and tax (GST in India).

/// Months charged for a year: 12 months for the price of 10.
pub const YEARLY_PAID_MONTHS: f64 = 10.0;

fn round2(x: f64) -> f64 {
    ((x + f64::EPSILON) * 100.0 + 0.5).floor() / 100.0
}

/// `[list, discount, tax, total]` for `employees` at `unit` per employee per month.
/// Yearly bills 12 months with 2 free. Tax is a percentage of the discounted amount.
pub fn quote(employees: f64, unit: f64, yearly: bool, tax_pct: f64) -> [f64; 4] {
    let n = employees.max(0.0).floor();
    let months = if yearly { 12.0 } else { 1.0 };
    let list = round2(n * unit * months);
    let discount = if yearly {
        round2(n * unit * (12.0 - YEARLY_PAID_MONTHS))
    } else {
        0.0
    };
    let tax = round2((list - discount) * tax_pct.max(0.0) / 100.0);
    [list, discount, tax, round2(list - discount + tax)]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn monthly_with_gst() {
        assert_eq!(quote(25.0, 99.0, false, 18.0), [2475.0, 0.0, 445.5, 2920.5]);
    }

    #[test]
    fn yearly_two_months_free() {
        assert_eq!(
            quote(25.0, 99.0, true, 18.0),
            [29700.0, 4950.0, 4455.0, 29205.0]
        );
        assert_eq!(quote(12.0, 2.0, true, 0.0), [288.0, 48.0, 0.0, 240.0]);
    }

    #[test]
    fn odd_inputs() {
        assert_eq!(quote(-3.0, 99.0, false, 18.0), [0.0, 0.0, 0.0, 0.0]);
        assert_eq!(quote(10.7, 99.0, false, 0.0)[0], 990.0);
    }
}
