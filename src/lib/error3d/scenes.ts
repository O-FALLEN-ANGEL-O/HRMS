/**
 * The 3D scenes behind HR+ error pages. One per kind of failure:
 *  lost        404           the company as a globe of people; one seat is empty
 *  storm       500, 1101     payslips and letters tumbling through the air
 *  network     502, 52x, DNS a wireframe globe; the line to HR+ is cut
 *  maintenance 503           meshing gears turning
 *  lock        525, 526      a padlock that won't quite close
 *  limit       429, 1015,    an hourglass running down
 *              1027, 408/504
 *  memory      1102, 413     memory blocks filling up and spilling over
 *  shield      401, 403, WAF a shield with a scanner; requests bounce off
 *  dark        offline       the people-globe with the lights dimmed
 */
import { clamp, ease, R3, rng, rotX, rotY, rotZ, type Palette, type Pointer, type Scene, type V3 } from "./engine";

export type Family = "lost" | "storm" | "network" | "maintenance" | "lock" | "limit" | "memory" | "shield" | "dark" | "verify" | "loader";

const PAPER = "#f4f2ec";
const METAL = "#c9cfdc";

function sph(lat: number, lon: number, r: number): V3 {
  return [r * Math.cos(lat) * Math.cos(lon), r * Math.sin(lat), r * Math.cos(lat) * Math.sin(lon)];
}

/* ---------------- lost / dark: the people globe ---------------- */

function peopleGlobe(pal: Palette, dim: boolean): Scene {
  const N = dim ? 72 : 96;
  const R = 1.75;
  const pts: V3[] = [];
  for (let i = 0; i < N; i++) {
    const y = 1 - (2 * (i + 0.5)) / N;
    const r = Math.sqrt(1 - y * y);
    const th = i * 2.399963;
    pts.push([Math.cos(th) * r * R, y * R, Math.sin(th) * r * R]);
  }
  // Grow an org chart down the globe: each person reports to the nearest person above them.
  const parent: number[] = [-1];
  const kids = new Array<number>(N).fill(0);
  for (let i = 1; i < N; i++) {
    let best = -1;
    let bd = Infinity;
    for (let j = 0; j < i; j++) {
      if (kids[j]! >= 4) continue;
      const d = Math.hypot(pts[i]![0] - pts[j]![0], pts[i]![1] - pts[j]![1], pts[i]![2] - pts[j]![2]);
      if (d < bd) {
        bd = d;
        best = j;
      }
    }
    parent.push(best);
    kids[best]!++;
  }
  let missing = -1;
  if (!dim)
    for (let i = Math.floor(N * 0.32); i < N; i++)
      if (kids[i] === 0) {
        missing = i;
        break;
      }
  const tw = pts.map((_, i) => (i * 1.7) % 6.28);

  return {
    frame(r, t) {
      const breathe = 1 + Math.sin(t * 0.9) * 0.012;
      const P = (i: number): V3 => {
        const p = pts[i]!;
        return [p[0] * breathe, p[1] * breathe, p[2] * breathe];
      };
      for (let i = 1; i < N; i++) {
        if (i === missing) {
          r.line(P(parent[i]!), P(i), pal.accent, 1.2, 0.8, [4, 5], -t * 14);
          continue;
        }
        r.line(P(parent[i]!), P(i), "#ffffff", 1, dim ? 0.1 + 0.06 * Math.sin(t * 3 + i) : 0.22);
      }
      for (let i = 0; i < N; i++) {
        if (i === missing) {
          const pulse = 0.5 + 0.5 * Math.sin(t * 2.4);
          r.point(P(i), 2.2 + pulse * 1.6, pal.accent, 0.25 + pulse * 0.4, 0);
          r.label(P(i), "?", pal.accent, 13, 0.9);
          continue;
        }
        const lead = kids[i]! >= 2;
        const twinkle = 0.7 + 0.3 * Math.sin(t * 2 + tw[i]!);
        r.point(P(i), lead ? 1.5 : 0.95, lead ? pal.accent : "#ffffff", (dim ? 0.45 : 1) * twinkle, lead ? 6 : 3.5);
      }
    },
  };
}

/* ---------------- storm: paperwork in the wind ---------------- */

type Sheet = { p: V3; v: V3; rot: V3; spin: V3; kind: number };

