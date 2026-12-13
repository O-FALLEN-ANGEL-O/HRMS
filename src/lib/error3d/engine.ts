/**
 * A tiny 3D renderer on a 2D canvas: perspective camera, depth fog, flat
 * shading and painter's-order drawing. Enough for the error-page scenes,
 * with no libraries, so the same code runs inside the app and inside the
 * static pages Cloudflare serves when the app itself is unreachable.
 */

export type V3 = [number, number, number];
export type Palette = { top: string; bottom: string; accent: string; glow: string; ink?: string };
export type Pointer = { x: number; y: number; nx: number; ny: number; active: boolean };

export type Scene = {
  frame(r: R3, t: number, dt: number, p: Pointer): void;
  gather?(): void;
};

type Prim = { z: number; draw(ctx: CanvasRenderingContext2D): void };

// Light from the upper left, in front of the scene (camera space: y up, -z towards the viewer).
const LIGHT: V3 = norm([-0.45, 0.7, -0.9]);

export function norm(v: V3): V3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

export function hexRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.replace(/./g, (c) => c + c) : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function shade(hex: string, k: number, a = 1) {
  const [r, g, b] = hexRgb(hex);
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(c * k)));
  return `rgba(${f(r)},${f(g)},${f(b)},${a})`;
}

export function rotX(p: V3, a: number): V3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [p[0], p[1] * c - p[2] * s, p[1] * s + p[2] * c];
}
export function rotY(p: V3, a: number): V3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c];
}
export function rotZ(p: V3, a: number): V3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]];
}

export class R3 {
  w = 0;
  h = 0;
  private prims: Prim[] = [];
  private cy = 1;
  private sy = 0;
  private cp = 1;
  private sp = 0;
  dist = 6;
  f = 1;
  /** Screen centre, nudged up a little so scenes sit behind the headline. */
  ox = 0;
  oy = 0;
  /** Draw lines like ink (slightly bowed, gone over twice). */
  sketch = true;
  /** Seconds, for the hand-held drift. */
  time = 0;

  constructor(readonly ctx: CanvasRenderingContext2D) {}

  size(w: number, h: number) {
    this.w = w;
    this.h = h;
  }

  /**
   * Wide screens: the object sits on the right and the words on the left.
   * Phones: the object on top, the words underneath. `full` centres it
   * across the whole screen (the paper storm).
   */
  camera(yaw: number, pitch: number, dist: number, zoom = 1, full = false) {
    // Hand-held: a slow, uneven drift from a few unrelated sine waves, so the
    // camera never moves in a perfect loop.
    const t = this.time;
    yaw += Math.sin(t * 0.31) * 0.025 + Math.sin(t * 0.17 + 1.3) * 0.02;
    pitch += Math.sin(t * 0.23 + 0.7) * 0.018 + Math.sin(t * 0.41) * 0.008;
    this.cy = Math.cos(yaw);
    this.sy = Math.sin(yaw);
    this.cp = Math.cos(pitch);
    this.sp = Math.sin(pitch);
    this.dist = dist;
    const wide = this.w >= 900;
    if (full) {
      this.ox = this.w / 2;
      this.oy = this.h / 2;
      this.f = Math.min(this.w, this.h * 1.3) * 0.62 * zoom;
    } else if (wide) {
      this.ox = this.w * 0.7;
      this.oy = this.h * 0.5;
      this.f = Math.min(this.w * 0.5, this.h * 1.05) * 0.95 * zoom;
    } else {
      this.ox = this.w / 2;
      this.oy = this.h * 0.3;
      this.f = Math.min(this.w * 0.95, this.h * 0.52) * 0.8 * zoom;
    }
  }

  /** World to camera space. */
  view(p: V3): V3 {
    const x = p[0] * this.cy + p[2] * this.sy;
    const z0 = -p[0] * this.sy + p[2] * this.cy;
    const y = p[1] * this.cp - z0 * this.sp;
    const z = p[1] * this.sp + z0 * this.cp;
    return [x, y, z];
  }

  /** Camera space to screen: [x, y, scale]. */
  project(c: V3): [number, number, number] {
    const s = this.f / Math.max(0.2, c[2] + this.dist);
    return [this.ox + c[0] * s, this.oy - c[1] * s, s];
  }

  screen(p: V3) {
    return this.project(this.view(p));
  }

