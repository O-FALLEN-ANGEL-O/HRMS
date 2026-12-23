//! Calendar maths on whole days (days since 1970-01-01, UTC), shared by leave and attendance.

/// Day of the week, 0 = Sunday (1970-01-01 was a Thursday).
pub fn weekday(day: i32) -> u32 {
    (day.rem_euclid(7) as u32 + 4) % 7
}

/// Working days in [start, end], skipping weekend days (bit n of `weekend_mask` = weekday n) and holidays.
pub fn working_days(start: i32, end: i32, holidays: &[i32], weekend_mask: u32) -> u32 {
    let mut count = 0;
    let mut d = start;
    while d <= end {
        if weekend_mask & (1 << weekday(d)) == 0 && !holidays.contains(&d) {
            count += 1;
        }
        d += 1;
    }
    count
}

#[cfg(test)]
mod tests {
    use super::*;
    // 2026-12-21 is a Monday: days since epoch = 20808
    const MON: i32 = 20808;

    #[test]
    fn weekdays() {
        assert_eq!(weekday(0), 4);
        assert_eq!(weekday(MON), 1);
        assert_eq!(weekday(-1), 3);
    }

    #[test]
    fn counts_working_days() {
        let sat_sun = (1 << 0) | (1 << 6);
        assert_eq!(working_days(MON, MON + 6, &[], sat_sun), 5);
        assert_eq!(working_days(MON, MON + 6, &[MON + 4], sat_sun), 4); // Christmas Friday
        assert_eq!(working_days(MON, MON + 6, &[], 1 << 5), 6); // Friday weekend (Gulf)
        assert_eq!(working_days(MON + 1, MON, &[], sat_sun), 0);
    }
}
