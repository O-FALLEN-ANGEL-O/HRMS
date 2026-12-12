/** Statutory end-of-service gratuity. `years` is completed service; returns 0 where not due. */
export function gratuity(country: string, monthlyBasic: number, years: number): { amount: number; basis: string } {
  if (country === "IN") {
    // Payment of Gratuity Act: 15 days' wages per year after 5 years, a part year over 6 months counts as a year; capped at ₹20 lakh.
    const whole = Math.floor(years) + (years % 1 > 0.5 ? 1 : 0);
    if (years < 5) return { amount: 0, basis: "Due after 5 years of service" };
    return { amount: Math.min(2_000_000, Math.round(((15 * monthlyBasic) / 26) * whole)), basis: `15/26 × monthly basic × ${whole} years` };
  }
  if (country === "AE") {
    // UAE Labour Law art. 51: 21 days' basic per year for the first 5 years, 30 days after; pro rata for part years; capped at 2 years' wage.
    if (years < 1) return { amount: 0, basis: "Due after 1 year of service" };
    const daily = (monthlyBasic * 12) / 365;
    const days = 21 * Math.min(years, 5) + 30 * Math.max(0, years - 5);
    return { amount: Math.round(Math.min(daily * days, monthlyBasic * 24)), basis: `${Math.round(days)} days of basic pay` };
  }
  return { amount: 0, basis: "No statutory gratuity in this country" };
}