  /** Further away is fainter. */
  fog(z: number) {
    return Math.max(0.12, Math.min(1, 1.05 - (z + 1.2) / 5.2));
  }

  line(a: V3, b: V3, color: string, width = 1, alpha = 1, dash?: number[], dashOffset = 0) {
    const ca = this.view(a);
    const cb = this.view(b);
    const z = (ca[2] + cb[2]) / 2;
    const [ax, ay] = this.project(ca);
    const [bx, by] = this.project(cb);
    const al = alpha * this.fog(z);
    // Ink, not a ruler: a slight bow that's stable per line, plus a fainter
    // second pass, like a pen going over it twice.
    const len = Math.hypot(bx - ax, by - ay);
    const seed = Math.sin(a[0] * 12.9898 + a[1] * 78.233 + b[2] * 37.719) * 43758.5453;
    const bow = (seed - Math.floor(seed) - 0.5) * Math.min(6, len * 0.06);
    const mx = (ax + bx) / 2 - ((by - ay) / (len || 1)) * bow;
    const my = (ay + by) / 2 + ((bx - ax) / (len || 1)) * bow;
    const sketch = this.sketch && !dash && len > 14;
    this.prims.push({
      z,
      draw: (ctx) => {
        ctx.globalAlpha = al;
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.lineCap = "round";
        if (dash) {
          ctx.setLineDash(dash);
          ctx.lineDashOffset = dashOffset;
        }
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        if (sketch) ctx.quadraticCurveTo(mx, my, bx, by);
        else ctx.lineTo(bx, by);
        ctx.stroke();
        if (sketch) {
          ctx.globalAlpha = al * 0.35;
          ctx.lineWidth = width * 0.7;
          ctx.beginPath();
          ctx.moveTo(ax + 0.6, ay - 0.4);
          ctx.quadraticCurveTo(mx - bow * 0.6, my + bow * 0.4, bx - 0.4, by + 0.6);
          ctx.stroke();
        }
        if (dash) ctx.setLineDash([]);
        ctx.lineCap = "butt";
      },
    });
  }

  /** A thick tube segment whose width follows perspective (world units). */
  tube(a: V3, b: V3, color: string, radius: number) {
    const ca = this.view(a);
    const cb = this.view(b);
    const z = (ca[2] + cb[2]) / 2;
    const [ax, ay, as] = this.project(ca);
    const [bx, by] = this.project(cb);
    const k = Math.max(0.55, Math.min(1.2, 1.1 - z * 0.18));
    this.prims.push({
      z,
      draw: (ctx) => {
        ctx.globalAlpha = 1;
        ctx.strokeStyle = shade(color, k);
        ctx.lineCap = "round";
        ctx.lineWidth = radius * 2 * as;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
        ctx.lineCap = "butt";
      },
    });
  }

