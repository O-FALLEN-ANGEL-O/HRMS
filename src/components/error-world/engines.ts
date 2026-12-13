/**
 * Canvas scenes for the error pages. Plain 2D canvas, no libraries:
 *  - "constellation": the company as an org chart drawn in stars. One star is
 *    missing; that's the page you asked for. Stars lean towards your pointer.
 *  - "storm": a gust of HR paperwork (payslips, letters) tumbling through the
 *    air. Your pointer pushes the paper away; "Try again" gathers it up.
 */

export type Palette = { top: string; bottom: string; accent: string; glow: string };
export type Pointer = { x: number; y: number; active: boolean };
export type Scene = {
  resize(w: number, h: number): void;
  frame(t: number, dt: number, p: Pointer): void;
  gather?(): void;
};

/** Small deterministic random, so a scene looks the same on every load. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let x = Math.imul(s ^ (s >>> 15), 1 | s);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function sky(ctx: CanvasRenderingContext2D, w: number, h: number, pal: Palette) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, pal.top);
  g.addColorStop(1, pal.bottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const v = ctx.createRadialGradient(w / 2, h * 0.45, Math.min(w, h) * 0.2, w / 2, h * 0.5, Math.max(w, h) * 0.75);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(0,0,0,0.45)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
}

/* ------------------------------------------------------------------ */
/* 404: the org chart in the sky                                       */
/* ------------------------------------------------------------------ */

type Star = { bx: number; by: number; ox: number; oy: number; vx: number; vy: number; r: number; lead: boolean; tw: number; team: number };
type Team = { stars: number[]; links: [number, number][] };

/** Team layouts in a 0..1 box: a lead and the people under them. */
const SHAPES: { x: number; y: number; p: number }[][] = [
  [
    { x: 0.5, y: 0, p: -1 },
    { x: 0.15, y: 0.45, p: 0 },
    { x: 0.5, y: 0.5, p: 0 },
    { x: 0.85, y: 0.45, p: 0 },
    { x: 0.05, y: 1, p: 1 },
    { x: 0.32, y: 0.95, p: 1 },
    { x: 0.7, y: 1, p: 3 },
  ],
  [
    { x: 0.5, y: 0, p: -1 },
    { x: 0.2, y: 0.5, p: 0 },
    { x: 0.8, y: 0.5, p: 0 },
    { x: 0.1, y: 1, p: 1 },
    { x: 0.45, y: 1, p: 1 },
    { x: 0.95, y: 0.95, p: 2 },
  ],
  [
    { x: 0.5, y: 0, p: -1 },
    { x: 0.1, y: 0.55, p: 0 },
    { x: 0.42, y: 0.6, p: 0 },
    { x: 0.75, y: 0.55, p: 0 },
    { x: 1, y: 0.4, p: 0 },
  ],
];