function storm(pal: Palette): Scene {
  const rnd = rng(500);
  const sheets: Sheet[] = Array.from({ length: 34 }, () => ({
    p: [(rnd() - 0.5) * 7, (rnd() - 0.5) * 4.2, (rnd() - 0.5) * 5] as V3,
    v: [0, 0, 0] as V3,
    rot: [rnd() * 6.28, rnd() * 6.28, rnd() * 6.28] as V3,
    spin: [(rnd() - 0.5) * 2.2, (rnd() - 0.5) * 2.6, (rnd() - 0.5) * 1.4] as V3,
    kind: Math.floor(rnd() * 3),
  }));
  let gathering = -1;
  const W = 0.34;
  const H = 0.45;
  const local = (s: Sheet, x: number, y: number, z = 0): V3 => {
    let q: V3 = [x, y, z];
    q = rotX(q, s.rot[0]);
    q = rotY(q, s.rot[1]);
    q = rotZ(q, s.rot[2]);
    return [q[0] + s.p[0], q[1] + s.p[1], q[2] + s.p[2]];
  };
  return {
    gather() {
      gathering = 0;
    },
    frame(r, t, dt, ptr) {
      sheets.forEach((s, i) => {
        if (gathering >= 0) {
          const k = clamp(dt * 6);
          const target: V3 = [((i % 3) - 1) * 0.015, -1.55 + i * 0.012, 0.2];
          s.p = [s.p[0] + (target[0] - s.p[0]) * k, s.p[1] + (target[1] - s.p[1]) * k, s.p[2] + (target[2] - s.p[2]) * k];
          const flat: V3 = [Math.PI / 2, (i % 2 ? 0.05 : -0.05) + i * 0.02, 0];
          s.rot = s.rot.map((a, j) => {
            const d = ((flat[j]! - a + Math.PI) % (2 * Math.PI)) - Math.PI;
            return a + d * k;
          }) as V3;
        } else {
          const wind: V3 = [0.95 + 0.55 * Math.sin(t * 0.7), 0.28 * Math.sin(t * 0.9 + s.p[0]), -0.25];
          s.v = s.v.map((v, j) => v + (wind[j]! - v) * clamp(dt * 1.5)) as V3;
          if (ptr.active) {
            const [sx, sy] = r.screen(s.p);
            const dx = sx - ptr.x;
            const dy = sy - ptr.y;
            const d = Math.hypot(dx, dy);
            if (d < 170 && d > 1) {
              const k = (1 - d / 170) * 9 * dt;
              s.v[0] += (dx / d) * k * 6;
              s.v[1] -= (dy / d) * k * 6;
              s.spin[1] += k * 2;
            }
          }
          s.p = [s.p[0] + s.v[0] * dt, s.p[1] + s.v[1] * dt, s.p[2] + s.v[2] * dt];
          s.rot = [s.rot[0] + s.spin[0] * dt, s.rot[1] + s.spin[1] * dt, s.rot[2] + s.spin[2] * dt];
          s.spin = s.spin.map((x) => x * 0.999) as V3;
          if (s.p[0] > 4) s.p[0] = -4;
          if (s.p[0] < -4) s.p[0] = 4;
          if (s.p[1] > 2.4) s.p[1] = -2.4;
          if (s.p[1] < -2.4) s.p[1] = 2.4;
          if (s.p[2] < -2.6) s.p[2] = 2.6;
        }
        // Paper isn't rigid: it bends along its width as it flutters.
        const curl = gathering >= 0 ? 0 : Math.sin(t * 3.1 + i) * 0.07;
        const bend = (x: number) => curl * (Math.pow((x / W) * 2, 2) - 1);
        const cols = [-W / 2, -W / 6, W / 6, W / 2];
        for (let k = 0; k < 3; k++) {
          const x0 = cols[k]!;
          const x1 = cols[k + 1]!;
          r.poly([local(s, x0, H / 2, bend(x0)), local(s, x1, H / 2, bend(x1)), local(s, x1, -H / 2, bend(x1)), local(s, x0, -H / 2, bend(x0))], PAPER, {
            back: "#cfcabd",
            shadow: k === 1,
          });
        }
        const nz = r.view(local(s, 0, 0, -1))[2] - r.view(s.p)[2];
        const front = nz < 0;
        if (front) {
          if (s.kind === 0)
            r.poly(
              [local(s, -W / 2, H / 2, -0.004), local(s, W / 2, H / 2, -0.004), local(s, W / 2, H * 0.33, -0.004), local(s, -W / 2, H * 0.33, -0.004)],
              pal.accent,
              { bias: -0.003 },
            );
          for (let k = 0; k < (s.kind === 2 ? 5 : 3); k++) {
            const y = H * 0.2 - k * 0.075;
            const len = s.kind === 0 ? 0.13 : [0.24, 0.18, 0.22, 0.14, 0.2][k]!;
            r.line(local(s, -W / 2 + 0.05, y, -0.006), local(s, -W / 2 + 0.05 + len, y, -0.006), "#5a6278", 1, 0.55);
            if (s.kind === 0) r.line(local(s, W / 2 - 0.1, y, -0.006), local(s, W / 2 - 0.05, y, -0.006), "#5a6278", 1, 0.55);
          }
          if (s.kind === 1) r.line(local(s, -0.08, -H / 2 + 0.07, -0.006), local(s, 0.07, -H / 2 + 0.1, -0.006), pal.accent, 1.5, 0.9);
        }
      });
      if (gathering >= 0) gathering += dt;
    },
  };
}

