import type { AABB, Vec2 } from '../types';

export const TAU = Math.PI * 2;

export const clamp = (v: number, lo: number, hi: number): number =>
  v < lo ? lo : v > hi ? hi : v;

export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** frame-rate independent exponential smoothing */
export const damp = (a: number, b: number, rate: number, dt: number): number =>
  b + (a - b) * Math.exp(-rate * dt);

export const smoothstep = (t: number): number => {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
};

export const v2 = (x = 0, y = 0): Vec2 => ({ x, y });
export const add = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y });
export const scale = (a: Vec2, s: number): Vec2 => ({ x: a.x * s, y: a.y * s });
export const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y;
export const len = (a: Vec2): number => Math.hypot(a.x, a.y);
export const dist = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.y - b.y);
export const dist2 = (a: Vec2, b: Vec2): number => {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
};
export const norm = (a: Vec2): Vec2 => {
  const l = Math.hypot(a.x, a.y) || 1;
  return { x: a.x / l, y: a.y / l };
};
export const fromAngle = (a: number): Vec2 => ({ x: Math.cos(a), y: Math.sin(a) });
export const angleOf = (v: Vec2): number => Math.atan2(v.y, v.x);

/** shortest signed difference b - a wrapped to (-PI, PI] */
export function angleDiff(a: number, b: number): number {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d <= -Math.PI) d += TAU;
  return d;
}

export const lerpAngle = (a: number, b: number, t: number): number =>
  a + angleDiff(a, b) * clamp01(t);

export const turnToward = (a: number, b: number, maxStep: number): number => {
  const d = angleDiff(a, b);
  return a + clamp(d, -maxStep, maxStep);
};

export function aabbContains(r: AABB, p: Vec2): boolean {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

export function closestOnAabb(r: AABB, p: Vec2): Vec2 {
  return {
    x: clamp(p.x, r.x, r.x + r.w),
    y: clamp(p.y, r.y, r.y + r.h),
  };
}

/** Push a circle out of an AABB. Returns the corrected centre and hit normal. */
export function circleAabb(
  p: Vec2,
  radius: number,
  r: AABB
): { hit: boolean; x: number; y: number; nx: number; ny: number; depth: number } {
  const cx = clamp(p.x, r.x, r.x + r.w);
  const cy = clamp(p.y, r.y, r.y + r.h);
  let dx = p.x - cx;
  let dy = p.y - cy;
  let d2 = dx * dx + dy * dy;
  if (d2 > radius * radius) return { hit: false, x: p.x, y: p.y, nx: 0, ny: 0, depth: 0 };
  if (d2 > 1e-9) {
    const d = Math.sqrt(d2);
    const depth = radius - d;
    return { hit: true, x: p.x + (dx / d) * depth, y: p.y + (dy / d) * depth, nx: dx / d, ny: dy / d, depth };
  }
  // centre inside the box: push out along the shallowest axis
  const left = p.x - r.x;
  const right = r.x + r.w - p.x;
  const top = p.y - r.y;
  const bottom = r.y + r.h - p.y;
  const m = Math.min(left, right, top, bottom);
  if (m === left) return { hit: true, x: r.x - radius, y: p.y, nx: -1, ny: 0, depth: left + radius };
  if (m === right) return { hit: true, x: r.x + r.w + radius, y: p.y, nx: 1, ny: 0, depth: right + radius };
  if (m === top) return { hit: true, x: p.x, y: r.y - radius, nx: 0, ny: -1, depth: top + radius };
  return { hit: true, x: p.x, y: r.y + r.h + radius, nx: 0, ny: 1, depth: bottom + radius };
}

/** Segment vs AABB (slab method). Returns entry t in [0,1] or null. */
export function segmentAabb(a: Vec2, b: Vec2, r: AABB): number | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let tmin = 0;
  let tmax = 1;
  for (const axis of [0, 1] as const) {
    const p = axis === 0 ? a.x : a.y;
    const d = axis === 0 ? dx : dy;
    const lo = axis === 0 ? r.x : r.y;
    const hi = axis === 0 ? r.x + r.w : r.y + r.h;
    if (Math.abs(d) < 1e-9) {
      if (p < lo || p > hi) return null;
      continue;
    }
    let t1 = (lo - p) / d;
    let t2 = (hi - p) / d;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  return tmin;
}

/** deterministic jitter in [-1, 1] from an integer seed */
export function hash1(n: number): number {
  let x = Math.imul(n ^ 0x27d4eb2d, 0x165667b1);
  x ^= x >>> 15;
  x = Math.imul(x, 0x2545f491);
  x ^= x >>> 13;
  return ((x >>> 0) / 2147483648) - 1;
}

export const deg = (rad: number): number => (rad * 180) / Math.PI;
export const rad = (d: number): number => (d * Math.PI) / 180;
