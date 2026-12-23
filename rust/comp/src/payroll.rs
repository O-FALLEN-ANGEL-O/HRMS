//! Monthly payroll calculator driven by editable country rules (port of `src/lib/payroll/engine.ts`).
//!
//! Every step mirrors the TypeScript reference operation for operation, so results are
//! bit-identical; `engine.test.ts` checks both against the same cases.

use serde_json::{json, Map, Value};

type Obj = Map<String, Value>;

fn js_round(x: f64) -> f64 {
    // JavaScript Math.round: halves go up (towards +infinity).
    (x + 0.5).floor()
}

fn round_to(n: f64, d: i32) -> f64 {
    let f = 10f64.powi(d);
    js_round((n + f64::EPSILON) * f) / f
}

fn num(o: &Obj, k: &str) -> Option<f64> {
    o.get(k).and_then(Value::as_f64)
}

fn s<'a>(o: &'a Obj, k: &str) -> &'a str {
    o.get(k).and_then(Value::as_str).unwrap_or("")
}

fn arr<'a>(o: &'a Obj, k: &str) -> Result<&'a Vec<Value>, String> {
    o.get(k)
        .and_then(Value::as_array)
        .ok_or_else(|| format!("{k} must be a list"))
}

fn obj(v: &Value) -> Result<&Obj, String> {
    v.as_object()
        .ok_or_else(|| "every rule must be an object".to_string())
}

/// JavaScript String(v) for the values rule conditions compare.
fn js_string(v: Option<&Value>) -> String {
    match v {
        None => "undefined".into(),
        Some(Value::Null) => "null".into(),
        Some(Value::Bool(b)) => b.to_string(),
        Some(Value::String(s)) => s.clone(),
        Some(Value::Number(n)) => {
            let f = n.as_f64().unwrap_or(0.0);
            if f.fract() == 0.0 && f.abs() < 1e21 {
                format!("{}", f as i64)
            } else {
                format!("{f}")
            }
        }
        Some(other) => other.to_string(),
    }
}

fn strict_eq(a: Option<&Value>, b: &Value) -> bool {
    match (a, b) {
        (Some(Value::Number(x)), Value::Number(y)) => x.as_f64() == y.as_f64(),
        (Some(x), y) => x == y,
        (None, _) => false,
    }
}

fn applies(rule: &Obj, options: &Obj) -> bool {
    match rule.get("when").and_then(Value::as_object) {
        None => true,
        Some(w) => {
            let v = options.get(s(w, "option"));
            let eq = w.get("equals").unwrap_or(&Value::Null);
            strict_eq(v, eq) || js_string(v) == js_string(Some(eq))
        }
    }
}

/// Ordered map like JavaScript's Map: insertion order, last write wins.
#[derive(Default, Clone)]
struct Comps(Vec<(String, f64)>);

impl Comps {
    fn set(&mut self, k: &str, v: f64) {
        if let Some(e) = self.0.iter_mut().find(|(c, _)| c == k) {
            e.1 = v;
        } else {
            self.0.push((k.to_string(), v));
        }
    }
    fn get(&self, k: &str) -> Option<f64> {
        self.0.iter().find(|(c, _)| c == k).map(|(_, v)| *v)
    }
}

fn split_components(
    components: &[Value],
    monthly_gross: f64,
    monthly_pay: f64,
) -> Result<Comps, String> {
    let mut out = Comps::default();
    let mut assigned = 0.0;
    for c in components {
        let c = obj(c)?;
        match s(c, "kind") {
            "percent_of_pay" => {
                let v = (monthly_pay * num(c, "rate").unwrap_or(0.0)) / 100.0;
                out.set(s(c, "code"), v);
                assigned += v;
            }
            "percent_of" => {
                let v =
                    (out.get(s(c, "of")).unwrap_or(0.0) * num(c, "rate").unwrap_or(0.0)) / 100.0;
                out.set(s(c, "code"), v);
                assigned += v;
            }
            _ => {}
        }
    }
    for c in components {
        let c = obj(c)?;
        if s(c, "kind") == "remainder" {
            out.set(s(c, "code"), (monthly_gross - assigned).max(0.0));
        }
    }
    Ok(out)
}

fn base_value(base: &str, comps: &Comps, gross: f64, annual_pay: f64) -> f64 {
    match base {
        "gross" | "earnings" => gross,
        "annual_pay" => annual_pay / 12.0,
        b => comps.get(b).unwrap_or(0.0),
    }
}