/* ---------------- network: the line to HR+ is cut ---------------- */

function network(pal: Palette): Scene {
  const R = 1.55;
  const cities: [number, number][] = [
    [0.35, -1.9],
    [0.62, -0.1],
    [0.22, 0.7],
    [0.4, 1.9],
    [-0.4, 2.6],
    [-0.55, -1.2],
    [0.1, 2.9],
    [0.85, 1.2],
  ];
  const origin: [number, number] = [0.22, 1.35];
  const arcs: [number, number][] = [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 4],
    [5, 0],
    [1, 7],
    [7, 3],
    [2, 6],
  ];
  const arcPt = (a: [number, number], b: [number, number], s: number): V3 => {
    const A = sph(a[0], a[1], 1);
    const B = sph(b[0], b[1], 1);
    const m: V3 = [A[0] + (B[0] - A[0]) * s, A[1] + (B[1] - A[1]) * s, A[2] + (B[2] - A[2]) * s];
    const l = Math.hypot(...m) || 1;
    const h = R * (1 + 0.28 * Math.sin(Math.PI * s));
    return [(m[0] / l) * h, (m[1] / l) * h, (m[2] / l) * h];
  };
  return {
    frame(r, t) {
      for (let lat = -60; lat <= 60; lat += 30) {
        const la = (lat * Math.PI) / 180;
        for (let k = 0; k < 48; k++) r.line(sph(la, (k / 48) * 6.283, R), sph(la, ((k + 1) / 48) * 6.283, R), "#ffffff", 1, 0.13);
      }
      for (let m = 0; m < 12; m++) {
        const lo = (m / 12) * 6.283;
        for (let k = 0; k < 24; k++)
          r.line(sph(-Math.PI / 2 + (k / 24) * Math.PI, lo, R), sph(-Math.PI / 2 + ((k + 1) / 24) * Math.PI, lo, R), "#ffffff", 1, 0.1);
      }
      arcs.forEach(([a, b], i) => {
        const A = cities[a]!;
        const B = cities[b]!;
        for (let k = 0; k < 24; k++) r.line(arcPt(A, B, k / 24), arcPt(A, B, (k + 1) / 24), "#ffffff", 1, 0.35);
        r.point(arcPt(A, B, (t * 0.3 + i * 0.17) % 1), 1.3, "#ffffff", 0.95, 4);
      });
      cities.forEach((c) => r.point(sph(c[0], c[1], R), 1.2, "#ffffff", 0.9, 4));
      // The broken line to HR+.
      const from = cities[2]!;
      for (let k = 0; k < 12; k++) r.line(arcPt(from, origin, k / 24), arcPt(from, origin, (k + 1) / 24), pal.accent, 1.5, 0.9);
      for (let k = 16; k < 24; k++) r.line(arcPt(from, origin, k / 24), arcPt(from, origin, (k + 1) / 24), pal.accent, 1.2, 0.35, [3, 4], -t * 10);
      const brk = arcPt(from, origin, 0.5);
      const rnd = rng(Math.floor(t * 12));
      for (let k = 0; k < 6; k++)
        r.point([brk[0] + (rnd() - 0.5) * 0.25, brk[1] + (rnd() - 0.5) * 0.25, brk[2] + (rnd() - 0.5) * 0.25], 0.7, pal.accent, rnd(), 3);
      const blink = 0.5 + 0.5 * Math.sin(t * 4);
      r.point(sph(origin[0], origin[1], R), 2, pal.accent, 0.4 + 0.6 * blink, 7);
      r.label(sph(origin[0], origin[1], R * 1.18), "HR+", pal.accent, 11, 0.9);
    },
  };
}