  point(p: V3, radius: number, color: string, alpha = 1, glow = 0) {
    const c = this.view(p);
    const [x, y, s] = this.project(c);
    // Depth of field: things far behind the focus go soft and wide, like a lens.
    const blur = Math.max(0, c[2] - 0.6) * 0.9;
    const r = Math.max(0.6, radius * s * 0.06) * (1 + blur * 0.9);
    const al = (alpha * this.fog(c[2])) / (1 + blur * 1.4);
    this.prims.push({
      z: c[2] - 0.001,
      draw: (ctx) => {
        if (glow > 0) {
          const g = ctx.createRadialGradient(x, y, 0, x, y, r * glow);
          g.addColorStop(0, color);
          g.addColorStop(1, "rgba(0,0,0,0)");
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha = al * 0.5;
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(x, y, r * glow, 0, 6.283);
          ctx.fill();
          ctx.globalCompositeOperation = "source-over";
        }
        if (blur > 0.25) {
          const g2 = ctx.createRadialGradient(x, y, 0, x, y, r);
          g2.addColorStop(0, color);
          g2.addColorStop(0.7, color);
          g2.addColorStop(1, "rgba(0,0,0,0)");
          ctx.globalAlpha = al;
          ctx.fillStyle = g2;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, 6.283);
          ctx.fill();
          return;
        }
        ctx.globalAlpha = al;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, 6.283);
        ctx.fill();
      },
    });
  }

  /** Text pinned to a 3D point. */
  label(p: V3, text: string, color: string, px = 12, alpha = 1) {
    const c = this.view(p);
    const [x, y] = this.project(c);
    this.prims.push({
      z: c[2] - 0.002,
      draw: (ctx) => {
        ctx.globalAlpha = alpha;
        ctx.fillStyle = color;
        ctx.font = `600 ${px}px ui-sans-serif, system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(text, x, y);
      },
    });
  }

  /**
   * A flat polygon, lit by one light. `cull` hides faces turned away (solid
   * objects); `back` is used for the far side of two-sided things like paper.
   */
  poly(pts: V3[], color: string, opts: { cull?: boolean; back?: string; alpha?: number; stroke?: string; bias?: number; shadow?: boolean } = {}) {
    const c = pts.map((p) => this.view(p));
    // Newell normal, robust for any simple polygon.
    let nx = 0;
    let ny = 0;
    let nz = 0;
    for (let i = 0; i < c.length; i++) {
      const a = c[i]!;
      const b = c[(i + 1) % c.length]!;
      nx += (a[1] - b[1]) * (a[2] + b[2]);
      ny += (a[2] - b[2]) * (a[0] + b[0]);
      nz += (a[0] - b[0]) * (a[1] + b[1]);
    }
    const n = norm([nx, ny, nz]);
    // Facing the camera when the normal points towards it (negative z).
    const toCam = -n[2];
    if (opts.cull && toCam <= 0) return;
    const facing = toCam > 0;
    const lit = facing ? n : ([-n[0], -n[1], -n[2]] as V3);
    const diffuse = Math.max(0, lit[0] * LIGHT[0] + lit[1] * LIGHT[1] + lit[2] * LIGHT[2]);
    const z = c.reduce((s, v) => s + v[2], 0) / c.length + (opts.bias ?? 0);
    const scr = c.map((v) => this.project(v));
    const base = !facing && opts.back ? opts.back : color;
    const fill = shade(base, 0.5 + 0.55 * diffuse, 1);
    const al = (opts.alpha ?? 1) * Math.max(0.35, this.fog(z));
    this.prims.push({
      z,
      draw: (ctx) => {
        ctx.globalAlpha = al;
        ctx.fillStyle = fill;
        if (opts.shadow) {
          ctx.shadowColor = "rgba(0,0,0,0.4)";
          ctx.shadowBlur = 14;
          ctx.shadowOffsetY = 8;
        }
        ctx.beginPath();
        scr.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.closePath();
        ctx.fill();
        if (opts.shadow) {
          ctx.shadowColor = "transparent";
          ctx.shadowBlur = 0;
          ctx.shadowOffsetY = 0;
        }
        if (opts.stroke) {
          ctx.strokeStyle = opts.stroke;
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      },
    });
  }

  /** Extrude a flat outline (x, y) into a solid of depth d, centred on z = 0, then place it. */
  prism(outline: [number, number][], d: number, place: (p: V3) => V3, color: string, side?: string, frontColor?: string) {
    const front = outline.map(([x, y]) => place([x, y, -d / 2]));
    const back = outline.map(([x, y]) => place([x, y, d / 2]));
    this.poly([...back].reverse(), color, { cull: true });
    for (let i = 0; i < outline.length; i++) {
      const j = (i + 1) % outline.length;
      this.poly([front[i]!, back[i]!, back[j]!, front[j]!], side ?? color, { cull: true });
    }
    this.poly(front, frontColor ?? color, { cull: true });
    return { front, back };
  }

  flush() {
    const ctx = this.ctx;
    this.prims.sort((a, b) => b.z - a.z);
    for (const p of this.prims) p.draw(ctx);
    ctx.globalAlpha = 1;
    this.prims.length = 0;
  }
}

/** Small deterministic random, so scenes look the same on every load. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let x = Math.imul(s ^ (s >>> 15), 1 | s);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

export const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));

/** Scene colours for each HR+ colour scheme: always a deep, night version. */
export function paletteFor(scheme: string | undefined | null): Palette {
  if (scheme === "harbor") return { top: "#04131d", bottom: "#0b2a3a", accent: "#6ea0ff", glow: "rgba(110,160,255,0.55)" };
  if (scheme === "grove") return { top: "#08140f", bottom: "#14291f", accent: "#ee8a5c", glow: "rgba(238,138,92,0.5)" };
  return { top: "#070b1c", bottom: "#141c3a", accent: "#f3b23a", glow: "rgba(243,178,58,0.5)" };
}