fn percent_amount(r: &Obj, base: f64, full_gross: f64) -> f64 {
    if let Some(mg) = num(r, "maxGross") {
        if full_gross > mg {
            return 0.0;
        }
    }
    let from = num(r, "baseFrom").unwrap_or(0.0);
    let mut b = (base - from).max(0.0);
    if let Some(cap) = num(r, "baseCap") {
        b = b.min(cap - from);
    }
    if let Some(cap) = num(r, "annualBaseCap") {
        b = b.min(cap / 12.0);
    }
    let mut a = (b.max(0.0) * num(r, "rate").unwrap_or(0.0)) / 100.0;
    if let Some(min) = num(r, "minAmount") {
        if a > 0.0 {
            a = a.max(min);
        }
    }
    if let Some(max) = num(r, "maxAmount") {
        a = a.min(max);
    }
    a
}

fn banded_amount(r: &Obj, base: f64) -> Result<f64, String> {
    let mut bands: Vec<(f64, f64)> = arr(r, "bands")?
        .iter()
        .map(|b| obj(b).map(|b| (num(b, "from").unwrap_or(0.0), num(b, "rate").unwrap_or(0.0))))
        .collect::<Result<_, _>>()?;
    bands.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal));
    let mut total = 0.0;
    for (i, (from, rate)) in bands.iter().enumerate() {
        let upper = bands.get(i + 1).map(|b| b.0).unwrap_or(f64::INFINITY);
        if base > *from {
            total += ((base.min(upper) - from) * rate) / 100.0;
        }
    }
    Ok(total)
}

fn threshold_amount(r: &Obj, base: f64) -> Result<f64, String> {
    let mut steps: Vec<(f64, f64)> = arr(r, "steps")?
        .iter()
        .map(|x| {
            obj(x).map(|x| {
                (
                    num(x, "min").unwrap_or(0.0),
                    num(x, "amount").unwrap_or(0.0),
                )
            })
        })
        .collect::<Result<_, _>>()?;
    steps.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal));
    let mut amount = 0.0;
    for (min, a) in steps {
        if base >= min {
            amount = a;
        }
    }
    Ok(amount)
}

fn rule_amount(r: &Obj, base: f64, full_gross: f64) -> Result<f64, String> {
    match s(r, "type") {
        "percent" => Ok(percent_amount(r, base, full_gross)),
        "banded" => banded_amount(r, base),
        _ => threshold_amount(r, base),
    }
}

/// Annual income tax on annual taxable pay (after pre-tax deductions).
pub fn annual_income_tax(r: &Obj, annual_income: f64) -> Result<f64, String> {
    let mut taxable = (annual_income - num(r, "standardDeduction").unwrap_or(0.0)).max(0.0);
    if let Some(al) = r.get("allowance").and_then(Value::as_object) {
        let mut allowance = num(al, "amount").unwrap_or(0.0);
        if let Some(from) = num(al, "taperFrom") {
            if taxable > from {
                allowance =
                    (allowance - (taxable - from) * num(al, "taperRate").unwrap_or(0.5)).max(0.0);
            }
        }
        taxable = (taxable - allowance).max(0.0);
    }
    let rebate = r.get("rebate").and_then(Value::as_object);
    if let Some(rb) = rebate {
        if taxable <= num(rb, "limit").unwrap_or(0.0) {
            return Ok(0.0);
        }
    }
    let mut tax = 0.0;
    let mut lower = 0.0;
    for b in arr(r, "brackets")? {
        let b = obj(b)?;
        let upper = num(b, "upTo").unwrap_or(f64::INFINITY);
        if taxable > lower {
            tax += ((taxable.min(upper) - lower) * num(b, "rate").unwrap_or(0.0)) / 100.0;
        }
        lower = upper;
    }
    if let Some(rb) = rebate {
        if rb
            .get("marginalRelief")
            .and_then(Value::as_bool)
            .unwrap_or(false)
        {
            tax = tax.min(taxable - num(rb, "limit").unwrap_or(0.0));
        }
    }
    Ok(tax * (1.0 + num(r, "surcharge").unwrap_or(0.0) / 100.0))
}

fn line(code: &str, label: &str, amount: f64) -> Value {
    json!({ "code": code, "label": label, "amount": amount })
}

fn amount_of(v: &Value) -> f64 {
    v.get("amount").and_then(Value::as_f64).unwrap_or(0.0)
}