/* ---------------- maintenance: gears ---------------- */

function gearOutline(teeth: number, rOut: number): [number, number][] {
  const rIn = rOut - 0.16;
  const pts: [number, number][] = [];
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * 6.283;
    const step = 6.283 / teeth;
    for (const [f, rr] of [
      [0, rIn],
      [0.18, rOut],
      [0.5, rOut],
      [0.68, rIn],
    ] as [number, number][]) {
      const ang = a + f * step;
      pts.push([Math.cos(ang) * rr, Math.sin(ang) * rr]);
    }
  }
  return pts;
}

function maintenance(pal: Palette): Scene {
  const gears = [
    { teeth: 14, r: 1.0, c: [0, 0] as [number, number], dir: 1, color: pal.accent },
    { teeth: 10, r: 0.72, c: [1.52, -0.52] as [number, number], dir: -1.4, color: METAL },
    { teeth: 8, r: 0.56, c: [-0.71, 1.27] as [number, number], dir: -1.75, color: "#8e97ad" },
  ].map((g) => ({ ...g, outline: gearOutline(g.teeth, g.r) }));
  const hub = Array.from({ length: 16 }, (_, i) => [Math.cos((i / 16) * 6.283) * 0.22, Math.sin((i / 16) * 6.283) * 0.22] as [number, number]);
  return {
    frame(r, t) {
      gears.forEach((g, gi) => {
        const a = t * 0.6 * g.dir + gi * 0.13;
        const place = (p: V3): V3 => {
          const q = rotZ(p, a);
          return [q[0] + g.c[0] - 0.3, q[1] + g.c[1] - 0.25, q[2] + gi * 0.04];
        };
        r.prism(g.outline, 0.24, place, g.color, undefined, g.color);
        r.prism(hub, 0.3, place, "#3a4258");
      });
      const rnd = rng(Math.floor(t * 10));
      for (let k = 0; k < 5; k++) r.point([0.65 + rnd() * 0.2, -0.45 + rnd() * 0.3, -0.2], 0.6, pal.accent, rnd(), 3);
    },
  };
}

/* ---------------- lock: SSL ---------------- */

function roundRect(w: number, h: number, rad: number): [number, number][] {
  const pts: [number, number][] = [];
  const corners: [number, number, number][] = [
    [w / 2 - rad, h / 2 - rad, 0],
    [-w / 2 + rad, h / 2 - rad, Math.PI / 2],
    [-w / 2 + rad, -h / 2 + rad, Math.PI],
    [w / 2 - rad, -h / 2 + rad, (3 * Math.PI) / 2],
  ];
  for (const [cx, cy, a0] of corners)
    for (let k = 0; k <= 4; k++) pts.push([cx + Math.cos(a0 + (k / 4) * (Math.PI / 2)) * rad, cy + Math.sin(a0 + (k / 4) * (Math.PI / 2)) * rad]);
  return pts;
}