export function constellation(ctx: CanvasRenderingContext2D, pal: Palette): Scene {
  let w = 0;
  let h = 0;
  let dust: { x: number; y: number; r: number; d: number; tw: number }[] = [];
  let stars: Star[] = [];
  let teams: Team[] = [];
  let missing = { x: 0, y: 0, from: 0 };
  let shoot: { x: number; y: number; vx: number; vy: number; life: number } | null = null;
  let nextShoot = 3;

  const build = () => {
    const r = rng(404);
    const narrow = w < 700;
    dust = Array.from({ length: Math.round((w * h) / 9000) }, () => ({ x: r() * w, y: r() * h, r: r() * 1.1 + 0.2, d: r() * 0.6 + 0.2, tw: r() * 6.28 }));
    // Teams sit around the edges so the message in the middle stays clear.
    const boxes = narrow
      ? [
          { x: 0.06, y: 0.08, w: 0.5, h: 0.14, s: 0 },
          { x: 0.6, y: 0.12, w: 0.34, h: 0.12, s: 2 },
          { x: 0.08, y: 0.76, w: 0.38, h: 0.12, s: 1 },
          { x: 0.56, y: 0.72, w: 0.36, h: 0.14, s: 0 },
        ]
      : [
          { x: 0.05, y: 0.1, w: 0.22, h: 0.2, s: 0 },
          { x: 0.72, y: 0.08, w: 0.22, h: 0.18, s: 1 },
          { x: 0.06, y: 0.66, w: 0.2, h: 0.18, s: 2 },
          { x: 0.74, y: 0.64, w: 0.2, h: 0.2, s: 0 },
          { x: 0.36, y: 0.04, w: 0.14, h: 0.1, s: 2 },
        ];
    stars = [];
    teams = [];
    boxes.forEach((b, ti) => {
      const shape = SHAPES[b.s]!;
      const base = stars.length;
      const team: Team = { stars: [], links: [] };
      shape.forEach((n, i) => {
        // The second team is missing one person: the page you asked for.
        if (ti === 1 && i === shape.length - 1) {
          missing = { x: (b.x + n.x * b.w) * w, y: (b.y + n.y * b.h) * h, from: base + n.p };
          return;
        }
        stars.push({
          bx: (b.x + n.x * b.w) * w,
          by: (b.y + n.y * b.h) * h,
          ox: 0,
          oy: 0,
          vx: 0,
          vy: 0,
          r: n.p === -1 ? 3.6 : 2 + r() * 1.2,
          lead: n.p === -1,
          tw: r() * 6.28,
          team: ti,
        });
        team.stars.push(base + i);
        if (n.p >= 0) team.links.push([base + n.p, base + i]);
      });
      teams.push(team);
    });
  };

  return {
    resize(nw, nh) {
      w = nw;
      h = nh;
      build();
    },
    frame(t, dt, p) {
      sky(ctx, w, h, pal);
      const px = p.active ? (p.x - w / 2) / w : 0;
      const py = p.active ? (p.y - h / 2) / h : 0;

      // Far dust drifts with a little parallax.
      for (const d of dust) {
        const a = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(t * 1.3 + d.tw));
        ctx.fillStyle = `rgba(255,255,255,${a * d.d})`;
        ctx.beginPath();
        ctx.arc(d.x - px * 18 * d.d, d.y - py * 18 * d.d, d.r, 0, 6.283);
        ctx.fill();
      }

      // Stars lean towards the pointer, then spring home.
      for (const s of stars) {
        const sx = s.bx + s.ox;
        const sy = s.by + s.oy;
        let fx = -s.ox * 9;
        let fy = -s.oy * 9;
        if (p.active) {
          const dx = p.x - sx;
          const dy = p.y - sy;
          const dist = Math.hypot(dx, dy);
          if (dist < 170 && dist > 1) {
            const k = (1 - dist / 170) * 260;
            fx += (dx / dist) * k;
            fy += (dy / dist) * k;
          }
        }
        s.vx = (s.vx + fx * dt) * 0.9;
        s.vy = (s.vy + fy * dt) * 0.9;
        s.ox += s.vx * dt * 8;
        s.oy += s.vy * dt * 8;
      }
      const pos = (i: number) => {
        const s = stars[i]!;
        return [s.bx + s.ox, s.by + s.oy + Math.sin(t * 0.8 + s.tw) * 2] as const;
      };

      // Reporting lines.
      ctx.lineWidth = 1;
      for (const team of teams)
        for (const [a, b] of team.links) {
          const [ax, ay] = pos(a);
          const [bx, by] = pos(b);
          ctx.strokeStyle = "rgba(255,255,255,0.16)";
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(bx, by);
          ctx.stroke();
        }

      // The empty seat: a dashed line to where someone should be.
      const [fx0, fy0] = pos(missing.from);
      ctx.save();
      ctx.setLineDash([3, 5]);
      ctx.lineDashOffset = -t * 12;
      ctx.strokeStyle = pal.accent;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.moveTo(fx0, fy0);
      ctx.lineTo(missing.x, missing.y);
      ctx.stroke();
      const pulse = 0.5 + 0.5 * Math.sin(t * 2.2);
      ctx.globalAlpha = 0.35 + 0.45 * pulse;
      ctx.beginPath();
      ctx.arc(missing.x, missing.y, 9 + pulse * 4, 0, 6.283);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = pal.accent;
      ctx.globalAlpha = 0.6 + 0.4 * pulse;
      ctx.font = "600 12px ui-sans-serif, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("?", missing.x, missing.y + 0.5);
      ctx.globalAlpha = 1;

      // Pointer reaches out to nearby stars.
      if (p.active)
        stars.forEach((_, i) => {
          const [sx, sy] = pos(i);
          const d = Math.hypot(p.x - sx, p.y - sy);
          if (d < 170) {
            ctx.strokeStyle = `rgba(255,255,255,${0.28 * (1 - d / 170)})`;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(sx, sy);
            ctx.stroke();
          }
        });

      // The people.
      stars.forEach((s, i) => {
        const [sx, sy] = pos(i);
        const near = p.active ? Math.max(0, 1 - Math.hypot(p.x - sx, p.y - sy) / 170) : 0;
        const tw = 0.75 + 0.25 * Math.sin(t * 2 + s.tw);
        const r = s.r * (1 + near * 0.6);
        const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r * 6);
        g.addColorStop(0, s.lead ? pal.glow : "rgba(255,255,255,0.35)");
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.globalAlpha = tw;
        ctx.beginPath();
        ctx.arc(sx, sy, r * 6, 0, 6.283);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = s.lead ? pal.accent : "#fff";
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, 6.283);
        ctx.fill();
      });

      // Now and then, a shooting star.
      nextShoot -= dt;
      if (!shoot && nextShoot <= 0) {
        shoot = { x: w * (0.2 + Math.random() * 0.6), y: h * Math.random() * 0.3, vx: 520 + Math.random() * 240, vy: 180 + Math.random() * 120, life: 1 };
        nextShoot = 6 + Math.random() * 6;
      }
      if (shoot) {
        shoot.x += shoot.vx * dt;
        shoot.y += shoot.vy * dt;
        shoot.life -= dt * 1.1;
        const tail = ctx.createLinearGradient(shoot.x, shoot.y, shoot.x - shoot.vx * 0.18, shoot.y - shoot.vy * 0.18);
        tail.addColorStop(0, `rgba(255,255,255,${Math.max(0, shoot.life)})`);
        tail.addColorStop(1, "rgba(255,255,255,0)");
        ctx.strokeStyle = tail;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(shoot.x, shoot.y);
        ctx.lineTo(shoot.x - shoot.vx * 0.18, shoot.y - shoot.vy * 0.18);
        ctx.stroke();
        if (shoot.life <= 0) shoot = null;
      }
    },
  };
}