/// `{ rules, input }` in, a payslip out (same shape as the TypeScript `PayslipResult`).
pub fn compute(rules: &Obj, input: &Obj) -> Result<Value, String> {
    let mut options = Obj::new();
    for o in arr(rules, "options")? {
        let o = obj(o)?;
        options.insert(
            s(o, "key").to_string(),
            o.get("default").cloned().unwrap_or(Value::Null),
        );
    }
    if let Some(given) = input.get("options").and_then(Value::as_object) {
        for (k, v) in given {
            options.insert(k.clone(), v.clone());
        }
    }
    let d = num(rules, "decimals").unwrap_or(0.0) as i32;
    let annual_pay = num(input, "annualPay").ok_or("annualPay is required")?;
    let monthly_pay = annual_pay / 12.0;
    let components = arr(rules, "components")?;
    let employer_rules = arr(rules, "employer")?;
    let deduction_rules = arr(rules, "deductions")?;

    let mut monthly_gross = monthly_pay;
    let mut comps = split_components(components, monthly_gross, monthly_pay)?;
    if rules
        .get("payIncludesEmployer")
        .and_then(Value::as_bool)
        .unwrap_or(false)
    {
        let mut employer_total = 0.0;
        for r in employer_rules {
            let r = obj(r)?;
            if !applies(r, &options) {
                continue;
            }
            let base = base_value(s(r, "base"), &comps, monthly_gross, annual_pay);
            employer_total += rule_amount(r, base, monthly_gross)?;
        }
        monthly_gross = monthly_pay - employer_total;
        comps = split_components(components, monthly_gross, monthly_pay)?;
    }
    let full_gross = monthly_gross;

    let days_in_period = num(input, "daysInPeriod").ok_or("daysInPeriod is required")?;
    let days_payable = (days_in_period - num(input, "unpaidDays").unwrap_or(0.0)).max(0.0);
    let factor = if days_in_period > 0.0 {
        days_payable / days_in_period
    } else {
        0.0
    };
    let mut earnings: Vec<Value> = Vec::new();
    let mut earned_comps = Comps::default();
    let mut earned = 0.0;
    for c in components {
        let c = obj(c)?;
        let amount = round_to(comps.get(s(c, "code")).unwrap_or(0.0) * factor, d);
        earnings.push(line(s(c, "code"), s(c, "label"), amount));
        earned_comps.set(s(c, "code"), amount);
    }
    for e in &earnings {
        earned += amount_of(e);
    }

    let mut employer: Vec<Value> = Vec::new();
    for r in employer_rules {
        let r = obj(r)?;
        if !applies(r, &options) {
            continue;
        }
        let base = base_value(s(r, "base"), &earned_comps, earned, annual_pay * factor);
        let amount = round_to(rule_amount(r, base, full_gross)?, d);
        if amount != 0.0 {
            employer.push(line(s(r, "code"), s(r, "label"), amount));
        }
    }

    let mut deductions: Vec<Value> = Vec::new();
    let mut pre_tax_monthly = 0.0;
    for r in deduction_rules {
        let r = obj(r)?;
        if !applies(r, &options) || s(r, "type") == "income_tax" {
            continue;
        }
        let base = base_value(s(r, "base"), &earned_comps, earned, annual_pay * factor);
        let amount = rule_amount(r, base, full_gross)?;
        let t = s(r, "type");
        if (t == "percent" || t == "banded")
            && r.get("preTax").and_then(Value::as_bool).unwrap_or(false)
        {
            let full_base = base_value(s(r, "base"), &comps, full_gross, annual_pay);
            pre_tax_monthly += if t == "percent" {
                percent_amount(r, full_base, full_gross)
            } else {
                banded_amount(r, full_base)?
            };
        }
        deductions.push(line(s(r, "code"), s(r, "label"), round_to(amount, d)));
    }

    let empty = Vec::new();
    let extras: Vec<&Obj> = input
        .get("extraEarnings")
        .and_then(Value::as_array)
        .unwrap_or(&empty)
        .iter()
        .filter_map(Value::as_object)
        .filter(|x| num(x, "amount").unwrap_or(0.0) != 0.0)
        .collect();
    let mut taxable_extra = 0.0;
    for x in &extras {
        if x.get("taxable").and_then(Value::as_bool).unwrap_or(false) {
            taxable_extra += num(x, "amount").unwrap_or(0.0);
        }
    }
    for r in deduction_rules {
        let r = obj(r)?;
        if !applies(r, &options) || s(r, "type") != "income_tax" {
            continue;
        }
        let base = (full_gross - pre_tax_monthly) * 12.0;
        let annual = annual_income_tax(r, base)?;
        let one_off = if taxable_extra > 0.0 {
            annual_income_tax(r, base + taxable_extra)? - annual
        } else {
            0.0
        };
        deductions.push(line(
            s(r, "code"),
            s(r, "label"),
            round_to(annual / 12.0 + one_off, d),
        ));
    }
    if let Some(xs) = input.get("extraDeductions").and_then(Value::as_array) {
        for x in xs.iter().filter_map(Value::as_object) {
            let a = num(x, "amount").unwrap_or(0.0);
            if a != 0.0 {
                deductions.push(line(s(x, "code"), s(x, "label"), round_to(a, d)));
            }
        }
    }
    let mut extra_total = 0.0;
    for x in &extras {
        earnings.push(line(
            s(x, "code"),
            s(x, "label"),
            round_to(num(x, "amount").unwrap_or(0.0), d),
        ));
    }
    for x in &extras {
        extra_total += num(x, "amount").unwrap_or(0.0);
    }

    let reimbursements = round_to(num(input, "reimbursements").unwrap_or(0.0), d);
    let gross = round_to(earned + extra_total + reimbursements, d);
    let non_zero: Vec<Value> = deductions
        .into_iter()
        .filter(|l| amount_of(l) != 0.0)
        .collect();
    let mut sum_d = 0.0;
    for l in &non_zero {
        sum_d += amount_of(l);
    }
    let total_deductions = round_to(sum_d, d);
    let mut sum_e = 0.0;
    for l in &employer {
        sum_e += amount_of(l);
    }
    let employer_total = round_to(sum_e, d);
    Ok(json!({
        "daysInPeriod": days_in_period,
        "daysPayable": days_payable,
        "earnings": earnings,
        "reimbursements": reimbursements,
        "gross": gross,
        "deductions": non_zero,
        "totalDeductions": total_deductions,
        "net": round_to(gross - total_deductions, d),
        "employer": employer,
        "employerCost": round_to(earned + extra_total + employer_total + reimbursements, d),
        "monthlyGross": round_to(full_gross, d),
    }))
}