function lock(pal: Palette): Scene {
  const body = roundRect(1.5, 1.15, 0.18);
  const keyhole: [number, number][] = [
    ...Array.from(
      { length: 12 },
      (_, i) =>
        [Math.cos(Math.PI * 0.3 + (i / 11) * Math.PI * 2.4) * 0.12, 0.1 + Math.sin(Math.PI * 0.3 + (i / 11) * Math.PI * 2.4) * 0.12] as [number, number],
    ),
    [-0.07, -0.25],
    [0.07, -0.25],
  ];
  return {
    frame(r, t) {
      const cyc = t % 5;
      const lift = cyc < 2 ? 0 : cyc < 2.6 ? ease((cyc - 2) / 0.6) : cyc < 3.8 ? 1 : 1 - ease((cyc - 3.8) / 0.5);
      const swing = cyc > 2.6 && cyc < 3.8 ? Math.sin(((cyc - 2.6) / 1.2) * Math.PI) * 0.9 : 0;
      const place = (p: V3): V3 => [p[0], p[1] - 0.55, p[2]];
      r.prism(body, 0.55, place, pal.accent);
      r.poly(
        keyhole.map(([x, y]) => place([x, y, -0.29])),
        "#1b2238",
        { bias: -0.01 },
      );
      // Shackle: a tube along a U, lifting and swinging on its left leg.
      const top = 0.0 + lift * 0.38;
      const seg: V3[] = [];
      seg.push([-0.45, -0.05, 0]);
      for (let k = 0; k <= 16; k++) {
        const a = Math.PI - (k / 16) * Math.PI;
        seg.push([Math.cos(a) * 0.45, top + 0.55 + Math.sin(a) * 0.45, 0]);
      }
      seg.push([0.45, top + 0.1, 0]);
      const sw = seg.map((p) => {
        const q = rotY([p[0] + 0.45, p[1], p[2]], swing);
        return [q[0] - 0.45, q[1], q[2]] as V3;
      });
      sw[0] = [-0.45, -0.05, 0];
      sw[1] = [sw[1]![0], Math.max(sw[1]![1], 0.55 + top), sw[1]![2]];
      for (let k = 0; k < sw.length - 1; k++) r.tube(sw[k]!, sw[k + 1]!, METAL, 0.09);
      // A ring of certificate sparks orbiting.
      for (let k = 0; k < 28; k++) {
        const a = (k / 28) * 6.283 + t * 0.5;
        const p = rotX([Math.cos(a) * 2.1, 0, Math.sin(a) * 2.1], 0.35);
        r.point([p[0], p[1] - 0.2, p[2]], k % 7 === 0 ? 1.4 : 0.7, k % 7 === 0 ? pal.accent : "#ffffff", 0.8, 3);
      }
      if (cyc > 4.25 && cyc < 4.6) r.point([0.45, 0.05, -0.3], 4, pal.accent, 1 - (cyc - 4.25) / 0.35, 6);
    },
  };
}

/* ---------------- limit: hourglass ---------------- */

function limit(pal: Palette): Scene {
  const rnd = rng(429);
  const top: V3[] = [];
  const bot: V3[] = [];
  const cone = (y: number) => 0.08 + (Math.abs(y) / 1.2) * 0.8;
  for (let i = 0; i < 260; i++) {
    const y = 0.12 + rnd() * 1.05;
    const a = rnd() * 6.283;
    const rr = Math.sqrt(rnd()) * cone(y) * 0.82;
    top.push([Math.cos(a) * rr, y, Math.sin(a) * rr]);
    const yb = -1.2 + rnd() * 1.0;
    const rb = Math.sqrt(rnd()) * cone(yb) * 0.82;
    bot.push([Math.cos(a) * rb, yb, Math.sin(a) * rb]);
  }
  return {
    frame(r, t) {
      const T = 9;
      const u = (t % T) / T;
      const level = 1.17 - u * 1.0;
      const pile = -1.2 + u * 0.85;
      const fade = u > 0.92 ? 1 - (u - 0.92) / 0.08 : 1;
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * 6.283;
        const b = ((k + 1) / 24) * 6.283;
        for (const y of [1.25, -1.25]) r.line([Math.cos(a) * 0.95, y, Math.sin(a) * 0.95], [Math.cos(b) * 0.95, y, Math.sin(b) * 0.95], "#d8c39b", 2, 0.9);
        if (k % 2 === 0) {
          r.line([Math.cos(a) * 0.88, 1.2, Math.sin(a) * 0.88], [Math.cos(a) * 0.08, 0, Math.sin(a) * 0.08], "#ffffff", 1, 0.22);
          r.line([Math.cos(a) * 0.08, 0, Math.sin(a) * 0.08], [Math.cos(a) * 0.88, -1.2, Math.sin(a) * 0.88], "#ffffff", 1, 0.22);
        }
      }
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * 6.283 + 0.4;
        r.tube([Math.cos(a) * 1.02, -1.28, Math.sin(a) * 1.02], [Math.cos(a) * 1.02, 1.28, Math.sin(a) * 1.02], "#a8916b", 0.035);
      }
      top.forEach((p) => p[1] < level && r.point(p, 0.55, pal.accent, 0.9));
      bot.forEach((p) => p[1] < pile && Math.hypot(p[0], p[2]) < 0.82 * (pile - p[1] + 0.1) * 1.4 && r.point(p, 0.55, pal.accent, 0.9 * fade));
      if (u < 0.92)
        for (let k = 0; k < 14; k++) {
          const y = -((t * 2.2 + k / 14) % 1) * (0 - pile);
          r.point([Math.sin(k) * 0.02, y, Math.cos(k) * 0.02], 0.55, pal.accent, 0.95);
        }
    },
  };
}

