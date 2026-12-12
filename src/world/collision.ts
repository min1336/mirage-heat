import type { AABB, City, Vec2 } from '../types';
import { circleAabb, segmentAabb } from '../core/math';

export interface Hit {
  nx: number;
  ny: number;
  depth: number;
  box: AABB;
}

/**
 * Static collision index (uniform grid) for the city's buildings.
 * Also answers "is this straight line blocked", used by the police AI,
 * the camera and the missiles of traffic spawning.
 */
export class StaticIndex {
  readonly cell: number;
  readonly map = new Map<number, number[]>();
  readonly boxes: AABB[];

  constructor(city: City, cell = 220) {
    this.cell = cell;
    this.boxes = city.buildings.map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h }));
    for (let idx = 0; idx < this.boxes.length; idx++) {
      const b = this.boxes[idx];
      const i0 = Math.floor(b.x / cell);
      const j0 = Math.floor(b.y / cell);
      const i1 = Math.floor((b.x + b.w) / cell);
      const j1 = Math.floor((b.y + b.h) / cell);
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const k = this.key(i, j);
          let arr = this.map.get(k);
          if (!arr) {
            arr = [];
            this.map.set(k, arr);
          }
          arr.push(idx);
        }
      }
    }
  }

  private key(i: number, j: number): number {
    return ((i + 4096) << 13) | (j + 4096);
  }

  /** indices of boxes touching the circle (broad phase) */
  near(p: Vec2, r: number, out: number[] = []): number[] {
    out.length = 0;
    const c = this.cell;
    const i0 = Math.floor((p.x - r) / c);
    const i1 = Math.floor((p.x + r) / c);
    const j0 = Math.floor((p.y - r) / c);
    const j1 = Math.floor((p.y + r) / c);
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const arr = this.map.get(this.key(i, j));
        if (!arr) continue;
        for (const idx of arr) if (!out.includes(idx)) out.push(idx);
      }
    }
    return out;
  }

  /** Resolve a circle against all nearby buildings. Returns the deepest hit. */
  resolve(p: Vec2, radius: number): { p: Vec2; hit: Hit | null } {
    const idx = this.near(p, radius);
    let hit: Hit | null = null;
    let x = p.x;
    let y = p.y;
    for (const bi of idx) {
      const box = this.boxes[bi];
      const r = circleAabb({ x, y }, radius, box);
      if (r.hit) {
        x = r.x;
        y = r.y;
        if (!hit || r.depth > hit.depth) hit = { nx: r.nx, ny: r.ny, depth: r.depth, box };
      }
    }
    return { p: { x, y }, hit };
  }

  blocked(a: Vec2, b: Vec2, inflate = 0): boolean {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l = Math.hypot(dx, dy);
    if (l < 1e-6) return false;
    const steps = Math.ceil(l / 60);
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const x = a.x + dx * t;
      const y = a.y + dy * t;
      const idx = this.near({ x, y }, inflate + 1);
      for (const bi of idx) {
        const box = this.boxes[bi];
        if (
          x > box.x - inflate &&
          x < box.x + box.w + inflate &&
          y > box.y - inflate &&
          y < box.y + box.h + inflate
        )
          return true;
      }
    }
    return false;
  }

  /** first blocking hit distance along a ray, or Infinity */
  raycast(a: Vec2, dir: Vec2, maxLen: number): number {
    const b = { x: a.x + dir.x * maxLen, y: a.y + dir.y * maxLen };
    let best = Infinity;
    const idx = this.near({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, maxLen / 2 + 40);
    for (const bi of idx) {
      const t = segmentAabb(a, b, this.boxes[bi]);
      if (t !== null && t * maxLen < best) best = t * maxLen;
    }
    return best;
  }
}