/* ------------------------------------------------------------------ */
/* Error: a storm of paperwork                                         */
/* ------------------------------------------------------------------ */

type Sheet = { x: number; y: number; vx: number; vy: number; rot: number; vr: number; flip: number; vf: number; s: number; depth: number; kind: 0 | 1 | 2 };

export function storm(ctx: CanvasRenderingContext2D, pal: Palette): Scene {
  let w = 0;
  let h = 0;
  let sheets: Sheet[] = [];
  let gathering = -1;
  let motes: { x: number; y: number; r: number; v: number }[] = [];

  const build = () => {
    const r = rng(500);
    const n = Math.max(14, Math.min(30, Math.round((w * h) / 42000)));
    sheets = Array.from({ length: n }, () => {
      const depth = 0.45 + r() * 0.55;
      return {
        x: r() * w,
        y: r() * h,
        vx: 0,
        vy: 0,
        rot: r() * 6.28,
        vr: (r() - 0.5) * 1.6,
        flip: r() * 6.28,
        vf: 0.8 + r() * 1.6,
        s: (26 + r() * 22) * depth * (w < 700 ? 0.85 : 1),
        depth,
        kind: (r() < 0.35 ? 0 : r() < 0.6 ? 1 : 2) as 0 | 1 | 2,
      };
    }).sort((a, b) => a.depth - b.depth);
    motes = Array.from({ length: 50 }, () => ({ x: r() * w, y: r() * h, r: r() * 1.2 + 0.3, v: 30 + r() * 60 }));
  };

  const drawSheet = (s: Sheet) => {
    const sw = s.s;
    const sh = s.s * 1.32;
    const face = Math.cos(s.flip);
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.rot);
    ctx.scale(Math.max(0.08, Math.abs(face)), 1);
    ctx.globalAlpha = 0.35 + s.depth * 0.65;
    // Paper, with the back a little darker as it turns over.
    ctx.fillStyle = face > 0 ? "#f7f5ef" : "#d9d5ca";
    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = 10 * s.depth;
    ctx.shadowOffsetY = 4 * s.depth;
    ctx.beginPath();
    ctx.roundRect(-sw / 2, -sh / 2, sw, sh, 2.5);
    ctx.fill();
    ctx.shadowColor = "transparent";
    if (face > 0) {
      const pad = sw * 0.14;
      if (s.kind === 0) {
        // Payslip: coloured header and figures on the right.
        ctx.fillStyle = pal.accent;
        ctx.fillRect(-sw / 2, -sh / 2, sw, sh * 0.13);
      }
      ctx.fillStyle = "rgba(24,32,58,0.22)";
      const rows = s.kind === 2 ? 6 : 4;
      for (let i = 0; i < rows; i++) {
        const y = -sh / 2 + sh * (0.24 + i * (0.62 / rows));
        const lw = (sw - pad * 2) * (s.kind === 0 ? 0.55 : [0.9, 0.7, 0.85, 0.6, 0.8, 0.5][i]!);
        ctx.fillRect(-sw / 2 + pad, y, lw, Math.max(1.2, sh * 0.03));
        if (s.kind === 0) ctx.fillRect(sw / 2 - pad - sw * 0.2, y, sw * 0.2, Math.max(1.2, sh * 0.03));
      }
      if (s.kind === 1) {
        // Letter: a signature squiggle.
        ctx.strokeStyle = pal.accent;
        ctx.lineWidth = Math.max(1, sw * 0.04);
        ctx.beginPath();
        const y = sh * 0.36;
        ctx.moveTo(-sw / 2 + pad, y);
        ctx.bezierCurveTo(-sw * 0.2, y - sh * 0.08, -sw * 0.05, y + sh * 0.08, sw * 0.12, y - sh * 0.02);
        ctx.stroke();
      }
    }
    ctx.restore();
  };

  return {
    resize(nw, nh) {
      w = nw;
      h = nh;
      build();
    },
    gather() {
      gathering = 0;
    },
    frame(t, dt, p) {
      sky(ctx, w, h, pal);
      // A warm lamp glow behind the message.
      const lamp = ctx.createRadialGradient(w / 2, h * 0.42, 0, w / 2, h * 0.42, Math.max(w, h) * 0.5);
      lamp.addColorStop(0, pal.glow);
      lamp.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = lamp;
      ctx.globalAlpha = 0.35;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;

      for (const m of motes) {
        m.x += m.v * dt;
        m.y += Math.sin(t + m.x * 0.01) * 8 * dt;
        if (m.x > w + 4) m.x = -4;
        ctx.fillStyle = "rgba(255,255,255,0.18)";
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, 6.283);
        ctx.fill();
      }

      if (gathering >= 0) gathering += dt;
      const stackX = w / 2;
      const stackY = h * 0.88;
      sheets.forEach((s, i) => {
        if (gathering >= 0) {
          // Everything settles into a neat pile.
          const k = Math.min(1, gathering * 2.2);
          s.x += (stackX + (i % 3) - 1 - s.x) * k * 0.2;
          s.y += (stackY - i * 0.6 - s.y) * k * 0.2;
          s.rot += ((i % 2 ? 0.04 : -0.04) - (s.rot % 6.283)) * k * 0.2;
          s.flip += (0 - (s.flip % 6.283)) * k * 0.2;
        } else {
          // Gusty wind: a steady breeze with swirls through it.
          const gust = 60 + 50 * Math.sin(t * 0.7) + 30 * Math.sin(t * 1.9 + s.y * 0.01);
          const swirl = Math.sin(s.x * 0.006 + t * 0.9) * 70;
          let ax = (gust - s.vx) * 1.4;
          let ay = (swirl + 20 - s.vy) * 1.4;
          if (p.active) {
            const dx = s.x - p.x;
            const dy = s.y - p.y;
            const d = Math.hypot(dx, dy);
            if (d < 180 && d > 1) {
              const k = (1 - d / 180) * 2400;
              ax += (dx / d) * k;
              ay += (dy / d) * k;
              s.vr += (dx > 0 ? 1 : -1) * dt * 3;
            }
          }
          s.vx += ax * dt;
          s.vy += ay * dt;
          s.vr *= 0.995;
          s.x += s.vx * dt * s.depth;
          s.y += s.vy * dt * s.depth;
          s.rot += s.vr * dt;
          s.flip += s.vf * dt;
          const m = s.s;
          if (s.x > w + m) s.x = -m;
          if (s.x < -m) s.x = w + m;
          if (s.y > h + m) s.y = -m;
          if (s.y < -m) s.y = h + m;
        }
        drawSheet(s);
      });
    },
  };
}

/** Scene colours for each HR+ colour scheme: always a deep, night version. */
export function paletteFor(scheme: string | undefined): Palette {
  if (scheme === "harbor") return { top: "#04131d", bottom: "#0b2a3a", accent: "#6ea0ff", glow: "rgba(110,160,255,0.55)" };
  if (scheme === "grove") return { top: "#08140f", bottom: "#14291f", accent: "#ee8a5c", glow: "rgba(238,138,92,0.5)" };
  return { top: "#070b1c", bottom: "#141c3a", accent: "#f3b23a", glow: "rgba(243,178,58,0.5)" };
}