/* ---------------- memory: blocks filling up ---------------- */

function memory(pal: Palette): Scene {
  const cells: V3[] = [];
  const s = 0.3;
  const g = 0.42;
  for (let y = 0; y < 3; y++) for (let z = 0; z < 3; z++) for (let x = 0; x < 6; x++) cells.push([(x - 2.5) * g, (y - 1) * g - 0.2, (z - 1) * g]);
  const cube = (c: V3, size: number, color: string, alpha = 1) => {
    const h = size / 2;
    const v = (x: number, y: number, z: number): V3 => [c[0] + x * h, c[1] + y * h, c[2] + z * h];
    const faces: V3[][] = [
      [v(-1, -1, -1), v(1, -1, -1), v(1, 1, -1), v(-1, 1, -1)],
      [v(1, -1, 1), v(-1, -1, 1), v(-1, 1, 1), v(1, 1, 1)],
      [v(-1, 1, -1), v(1, 1, -1), v(1, 1, 1), v(-1, 1, 1)],
      [v(-1, -1, 1), v(1, -1, 1), v(1, -1, -1), v(-1, -1, -1)],
      [v(1, -1, -1), v(1, -1, 1), v(1, 1, 1), v(1, 1, -1)],
      [v(-1, -1, 1), v(-1, -1, -1), v(-1, 1, -1), v(-1, 1, 1)],
    ];
    faces.forEach((f) => r0!.poly(f, color, { cull: true, alpha, stroke: "rgba(7,11,28,0.55)" }));
  };
  let r0: R3 | null = null;
  return {
    frame(r, t) {
      r0 = r;
      const T = 8;
      const u = (t % T) / T;
      const filled = Math.floor(clamp(u / 0.7) * cells.length);
      cells.forEach((c, i) => {
        const on = i < filled;
        cube(c, s, on ? pal.accent : "#2b3452", on ? 1 : 0.55);
      });
      if (u > 0.7) {
        const k = (u - 0.7) / 0.3;
        for (let i = 0; i < 6; i++) {
          const x = (i - 2.5) * g;
          const y = 0.75 + k * (1.2 + (i % 3) * 0.25);
          cube([x + Math.sin(i + k * 3) * 0.1, y, i % 2 ? 0.3 : -0.3], s * (1 - k * 0.4), "#ff6b6b", 1 - k);
        }
      }
    },
  };
}

/* ---------------- shield: access denied ---------------- */

function shieldOutline(): [number, number][] {
  const pts: [number, number][] = [];
  for (let k = 0; k <= 10; k++) {
    const x = -0.95 + (k / 10) * 1.9;
    pts.push([x, 0.95 + 0.12 * Math.cos((x / 0.95) * (Math.PI / 2))]);
  }
  for (let k = 1; k <= 14; k++) {
    const s = k / 14;
    pts.push([0.95 * Math.pow(Math.cos((s * Math.PI) / 2), 0.75), 0.95 - 2.2 * Math.pow(s, 1.25)]);
  }
  for (let k = 13; k >= 1; k--) {
    const s = k / 14;
    pts.push([-0.95 * Math.pow(Math.cos((s * Math.PI) / 2), 0.75), 0.95 - 2.2 * Math.pow(s, 1.25)]);
  }
  return pts.reverse();
}

