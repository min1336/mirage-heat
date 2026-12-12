import type { Building, CarSpec, Vec2 } from '../types';
import { flicker } from '../world/city';
import { hash1 } from '../core/math';

/** Procedural art. No external assets: every sprite is drawn from code. */

export function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

const carCache = new Map<string, HTMLCanvasElement>();

/** lit-floor pattern is static per building; recomputing it every frame was
 *  thousands of hashes and stroke calls. Cache the segment table. */
type WinSeg = { edge: number; row: number; t0: number; t1: number; warm: boolean };
const winCache = new WeakMap<Building, WinSeg[]>();

function windowsFor(b: Building): WinSeg[] {
  const hit = winCache.get(b);
  if (hit) return hit;
  const segs: WinSeg[] = [];
  const rows = Math.max(2, Math.min(9, Math.round(b.height / 34)));
  const perFace = 5;
  for (let edge = 0; edge < 4; edge++) {
    for (let r = 1; r < rows; r++) {
      for (let sIdx = 0; sIdx < perFace; sIdx++) {
        const key = b.seed + r * 131 + sIdx * 17 + Math.floor(b.x) + edge * 977;
        if (hash1(key) < 0.35) continue;
        segs.push({
          edge,
          row: r,
          t0: sIdx / perFace + 0.02,
          t1: (sIdx + 1) / perFace - 0.02,
          warm: hash1(key + 9) > -0.1,
        });
      }
    }
  }
  winCache.set(b, segs);
  return segs;
}

const glowHueCache = new Map<number, HTMLCanvasElement>();
export function glowForHue(hue: number): HTMLCanvasElement {
  const bucket = Math.round(hue / 10) * 10;
  const hit = glowHueCache.get(bucket);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(64, 64, 2, 64, 64, 62);
  grd.addColorStop(0, `hsla(${bucket}, 100%, 68%, 0.85)`);
  grd.addColorStop(0.45, `hsla(${bucket}, 100%, 58%, 0.22)`);
  grd.addColorStop(1, `hsla(${bucket}, 100%, 50%, 0)`);
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  glowHueCache.set(bucket, c);
  return c;
}

/**
 * Cars are drawn once per spec+colour into a small offscreen canvas, then
 * blitted and rotated. Keeps 80+ cars cheap at 60 fps.
 */
