//! CSV that opens cleanly in Excel and Google Sheets, with spreadsheet formula injection blocked
//! (port of `toCsv` in `src/lib/csv.ts`; same bytes out).

use serde_json::{Map, Value};

/// JavaScript String(number): shortest round-trip digits, exponent form below 1e-6 and from 1e21.
pub fn js_number(f: f64) -> String {
    if f == 0.0 {
        return "0".into();
    }
    if !f.is_finite() {
        return if f.is_nan() {
            "NaN".into()
        } else if f > 0.0 {
            "Infinity".into()
        } else {
            "-Infinity".into()
        };
    }
    let sign = if f < 0.0 { "-" } else { "" };
    let e = format!("{:e}", f.abs()); // e.g. "1.2345e3"
    let (mant, exp) = e.split_once('e').unwrap_or((&e, "0"));
    let digits: String = mant.chars().filter(|c| c.is_ascii_digit()).collect();
    let k = digits.len() as i32;
    let n = exp.parse::<i32>().unwrap_or(0) + 1; // position of the decimal point
    let body = if k <= n && n <= 21 {
        format!("{digits}{}", "0".repeat((n - k) as usize))
    } else if 0 < n && n <= 21 {
        format!("{}.{}", &digits[..n as usize], &digits[n as usize..])
    } else if -6 < n && n <= 0 {
        format!("0.{}{digits}", "0".repeat((-n) as usize))
    } else {
        let m = if k == 1 {
            digits.clone()
        } else {
            format!("{}.{}", &digits[..1], &digits[1..])
        };
        format!(
            "{m}e{}{}",
            if n - 1 >= 0 { "+" } else { "-" },
            (n - 1).abs()
        )
    };
    format!("{sign}{body}")
}

fn cell(v: Option<&Value>) -> String {
    let mut s = match v {
        None | Some(Value::Null) => String::new(),
        Some(Value::String(s)) => s.clone(),
        Some(Value::Bool(b)) => b.to_string(),
        Some(Value::Number(n)) => match n.as_i64() {
            Some(i) => i.to_string(),
            None => js_number(n.as_f64().unwrap_or(0.0)),
        },
        Some(other) => other.to_string(),
    };
    // A cell starting with = + - @ tab or CR would run as a formula: make it text.
    if matches!(s.chars().next(), Some('=' | '+' | '-' | '@' | '\t' | '\r')) {
        s.insert(0, '\'');
    }
    if s.contains(['"', ',', '\n', '\r']) {
        format!("\"{}\"", s.replace('"', "\"\""))
    } else {
        s
    }
}

pub fn to_csv(rows: &[Map<String, Value>], columns: Option<Vec<String>>) -> String {
    let cols = columns.unwrap_or_else(|| {
        let mut seen: Vec<String> = Vec::new();
        for r in rows {
            for k in r.keys() {
                if !seen.contains(k) {
                    seen.push(k.clone());
                }
            }
        }
        seen
    });
    let mut out = String::from("\u{feff}");
    out.push_str(&cols.join(","));
    for r in rows {
        out.push_str("\r\n");
        out.push_str(
            &cols
                .iter()
                .map(|c| cell(r.get(c)))
                .collect::<Vec<_>>()
                .join(","),
        );
    }
    out.push_str("\r\n");
    out
}

/// `{"rows":[…],"columns":[…]?}` in, CSV text out (or `{"error":"…"}` on bad input, starting with `{`).
pub fn to_csv_json(text: &str) -> String {
    let v: Value = match serde_json::from_str(text) {
        Ok(v) => v,
        Err(e) => return format!("{{\"error\":\"bad input: {e}\"}}"),
    };
    let rows: Vec<Map<String, Value>> = v
        .get("rows")
        .and_then(Value::as_array)
        .map(|a| a.iter().filter_map(|r| r.as_object().cloned()).collect())
        .unwrap_or_default();
    let cols = v.get("columns").and_then(Value::as_array).map(|a| {
        a.iter()
            .map(|c| {
                c.as_str()
                    .map(String::from)
                    .unwrap_or_else(|| c.to_string())
            })
            .collect()
    });
    to_csv(&rows, cols)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn escapes_and_blocks_formulas() {
        let out = to_csv_json(
            r#"{"rows":[{"name":"=HYPERLINK(\"x\")","n":3,"ok":true,"f":1.5,"note":"a,b"},{"name":"Asha","n":null}]}"#,
        );
        assert_eq!(out, "\u{feff}name,n,ok,f,note\r\n\"'=HYPERLINK(\"\"x\"\")\",3,true,1.5,\"a,b\"\r\nAsha,,,,\r\n");
    }

    #[test]
    fn numbers_print_like_javascript() {
        for (f, js) in [
            (1e21, "1e+21"),
            (1e-7, "1e-7"),
            (1.5e-7, "1.5e-7"),
            (0.000001, "0.000001"),
            (123.456, "123.456"),
            (-4.5, "-4.5"),
            (1e20, "100000000000000000000"),
            (0.30000000000000004, "0.30000000000000004"),
            (2.5e25, "2.5e+25"),
        ] {
            assert_eq!(js_number(f), js, "{f}");
        }
    }

    #[test]
    fn keeps_given_column_order() {
        let out = to_csv_json(r#"{"rows":[{"a":1,"b":2}],"columns":["b","a"]}"#);
        assert_eq!(out, "\u{feff}b,a\r\n2,1\r\n");
    }
}