function shield(pal: Palette): Scene {
  const outline = shieldOutline();
  const rnd = rng(403);
  const shots = Array.from({ length: 22 }, () => ({ dir: rotY(rotX([0, 0, -1], (rnd() - 0.5) * 2), rnd() * 6.283), off: rnd() }));
  return {
    frame(r, t) {
      const place = (p: V3): V3 => [p[0], p[1] + 0.05, p[2]];
      r.prism(outline, 0.26, place, pal.accent, "#3a4258");
      const plus = (x0: number, y0: number, x1: number, y1: number) =>
        r.poly([place([x0, y0, -0.15]), place([x1, y0, -0.15]), place([x1, y1, -0.15]), place([x0, y1, -0.15])], "#ffffff", { bias: -0.02 });
      plus(-0.09, 0.35, 0.09, -0.45);
      plus(-0.4, 0.04, 0.4, -0.14);
      const sy = Math.sin(t * 1.3) * 1.05;
      for (let k = 0; k < 64; k++) {
        const a = (k / 64) * 6.283;
        const b = ((k + 1) / 64) * 6.283;
        r.line([Math.cos(a) * 1.45, sy, Math.sin(a) * 1.45], [Math.cos(b) * 1.45, sy, Math.sin(b) * 1.45], pal.accent, 1.5, 0.7);
      }
      shots.forEach((s) => {
        const u = (t * 0.35 + s.off) % 1;
        const tri = u < 0.5 ? u * 2 : 2 - u * 2;
        const d = 4 - 2.2 * tri;
        const p: V3 = [s.dir[0] * d, s.dir[1] * d, s.dir[2] * d];
        const hit = tri > 0.93;
        r.point(p, hit ? 1.8 : 0.8, hit ? pal.accent : "#ffffff", hit ? 1 : 0.7, hit ? 6 : 3);
      });
    },
  };
}

/* ---------------- verify: an employee badge being scanned ---------------- */

function verify(pal: Palette): Scene {
  const card = roundRect(1.3, 1.9, 0.12);
  const photo = Array.from({ length: 24 }, (_, i) => [Math.cos((i / 24) * 6.283) * 0.3, 0.3 + Math.sin((i / 24) * 6.283) * 0.3] as [number, number]);
  return {
    frame(r, t) {
      const sway = Math.sin(t * 0.9) * 0.22;
      const place = (p: V3): V3 => {
        // Hangs from a lanyard clip at the top, swinging gently.
        const q = rotZ([p[0], p[1] - 0.95, p[2]], Math.sin(t * 1.1) * 0.05);
        const q2 = rotY(q, sway);
        return [q2[0], q2[1] + 0.85, q2[2]];
      };
      const { front } = r.prism(card, 0.05, place, "#ffffff", "#d9d5ca");
      void front;
      const onFace = (x: number, y: number): V3 => place([x, y, -0.03]);
      r.poly([onFace(-0.65, 0.95), onFace(0.65, 0.95), onFace(0.65, 0.62), onFace(-0.65, 0.62)], pal.accent, { bias: -0.01 });
      r.poly(
        photo.map(([x, y]) => onFace(x, y)),
        "#1b2238",
        { bias: -0.012 },
      );
      r.point(onFace(-0.1, 0.33), 1.1, "#5ee6ff", 1);
      r.point(onFace(0.1, 0.33), 1.1, "#5ee6ff", 1);
      [0.62, 0.48, 0.34].forEach((w, k) => r.line(onFace(-w / 2, -0.25 - k * 0.15), onFace(w / 2, -0.25 - k * 0.15), "#8a91a6", 2, 0.9));
      // Barcode.
      for (let k = 0; k < 18; k++) {
        const x = -0.45 + k * 0.053;
        r.line(onFace(x, -0.78), onFace(x, -0.62), "#1b2238", k % 3 ? 1.2 : 2.4, 0.9);
      }
      // Lanyard up out of frame.
      r.tube(place([0, 0.95, 0]), [0, 2.15, 0.15], pal.accent, 0.05);
      // The scanner beam sweeps down the card.
      const u = (t * 0.45) % 1;
      const y = 1.05 - u * 2.1;
      r.line(place([-0.85, y, -0.12]), place([0.85, y, -0.12]), pal.accent, 2.5, 0.95);
      r.line(place([-0.85, y + 0.04, -0.12]), place([0.85, y + 0.04, -0.12]), pal.accent, 6, 0.18);
      if (u > 0.92) r.point(place([0, 0.3, -0.2]), 6, "#7CF29A", (1 - u) * 12, 5);
    },
  };
}