export function carSprite(spec: CarSpec, kind: 'player' | 'cop' | 'traffic'): HTMLCanvasElement {
  const key = `${spec.key}|${spec.body}|${kind}`;
  const hit = carCache.get(key);
  if (hit) return hit;
  const pad = 26;
  const c = document.createElement('canvas');
  const scale = 2;
  const w = (spec.length + pad * 2) * scale;
  const h = (spec.width + pad * 2) * scale;
  c.width = Math.ceil(w);
  c.height = Math.ceil(h);
  const ctx = c.getContext('2d')!;
  ctx.scale(scale, scale);
  ctx.translate(spec.length / 2 + pad, spec.width / 2 + pad);

  const L = spec.length;
  const W = spec.width;

  // body
  const g = ctx.createLinearGradient(0, -W / 2, 0, W / 2);
  g.addColorStop(0, shade(spec.body, 1.18));
  g.addColorStop(0.5, spec.body);
  g.addColorStop(1, shade(spec.body, 0.62));
  ctx.fillStyle = g;
  roundRect(ctx, -L / 2, -W / 2, L, W, 7);
  ctx.fill();

  if (kind === 'cop') {
    ctx.fillStyle = '#111827';
    ctx.fillRect(-L / 2 + 4, -W / 2 + 1, L * 0.28, W - 2);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(L * 0.16, -W / 2, L * 0.24, W);
  }

  // cabin / glass
  ctx.fillStyle = 'rgba(12,20,32,0.88)';
  roundRect(ctx, -L * 0.16, -W / 2 + 3.2, L * 0.42, W - 6.4, 4);
  ctx.fill();
  ctx.fillStyle = 'rgba(90,200,255,0.22)';
  roundRect(ctx, -L * 0.1, -W / 2 + 4, L * 0.2, W - 8, 3);
  ctx.fill();

  // roof highlight
  ctx.fillStyle = shade(spec.body, 1.06);
  roundRect(ctx, -L * 0.12, -W / 2 + 2.4, L * 0.3, W - 4.8, 4);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  roundRect(ctx, -L * 0.1, -W / 2 + 3, L * 0.26, 2.2, 1);
  ctx.fill();

  // wheels
  ctx.fillStyle = '#0a0c10';
  for (const sx of [-L * 0.3, L * 0.32]) {
    ctx.fillRect(sx - L * 0.075, -W / 2 - 0.5, L * 0.15, 3.4);
    ctx.fillRect(sx - L * 0.075, W / 2 - 2.9, L * 0.15, 3.4);
  }

  // lights
  ctx.fillStyle = kind === 'cop' ? '#dbeafe' : '#fff6cf';
  ctx.fillRect(L / 2 - 3.2, -W / 2 + 3, 2.6, 3.4);
  ctx.fillRect(L / 2 - 3.2, W / 2 - 6.4, 2.6, 3.4);
  ctx.fillStyle = '#ff3b3b';
  ctx.fillRect(-L / 2 + 1, -W / 2 + 2.6, 2, 3.2);
  ctx.fillRect(-L / 2 + 1, W / 2 - 5.8, 2, 3.2);

  if (kind === 'cop') {
    // light bar
    ctx.fillStyle = '#22283a';
    ctx.fillRect(-L * 0.06, -W / 2 + 2, L * 0.16, W - 4);
  }

  // accent stripe
  ctx.fillStyle = spec.accent;
  ctx.globalAlpha = 0.9;
  ctx.fillRect(-L * 0.42, -W / 2 + 1.4, L * 0.12, 1.6);
  ctx.fillRect(-L * 0.42, W / 2 - 3, L * 0.12, 1.6);
  ctx.globalAlpha = 1;

  carCache.set(key, c);
  return c;
}

