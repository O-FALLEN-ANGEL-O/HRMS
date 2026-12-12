/** Minutes from start to end of a shift (crossing midnight when end <= start). */
export function shiftMinutes(start: string, end: string) {
  const toMin = (s: string) => {
    const [h, m] = s.split(":").map(Number) as [number, number];
    return h * 60 + m;
  };
  const d = toMin(end) - toMin(start);
  return d > 0 ? d : d + 1440;
}

/** Paid hours of a shift after its break. */
export function shiftHours(s: { start: string; end: string; breakMinutes: number }) {
  return Math.max(0, shiftMinutes(s.start, s.end) - s.breakMinutes) / 60;
}
