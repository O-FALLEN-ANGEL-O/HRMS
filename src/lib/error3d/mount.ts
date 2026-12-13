import { R3, rng, type Palette, type Pointer } from "./engine";
import { makeScene, type Family } from "./scenes";

/**
 * Run a scene on a canvas that fills its parent: sizing, pointer, the night
 * sky behind it, pausing in hidden tabs, and a single still frame for people
 * who prefer reduced motion. Returns controls for the page.
 */
export function mountScene(canvas: HTMLCanvasElement, family: Family, pal: Palette, reduced: boolean, opts: { transparent?: boolean; ink?: string } = {}) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return { gather() {}, destroy() {} };
  const r = new R3(ctx);
  const scene = makeScene(family, opts.ink ? { ...pal, ink: opts.ink } : pal);
  const pointer: Pointer = { x: 0, y: 0, nx: 0, ny: 0, active: false };
  const target = { nx: 0, ny: 0 };
  let w = 0;
  let h = 0;
  let dust: { x: number; y: number; r: number; d: number; tw: number }[] = [];
  let shoot: { x: number; y: number; vx: number; vy: number; life: number } | null = null;
  let nextShoot = 4;
  let raf = 0;
  let last = performance.now();
  let t = 1.5;

  const size = () => {
    const parent = canvas.parentElement;
    w = parent?.clientWidth || window.innerWidth;
    h = parent?.clientHeight || window.innerHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    r.size(w, h);
    const rnd = rng(7);
    dust = Array.from({ length: Math.round((w * h) / 7000) }, () => ({
      x: rnd() * w,
      y: rnd() * h,
      r: rnd() * 1.1 + 0.2,
      d: rnd() * 0.7 + 0.2,
      tw: rnd() * 6.28,
    }));
    if (reduced) draw(0);
  };

  const sky = () => {
    if (opts.transparent) {
      ctx.clearRect(0, 0, w, h);
      return;
    }
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, pal.top);
    g.addColorStop(1, pal.bottom);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const glow = ctx.createRadialGradient(w / 2, h * 0.46, 0, w / 2, h * 0.46, Math.max(w, h) * 0.55);
    glow.addColorStop(0, pal.glow);
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
    for (const d of dust) {
      ctx.globalAlpha = (0.25 + 0.35 * (0.5 + 0.5 * Math.sin(t * 1.3 + d.tw))) * d.d;
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(d.x - pointer.nx * 14 * d.d, d.y - pointer.ny * 14 * d.d, d.r, 0, 6.283);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  };

  const shooting = (dt: number) => {
    nextShoot -= dt;
    if (!shoot && nextShoot <= 0) {
      shoot = { x: w * (0.1 + Math.random() * 0.6), y: h * Math.random() * 0.3, vx: 520 + Math.random() * 260, vy: 160 + Math.random() * 120, life: 1 };
      nextShoot = 7 + Math.random() * 7;
    }
    if (!shoot) return;
    shoot.x += shoot.vx * dt;
    shoot.y += shoot.vy * dt;
    shoot.life -= dt * 1.1;
    const tail = ctx.createLinearGradient(shoot.x, shoot.y, shoot.x - shoot.vx * 0.18, shoot.y - shoot.vy * 0.18);
    tail.addColorStop(0, `rgba(255,255,255,${Math.max(0, shoot.life)})`);
    tail.addColorStop(1, "rgba(255,255,255,0)");
    ctx.strokeStyle = tail;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(shoot.x, shoot.y);
    ctx.lineTo(shoot.x - shoot.vx * 0.18, shoot.y - shoot.vy * 0.18);
    ctx.stroke();
    if (shoot.life <= 0) shoot = null;
  };

  // Film grain: a small noise tile, re-placed every frame.
  const grain = document.createElement("canvas");
  grain.width = grain.height = 128;
  const gctx = grain.getContext("2d");
  if (gctx) {
    const img = gctx.createImageData(128, 128);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 22;
    }
    gctx.putImageData(img, 0, 0);
  }
  const pattern = ctx.createPattern(grain, "repeat");
  const film = () => {
    if (!pattern) return;
    ctx.save();
    ctx.globalCompositeOperation = "overlay";
    ctx.translate(Math.floor(Math.random() * 128), Math.floor(Math.random() * 128));
    ctx.fillStyle = pattern;
    ctx.fillRect(-128, -128, w + 256, h + 256);
    ctx.restore();
  };

  const vignette = () => {
    const v = ctx.createRadialGradient(w / 2, h * 0.45, Math.min(w, h) * 0.25, w / 2, h * 0.5, Math.max(w, h) * 0.78);
    v.addColorStop(0, "rgba(0,0,0,0)");
    v.addColorStop(1, "rgba(0,0,0,0.5)");
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, w, h);
  };

  function draw(dt: number) {
    pointer.nx += (target.nx - pointer.nx) * Math.min(1, dt * 4 || 1);
    pointer.ny += (target.ny - pointer.ny) * Math.min(1, dt * 4 || 1);
    sky();
    if (!reduced && !opts.transparent) shooting(dt);
    r.time = t;
    scene.frame(r, t, dt, pointer);
    if (!opts.transparent) {
      vignette();
      film();
    }
  }

  const loop = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    t += dt;
    draw(dt);
    raf = requestAnimationFrame(loop);
  };
  const move = (e: PointerEvent) => {
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.active = true;
    target.nx = (e.clientX / w - 0.5) * 2;
    target.ny = (e.clientY / h - 0.5) * 2;
  };
  const up = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") pointer.active = false;
  };
  const leave = () => {
    pointer.active = false;
    target.nx = 0;
    target.ny = 0;
  };
  const vis = () => {
    cancelAnimationFrame(raf);
    if (!document.hidden && !reduced) {
      last = performance.now();
      raf = requestAnimationFrame(loop);
    }
  };
  // Phones: tilt the device to look around.
  const tilt = (e: DeviceOrientationEvent) => {
    if (e.gamma == null || e.beta == null) return;
    target.nx = Math.max(-1, Math.min(1, e.gamma / 30));
    target.ny = Math.max(-1, Math.min(1, (e.beta - 45) / 30));
  };

  size();
  window.addEventListener("resize", size);
  if (!reduced) {
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerdown", move, { passive: true });
    window.addEventListener("pointerup", up);
    window.addEventListener("deviceorientation", tilt);
    document.documentElement.addEventListener("pointerleave", leave);
    document.addEventListener("visibilitychange", vis);
    raf = requestAnimationFrame(loop);
  }
  return {
    gather() {
      scene.gather?.();
    },
    destroy() {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", size);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("deviceorientation", tilt);
      document.documentElement.removeEventListener("pointerleave", leave);
      document.removeEventListener("visibilitychange", vis);
    },
  };
}

export type { Family };
