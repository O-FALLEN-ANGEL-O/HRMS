/**
 * Geometry for the liquid panel on the sign-in page. The panel's edge is cut
 * into horizontal rows; when it sweeps across the card each row starts at a
 * slightly different moment, so the edge bows like a wave instead of moving
 * as a straight line, then settles back into one smooth curve.
 */

export const ROWS = 28;

/**
 * Start offsets (0..1) per row: one gentle bow down the edge, so it curves as
 * it travels but never goes ragged. The bow's phase is new each time, so no
 * two swaps lead with the same part, yet every one stays calm.
 */
export function rowOffsets(rows = ROWS, rand = Math.random): number[] {
  const a = rand() * Math.PI * 2;
  const raw = Array.from({ length: rows }, (_, i) => Math.sin(a + i * 0.13));
  const lo = Math.min(...raw);
  const hi = Math.max(...raw);
  return raw.map((v) => (hi === lo ? 0.5 : (v - lo) / (hi - lo)));
}

export const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** Resting edge of the panel: bulges out near the top, tucks in at the bottom. `frac` is 0 (top) .. 1 (bottom). */
export function restingEdge(width: number, frac: number, share = 0.46) {
  return width * share + width * 0.055 * Math.sin(Math.PI * (frac * 0.95 + 0.12));
}

/**
 * Left and right x of the panel on each row at progress `t` (0 = panel on the
 * left, 1 = panel on the right). The leading edge moves first and the trailing
 * edge follows, so the panel stretches mid-way like a drop of liquid.
 */
export function panelRows(width: number, height: number, t: number, offsets: number[], opts: { stagger?: number; lag?: number; wobble?: number } = {}) {
  const { stagger = 0.28, lag = 0.16, wobble = 18 } = opts;
  const span = 1 - stagger - lag;
  return offsets.map((off, i) => {
    const frac = i / (offsets.length - 1);
    const y = frac * height;
    const e = restingEdge(width, frac);
    const pr = easeInOut(clamp01((t - off * stagger) / span));
    const pl = easeInOut(clamp01((t - lag - off * stagger) / span));
    // A ripple that only exists mid-sweep.
    const ripple = Math.sin(Math.PI * clamp01(t)) * wobble * Math.sin(frac * Math.PI * 2 + off * 3);
    const right = e + (width - e) * pr + ripple * (1 - pr) * 0.6;
    const left = (width - e) * pl + ripple * pl * 0.6;
    return { y, left: Math.min(left, right), right };
  });
}

/** A smooth closed path through the rows (Catmull-Rom turned into cubic Béziers). */
export function panelPath(rows: { y: number; left: number; right: number }[], height: number) {
  const pad = 2;
  const rightPts = rows.map((r) => [r.right, r.y] as const);
  const leftPts = [...rows].reverse().map((r) => [r.left, r.y] as const);
  const curve = (pts: readonly (readonly [number, number])[]) => {
    let d = "";
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] ?? pts[i]!;
      const p1 = pts[i]!;
      const p2 = pts[i + 1]!;
      const p3 = pts[i + 2] ?? p2;
      const c1x = p1[0] + (p2[0] - p0[0]) / 6;
      const c1y = p1[1] + (p2[1] - p0[1]) / 6;
      const c2x = p2[0] - (p3[0] - p1[0]) / 6;
      const c2y = p2[1] - (p3[1] - p1[1]) / 6;
      d += ` C${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
    }
    return d;
  };
  const top = rows[0]!;
  const bottom = rows[rows.length - 1]!;
  return [
    `M${top.left.toFixed(1)} ${-pad}`,
    `L${top.right.toFixed(1)} ${-pad}`,
    `L${rightPts[0]![0].toFixed(1)} ${rightPts[0]![1].toFixed(1)}`,
    curve(rightPts),
    `L${bottom.right.toFixed(1)} ${(height + pad).toFixed(1)}`,
    `L${bottom.left.toFixed(1)} ${(height + pad).toFixed(1)}`,
    `L${leftPts[0]![0].toFixed(1)} ${leftPts[0]![1].toFixed(1)}`,
    curve(leftPts),
    "Z",
  ].join(" ");
}