export function drawCar(
  ctx: CanvasRenderingContext2D,
  sprite: HTMLCanvasElement,
  pos: Vec2,
  heading: number,
  spec: CarSpec,
  opts: { brake?: boolean; boost?: boolean; neon?: boolean; t: number; copFlash?: number }
): void {
  const pad = 26;
  ctx.save();
  ctx.translate(pos.x, pos.y);

  // ground shadow
  ctx.save();
  ctx.rotate(heading);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(2, 3, spec.length * 0.52, spec.width * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (opts.neon) {
    const g = ctx.createRadialGradient(0, 0, 2, 0, 0, spec.length * 0.85);
    g.addColorStop(0, hexA(spec.neon, 0.42 + 0.1 * Math.sin(opts.t * 6)));
    g.addColorStop(1, hexA(spec.neon, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, spec.length * 0.85, spec.width * 1.15, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.rotate(heading);
  const dw = spec.length + pad * 2;
  const dh = spec.width + pad * 2;
  ctx.drawImage(sprite, -dw / 2 + 0, -dh / 2 + 0, dw, dh);

  if (opts.brake) {
    ctx.fillStyle = 'rgba(255,40,40,0.9)';
    ctx.fillRect(-spec.length / 2 - 1, -spec.width / 2 + 2.6, 2.4, 3.2);
    ctx.fillRect(-spec.length / 2 - 1, spec.width / 2 - 5.8, 2.4, 3.2);
    const g = ctx.createRadialGradient(-spec.length / 2, 0, 1, -spec.length / 2, 0, 26);
    g.addColorStop(0, 'rgba(255,40,40,0.35)');
    g.addColorStop(1, 'rgba(255,40,40,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(-spec.length / 2, 0, 26, 0, Math.PI * 2);
    ctx.fill();
  }

  if (opts.boost) {
    const flame = 14 + Math.sin(opts.t * 40) * 6;
    const g = ctx.createLinearGradient(-spec.length / 2, 0, -spec.length / 2 - flame, 0);
    g.addColorStop(0, 'rgba(160,220,255,0.9)');
    g.addColorStop(1, 'rgba(120,80,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-spec.length / 2, -4);
    ctx.lineTo(-spec.length / 2 - flame, 0);
    ctx.lineTo(-spec.length / 2, 4);
    ctx.closePath();
    ctx.fill();
  }

  if (opts.copFlash !== undefined) {
    const on = Math.sin(opts.copFlash * 14) > 0;
    ctx.fillStyle = on ? 'rgba(255,60,60,0.95)' : 'rgba(70,120,255,0.95)';
    ctx.fillRect(-2, -spec.width / 2 + 3, 5, spec.width / 2 - 4);
    ctx.fillStyle = on ? 'rgba(70,120,255,0.95)' : 'rgba(255,60,60,0.95)';
    ctx.fillRect(-2, 0.5, 5, spec.width / 2 - 4);
    ctx.globalCompositeOperation = 'lighter';
    const col = on ? 'rgba(255,40,40,0.22)' : 'rgba(60,110,255,0.22)';
    const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 90);
    g.addColorStop(0, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 90, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }

  ctx.restore();
}

/**
 * Headlight cones and lamp pools are pre-rendered once and blitted: building a
 * fresh CanvasGradient for every car and lamp was the single biggest frame
 * cost in the first play test.
 */
let coneCache: HTMLCanvasElement | null = null;
function coneSprite(): HTMLCanvasElement {
  if (coneCache) return coneCache;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  const grd = g.createLinearGradient(0, 128, 256, 128);
  grd.addColorStop(0, 'rgba(255,246,214,1)');
  grd.addColorStop(0.5, 'rgba(255,240,190,0.34)');
  grd.addColorStop(1, 'rgba(255,235,180,0)');
  g.fillStyle = grd;
  g.beginPath();
  g.moveTo(0, 118);
  g.lineTo(256, 8);
  g.lineTo(256, 248);
  g.lineTo(0, 138);
  g.closePath();
  g.fill();
  coneCache = c;
  return c;
}

export function drawHeadlightCone(
  ctx: CanvasRenderingContext2D,
  pos: Vec2,
  heading: number,
  length: number,
  spread: number,
  alpha: number
): void {
  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.rotate(heading);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = alpha * 2.2;
  const c = coneSprite();
  const h = spread * 2 * (256 / 246);
  ctx.drawImage(c, 0, -h / 2, length, h);
  ctx.restore();
}

let glowCache: HTMLCanvasElement | null = null;
export function glowSprite(): HTMLCanvasElement {
  if (glowCache) return glowCache;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(64, 64, 2, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,224,160,0.85)');
  grd.addColorStop(0.35, 'rgba(255,200,120,0.30)');
  grd.addColorStop(1, 'rgba(255,180,90,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  glowCache = c;
  return c;
}

export function drawPed(
  ctx: CanvasRenderingContext2D,
  pos: Vec2,
  color: string,
  skin: string,
  phase: number,
  t: number
): void {
  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(1.8, 3, 6.6, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  const bob = Math.sin(t * 7 + phase) * 0.9;
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(0, -1.5 + bob, 3.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = color;
  roundRect(ctx, -3.4, 1.4 + bob, 6.8, 5.6, 2.2);
  ctx.fill();
  ctx.restore();
}

export function drawPalm(ctx: CanvasRenderingContext2D, x: number, y: number, seed: number, t: number): void {
  const sway = Math.sin(t * 1.2 + seed * 0.01) * 0.08;
  const h = 34 + (Math.abs(hash1(seed)) * 18);
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(4, 5, 12, 7, 0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#3b2c1f';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(2, -h * 0.6, 2 + sway * 20, -h);
  ctx.stroke();
  ctx.fillStyle = '#1f6b45';
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + sway;
    ctx.beginPath();
    ctx.ellipse(2 + Math.cos(a) * 9, -h + Math.sin(a) * 6, 11, 3.6, a, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawLamp(ctx: CanvasRenderingContext2D, x: number, y: number, t: number): void {
  const flick = 0.85 + 0.15 * Math.sin(t * 3 + x * 0.1);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.9 * flick;
  ctx.drawImage(glowSprite(), x - 46, y - 46, 92, 92);
  ctx.restore();
  ctx.fillStyle = '#2a3040';
  ctx.beginPath();
  ctx.arc(x, y, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = `rgba(255,236,190,${0.9 * flick})`;
  ctx.beginPath();
  ctx.arc(x, y, 1.4, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * One building: footprint, extruded facades and a roof. The extrusion is a
 * cheap screen-space parallax - roofs lean away from the camera, which reads
 * as height in a top-down view without a 3D engine. Lit floors are drawn as
 * thin segments along each visible facade, so the city reads as inhabited.
 */
export function drawBuilding(
  ctx: CanvasRenderingContext2D,
  b: Building,
  cam: Vec2,
  t: number,
  rain: number,
  quality: 'high' | 'low' = 'high'
): void {
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  let ox = cx - cam.x;
  let oy = cy - cam.y;
  const d = Math.hypot(ox, oy) || 1;
  ox /= d;
  oy /= d;
  const lift = b.height * 0.66;
  const rx = ox * lift;
  const ry = oy * lift;
  const flick = flicker(b.seed, t);
  const hue = b.hue;

  // footprint shadow on the street
  ctx.fillStyle = 'rgba(1,3,6,0.9)';
  ctx.fillRect(b.x, b.y, b.w, b.h);

  const corners = [
    { x: b.x, y: b.y },
    { x: b.x + b.w, y: b.y },
    { x: b.x + b.w, y: b.y + b.h },
    { x: b.x, y: b.y + b.h },
  ];

  // faces facing the camera, drawn far-to-near
  const faces: { a: Vec2; c: Vec2; score: number; edge: number }[] = [];
  for (let i = 0; i < 4; i++) {
    const a = corners[i];
    const c = corners[(i + 1) % 4];
    const mx = (a.x + c.x) / 2 - cx;
    const my = (a.y + c.y) / 2 - cy;
    const facing = mx * ox + my * oy;
    if (facing < -1) faces.push({ a, c, score: facing, edge: i });
  }
  faces.sort((p, q) => p.score - q.score);

  for (const f of faces) {
    const g = ctx.createLinearGradient(f.a.x, f.a.y, f.a.x + rx, f.a.y + ry);
    g.addColorStop(0, `hsl(${hue}, 18%, 8%)`);
    g.addColorStop(1, `hsl(${hue}, 24%, 20%)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(f.a.x, f.a.y);
    ctx.lineTo(f.c.x, f.c.y);
    ctx.lineTo(f.c.x + rx, f.c.y + ry);
    ctx.lineTo(f.a.x + rx, f.a.y + ry);
    ctx.closePath();
    ctx.fill();

    // lit floors: batched into two strokes per facade
    if (quality === 'high') {
      const rows = Math.max(2, Math.min(9, Math.round(b.height / 34)));
      const segs = windowsFor(b).filter((w) => w.edge === f.edge);
      if (segs.length) {
        ctx.lineWidth = 1.6;
        for (const warmPass of [true, false]) {
          ctx.beginPath();
          let any = false;
          for (const w of segs) {
            if (w.warm !== warmPass) continue;
            const f0 = w.row / rows;
            const ax = f.a.x + (f.c.x - f.a.x) * w.t0 + rx * f0;
            const ay = f.a.y + (f.c.y - f.a.y) * w.t0 + ry * f0;
            const bx = f.a.x + (f.c.x - f.a.x) * w.t1 + rx * f0;
            const by = f.a.y + (f.c.y - f.a.y) * w.t1 + ry * f0;
            ctx.moveTo(ax, ay);
            ctx.lineTo(bx, by);
            any = true;
          }
          if (!any) continue;
          ctx.strokeStyle = warmPass ? `rgba(255,214,150,${0.5 * flick})` : `rgba(150,215,255,${0.4 * flick})`;
          ctx.stroke();
        }
      }
    }
  }

  // roof
  const roofGrad = ctx.createLinearGradient(b.x + rx, b.y + ry, b.x + rx + b.w, b.y + ry + b.h);
  roofGrad.addColorStop(0, `hsl(${hue}, 13%, ${(14 + Math.abs(hash1(b.seed)) * 5).toFixed(1)}%)`);
  roofGrad.addColorStop(1, `hsl(${hue}, 15%, ${(9 + Math.abs(hash1(b.seed + 2)) * 4).toFixed(1)}%)`);
  ctx.fillStyle = roofGrad;
  ctx.fillRect(b.x + rx, b.y + ry, b.w, b.h);

  // roof edge trim
  ctx.strokeStyle = `hsla(${hue}, 34%, 34%, 0.45)`;
  ctx.lineWidth = 1.2;
  ctx.strokeRect(b.x + rx + 0.5, b.y + ry + 0.5, b.w - 1, b.h - 1);

  // rooftop clutter
  const units = 1 + Math.floor(Math.abs(hash1(b.seed + 3)) * 3);
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  for (let i = 0; i < units; i++) {
    const hx = Math.abs(hash1(b.seed + i * 13));
    const hy = Math.abs(hash1(b.seed + i * 29));
    const w = 10 + hx * 16;
    const h = 8 + hy * 12;
    ctx.fillRect(b.x + rx + 8 + hx * (b.w - w - 16), b.y + ry + 8 + hy * (b.h - h - 16), w, h);
  }

  // neon trim and rooftop billboards
  if (b.signHue >= 0) {
    const alpha = flick * (0.75 + rain * 0.2);
    const sx = b.x + rx;
    const sy = b.y + ry;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const stroke = (x0: number, y0: number, x1: number, y1: number) => {
      ctx.strokeStyle = `hsla(${b.signHue}, 100%, 62%, ${alpha * 0.22})`;
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
      ctx.strokeStyle = `hsla(${b.signHue}, 100%, 70%, ${alpha})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    };
    if (Math.abs(rx) > Math.abs(ry)) {
      const yy = sy + (ry > 0 ? 2 : b.h - 2);
      stroke(sx + 4, yy, sx + b.w * (0.35 + Math.abs(hash1(b.seed + 5)) * 0.45), yy);
    } else {
      const xx = sx + (rx > 0 ? 2 : b.w - 2);
      stroke(xx, sy + 4, xx, sy + b.h * (0.35 + Math.abs(hash1(b.seed + 6)) * 0.45));
    }

    // a lit billboard lying on the roof: reads as signage from above
    if (b.height > 80 && hash1(b.seed + 11) > 0.1) {
      const bw2 = b.w * (0.34 + Math.abs(hash1(b.seed + 12)) * 0.32);
      const bh2 = 14 + Math.abs(hash1(b.seed + 13)) * 10;
      const bx2 = sx + 12 + Math.abs(hash1(b.seed + 14)) * Math.max(1, b.w - bw2 - 24);
      const by2 = sy + 12 + Math.abs(hash1(b.seed + 15)) * Math.max(1, b.h - bh2 - 24);
      ctx.fillStyle = 'rgba(4,6,10,0.85)';
      ctx.fillRect(bx2 - 3, by2 - 3, bw2 + 6, bh2 + 6);
      ctx.fillStyle = `hsla(${b.signHue}, 100%, ${58 + Math.abs(hash1(b.seed + 16)) * 12}%, ${0.55 * alpha})`;
      ctx.fillRect(bx2, by2, bw2, bh2);
      ctx.fillStyle = `hsla(${b.signHue}, 100%, 86%, ${0.7 * alpha})`;
      for (let g = 0; g < 3; g++) {
        const gw = bw2 * (0.18 + Math.abs(hash1(b.seed + 20 + g)) * 0.5);
        ctx.fillRect(bx2 + 5 + g * (bw2 / 3), by2 + bh2 * 0.36, gw, 2.2);
      }
    }

    const glow = glowForHue(b.signHue);
    const gx = b.x + rx + b.w / 2;
    const gy = b.y + ry + b.h / 2;
    const gs = Math.max(b.w, b.h) * 1.35;
    ctx.globalAlpha = 0.26 * alpha;
    ctx.drawImage(glow, gx - gs / 2, gy - gs / 2, gs, gs);
    ctx.restore();
  }
}

export function shade(hex: string, k: number): string {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) * k));
  const g = Math.min(255, Math.round(((n >> 8) & 255) * k));
  const b = Math.min(255, Math.round((n & 255) * k));
  return `rgb(${r},${g},${b})`;
}

export function hexA(hex: string, a: number): string {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