/* ---------------- loader: the team orbiting while HR+ works ---------------- */

function loader(pal: Palette): Scene {
  const rings = [
    { tilt: 0.3, r: 1.15, n: 9, speed: 0.9 },
    { tilt: -0.9, r: 1.0, n: 7, speed: -1.2 },
    { tilt: 1.4, r: 0.85, n: 5, speed: 1.6 },
  ];
  const ink = pal.ink ?? "#ffffff";
  return {
    frame(r, t) {
      rings.forEach((g, gi) => {
        const pts: V3[] = [];
        for (let k = 0; k < g.n; k++) {
          const a = (k / g.n) * 6.283 + t * g.speed;
          pts.push(rotZ(rotX([Math.cos(a) * g.r, 0, Math.sin(a) * g.r], g.tilt), gi * 0.8));
        }
        for (let k = 0; k < 48; k++) {
          const a = (k / 48) * 6.283;
          const b = ((k + 1) / 48) * 6.283;
          r.line(
            rotZ(rotX([Math.cos(a) * g.r, 0, Math.sin(a) * g.r], g.tilt), gi * 0.8),
            rotZ(rotX([Math.cos(b) * g.r, 0, Math.sin(b) * g.r], g.tilt), gi * 0.8),
            ink,
            1,
            0.12,
          );
        }
        pts.forEach((p, k) => r.point(p, k === 0 ? 2.2 : 1.3, k === 0 ? pal.accent : ink, 1, k === 0 ? 6 : 3));
      });
      r.point([0, 0, 0], 3.2, pal.accent, 0.9 + 0.1 * Math.sin(t * 4), 7);
    },
  };
}

/** Build the scene for a family. Each sets its own camera. */
export function makeScene(family: Family, pal: Palette): Scene {
  const inner =
    family === "lost" || family === "dark"
      ? peopleGlobe(pal, family === "dark")
      : family === "storm"
        ? storm(pal)
        : family === "network"
          ? network(pal)
          : family === "maintenance"
            ? maintenance(pal)
            : family === "lock"
              ? lock(pal)
              : family === "limit"
                ? limit(pal)
                : family === "memory"
                  ? memory(pal)
                  : family === "verify"
                    ? verify(pal)
                    : family === "loader"
                      ? loader(pal)
                      : shield(pal);
  const cam: Record<Family, { spin: number; pitch: number; dist: number; zoom: number; sway?: number }> = {
    lost: { spin: 0.12, pitch: 0.32, dist: 5.4, zoom: 1 },
    dark: { spin: 0.05, pitch: 0.3, dist: 5.4, zoom: 1 },
    storm: { spin: 0, pitch: 0.08, dist: 5, zoom: 1, sway: 0.12 },
    network: { spin: 0.14, pitch: 0.3, dist: 5.6, zoom: 1 },
    maintenance: { spin: 0, pitch: 0.22, dist: 6, zoom: 1.25, sway: 0.35 },
    lock: { spin: 0, pitch: 0.18, dist: 6.2, zoom: 1.3, sway: 0.5 },
    limit: { spin: 0.25, pitch: 0.22, dist: 6.2, zoom: 1 },
    memory: { spin: 0, pitch: 0.45, dist: 6.4, zoom: 1.15, sway: 0.35 },
    shield: { spin: 0, pitch: 0.15, dist: 6.4, zoom: 1.25, sway: 0.35 },
    verify: { spin: 0, pitch: 0.08, dist: 6, zoom: 1.2, sway: 0.15 },
    loader: { spin: 0.2, pitch: 0.3, dist: 4.6, zoom: 2.5 },
  };
  const c = cam[family];
  return {
    gather: inner.gather,
    frame(r, t, dt, p) {
      const yaw = (c.spin ? t * c.spin : Math.sin(t * 0.35) * (c.sway ?? 0)) + p.nx * 0.55 + (family === "maintenance" ? 0.2 : family === "memory" ? 0.55 : 0);
      r.camera(yaw, c.pitch + p.ny * 0.25, c.dist, c.zoom, family === "storm" || family === "loader");
      inner.frame(r, t, dt, p);
      r.flush();
    },
  };
}
