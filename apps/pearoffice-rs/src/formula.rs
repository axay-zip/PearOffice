// Pure-Rust spreadsheet formula evaluator for PearOffice Tables.
// Supports SUM, AVERAGE, MIN, MAX, COUNT, cell references (A1), ranges (A1:B5),
// and basic arithmetic (+, -, *, /).

use crate::model::SheetData;

pub fn col_label(mut index: usize) -> String {
    let mut s = String::new();
    loop {
        s.insert(0, (b'A' + (index % 26) as u8) as char);
        if index < 26 {
            break;
        }
        index = index / 26 - 1;
    }
    s
}

pub fn parse_cell_ref(token: &str) -> Option<(usize, usize)> {
    let token = token.trim().to_ascii_uppercase();
    let split = token.find(|c: char| c.is_ascii_digit())?;
    let (col_part, row_part) = token.split_at(split);
    if col_part.is_empty() || !col_part.bytes().all(|b| b.is_ascii_uppercase()) {
        return None;
    }
    let row = row_part.parse::<usize>().ok()?;
    if row == 0 {
        return None;
    }
    let mut col: usize = 0;
    for b in col_part.bytes() {
        col = col * 26 + ((b - b'A') as usize + 1);
    }
    Some((row - 1, col - 1))
}

fn eval_cell_num(sheet: &SheetData, r: usize, c: usize, depth: u8) -> Option<f64> {
    if depth > 12 || r >= sheet.rows || c >= sheet.cols {
        return None;
    }
    let raw = sheet.cells[r][c].trim();
    if raw.is_empty() {
        return None;
    }
    if let Some(expr) = raw.strip_prefix('=') {
        eval_formula_num(sheet, expr, depth + 1)
    } else {
        raw.replace(',', "").replace('$', "").parse::<f64>().ok()
    }
}

fn collect_range_nums(sheet: &SheetData, arg: &str, depth: u8) -> Vec<f64> {
    let mut out = Vec::new();
    for part in arg.split(',') {
        let part = part.trim();
        if let Some((a, b)) = part.split_once(':') {
            if let (Some((r1, c1)), Some((r2, c2))) = (parse_cell_ref(a), parse_cell_ref(b)) {
                let (r_lo, r_hi) = (r1.min(r2), r1.max(r2));
                let (c_lo, c_hi) = (c1.min(c2), c1.max(c2));
                for r in r_lo..=r_hi {
                    for c in c_lo..=c_hi {
                        if let Some(v) = eval_cell_num(sheet, r, c, depth + 1) {
                            out.push(v);
                        }
                    }
                }
            }
        } else if let Some((r, c)) = parse_cell_ref(part) {
            if let Some(v) = eval_cell_num(sheet, r, c, depth + 1) {
                out.push(v);
            }
        } else if let Ok(v) = part.parse::<f64>() {
            out.push(v);
        }
    }
    out
}

fn eval_simple_arith(sheet: &SheetData, expr: &str, depth: u8) -> Option<f64> {
    let expr = expr.trim();
    if let Some(idx) = expr.rfind('+') {
        return Some(eval_simple_arith(sheet, &expr[..idx], depth)? + eval_simple_arith(sheet, &expr[idx + 1..], depth)?);
    }
    if let Some(idx) = expr.rfind('-') {
        if idx > 0 {
            return Some(eval_simple_arith(sheet, &expr[..idx], depth)? - eval_simple_arith(sheet, &expr[idx + 1..], depth)?);
        }
    }
    if let Some(idx) = expr.rfind('*') {
        return Some(eval_simple_arith(sheet, &expr[..idx], depth)? * eval_simple_arith(sheet, &expr[idx + 1..], depth)?);
    }
    if let Some(idx) = expr.rfind('/') {
        let denom = eval_simple_arith(sheet, &expr[idx + 1..], depth)?;
        if denom.abs() < f64::EPSILON {
            return None;
        }
        return Some(eval_simple_arith(sheet, &expr[..idx], depth)? / denom);
    }
    if let Some((r, c)) = parse_cell_ref(expr) {
        return Some(eval_cell_num(sheet, r, c, depth + 1).unwrap_or(0.0));
    }
    expr.parse::<f64>().ok()
}

pub fn eval_formula_num(sheet: &SheetData, expr: &str, depth: u8) -> Option<f64> {
    let e = expr.trim();
    if let Some(open) = e.find('(') {
        if e.ends_with(')') {
            let func = e[..open].trim().to_ascii_uppercase();
            let args = &e[open + 1..e.len() - 1];
            let nums = collect_range_nums(sheet, args, depth);
            return match func.as_str() {
                "SUM" => Some(nums.iter().sum()),
                "AVERAGE" | "AVG" => {
                    if nums.is_empty() { None } else { Some(nums.iter().sum::<f64>() / nums.len() as f64) }
                }
                "MIN" => nums.iter().copied().reduce(f64::min),
                "MAX" => nums.iter().copied().reduce(f64::max),
                "COUNT" => Some(nums.len() as f64),
                _ => None,
            };
        }
    }
    eval_simple_arith(sheet, e, depth)
}

pub fn display_cell(sheet: &SheetData, r: usize, c: usize) -> String {
    let raw = sheet.cells[r][c].trim();
    if let Some(expr) = raw.strip_prefix('=') {
        match eval_formula_num(sheet, expr, 0) {
            Some(v) => format_number(v),
            None => "#ERR".to_string(),
        }
    } else {
        raw.to_string()
    }
}

pub fn format_number(v: f64) -> String {
    if (v - v.round()).abs() < 1e-9 {
        format!("{}", v.round() as i64)
    } else {
        format!("{v:.2}")
    }
}

pub struct SheetStats {
    pub sum: f64,
    pub avg: f64,
    pub min: f64,
    pub max: f64,
    pub count: usize,
}

pub fn sheet_column_stats(sheet: &SheetData, col: usize) -> Option<SheetStats> {
    let start_row = if sheet.header_row { 1 } else { 0 };
    let mut nums = Vec::new();
    for r in start_row..sheet.rows {
        if let Some(v) = eval_cell_num(sheet, r, col, 0) {
            nums.push(v);
        }
    }
    if nums.is_empty() {
        return None;
    }
    let sum: f64 = nums.iter().sum();
    let min = nums.iter().copied().reduce(f64::min)?;
    let max = nums.iter().copied().reduce(f64::max)?;
    Some(SheetStats {
        sum,
        avg: sum / nums.len() as f64,
        min,
        max,
        count: nums.len(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn evaluates_formulas_and_refs() {
        let mut s = SheetData::new("Test", 4, 3, [0x1F, 0x7A, 0x44]);
        s.cells[0] = vec!["Item".into(), "A".into(), "B".into()];
        s.cells[1] = vec!["One".into(), "10".into(), "20".into()];
        s.cells[2] = vec!["Two".into(), "30".into(), "=B2+C2".into()];
        s.cells[3] = vec!["Total".into(), "=SUM(B2:B3)".into(), "=AVERAGE(B2:B3)".into()];
        assert_eq!(display_cell(&s, 2, 2), "30");
        assert_eq!(display_cell(&s, 3, 1), "40");
        assert_eq!(display_cell(&s, 3, 2), "20");
    }
}