/// JSON in (`{"rules":…,"input":…}`), JSON out (the payslip, or `{"error":"…"}`).
pub fn compute_json(text: &str) -> String {
    let parsed: Result<Value, _> = serde_json::from_str(text);
    let out = match parsed {
        Err(e) => json!({ "error": format!("bad input: {e}") }),
        Ok(v) => match (
            v.get("rules").and_then(Value::as_object),
            v.get("input").and_then(Value::as_object),
        ) {
            (Some(r), Some(i)) => compute(r, i).unwrap_or_else(|e| json!({ "error": e })),
            _ => json!({ "error": "rules and input are required" }),
        },
    };
    out.to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn js_rounding_matches() {
        assert_eq!(round_to(2.5, 0), 3.0);
        assert_eq!(round_to(-2.5, 0), -2.0);
        assert_eq!(round_to(1.005, 2), 1.01);
    }

    #[test]
    fn simple_slip() {
        let out = compute_json(
            r#"{"rules":{"country":"GB","currency":"GBP","name":"t","note":"","decimals":2,"payIncludesEmployer":false,
            "components":[{"code":"basic","label":"Basic","kind":"remainder"}],"employer":[],
            "deductions":[{"type":"income_tax","code":"tax","label":"Tax","allowance":{"amount":12570,"taperFrom":100000},"brackets":[{"upTo":37700,"rate":20},{"upTo":125140,"rate":40},{"upTo":null,"rate":45}]}],
            "options":[]},"input":{"annualPay":60000,"daysInPeriod":30}}"#,
        );
        let v: Value = serde_json::from_str(&out).unwrap();
        assert_eq!(v["gross"], 5000.0);
        // (60000-12570) = 47430: 37700*20% + 9730*40% = 7540 + 3892 = 11432 / 12 = 952.67
        assert_eq!(v["deductions"][0]["amount"], 952.67);
        assert_eq!(v["net"], 4047.33);
    }

    #[test]
    fn errors_are_reported() {
        assert!(compute_json("not json").contains("error"));
        assert!(compute_json(r#"{"rules":{},"input":{}}"#).contains("error"));
    }
}
