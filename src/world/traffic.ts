import type { CarSpec, City, Vec2 } from '../types';
import { Rng } from '../core/rng';
import { angleOf, clamp, dist, norm, sub, v2 } from '../core/math';
import { CAR_SPECS, Vehicle } from '../game/vehicle';

/** One lane of one road, from the fillet at one intersection to the next. */
interface Transition {
  points: Vec2[];
  cum: number[];
  total: number;
  /** outgoing direction */
  outDir: Vec2;
  /** intersection this transition ends at */
  to: { i: number; j: number };
}

function sampleCorner(n: Vec2, din: Vec2, dout: Vec2, off: number, r: number): Vec2[] {
  const rd = { x: -din.y, y: din.x };
  const ro = { x: -dout.y, y: dout.x };
  const p0 = { x: n.x - din.x * r + rd.x * off, y: n.y - din.y * r + rd.y * off };
  const p2 = { x: n.x + dout.x * r + ro.x * off, y: n.y + dout.y * r + ro.y * off };
  const c = { x: n.x + rd.x * off + ro.x * off, y: n.y + rd.y * off + ro.y * off };
  const pts: Vec2[] = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    const a = (1 - t) * (1 - t);
    const b = 2 * (1 - t) * t;
    const d = t * t;
    pts.push({ x: a * p0.x + b * c.x + d * p2.x, y: a * p0.y + b * c.y + d * p2.y });
  }
  return pts;
}

function linePoints(a: Vec2, b: Vec2, step = 96): Vec2[] {
  const d = norm(sub(b, a));
  const l = dist(a, b);
  const n = Math.max(1, Math.ceil(l / step));
  const out: Vec2[] = [];
  for (let i = 1; i <= n; i++) {
    out.push({ x: a.x + d.x * l * (i / n), y: a.y + d.y * l * (i / n) });
  }
  return out;
}

export const TRAFFIC_COLORS = [
  '#c8ccd8',
  '#8f96a8',
  '#2b3145',
  '#7a1f2b',
  '#1f4d6b',
  '#d8c37a',
  '#3f6b4a',
  '#5a3f6b',
];

export class TrafficAgent {
  v: Vehicle;
  laneOff: number;
  trans: Transition;
  segT = 0;
  cruise: number;
  targetSpeed: number;
  speed = 0;
  color: string;
  kind: 'car' | 'taxi' | 'van';
  /** knocked out of the lane by a crash: coasts on its own physics */
  free = false;
  stuck = 0;
  brakeFlash = 0;
  headlights = true;

  constructor(v: Vehicle, trans: Transition, laneOff: number, cruise: number, kind: 'car' | 'taxi' | 'van') {
    this.v = v;
    this.trans = trans;
    this.laneOff = laneOff;
    this.cruise = cruise;
    this.targetSpeed = cruise;
    this.kind = kind;
    this.color = v.spec.body;
    const p = trans.points[0];
    v.pos = { x: p.x, y: p.y };
    v.heading = angleOf(trans.outDir);
    v.speed = 0;
  }
}

export interface TrafficSystem {
  agents: TrafficAgent[];
  update(dt: number, player: Vehicle): void;
}

export function makeTrafficSpec(rng: Rng): { spec: CarSpec; kind: 'car' | 'taxi' | 'van' } {
  const base = CAR_SPECS[0];
  const roll = rng.next();
  const kind: 'car' | 'taxi' | 'van' = roll < 0.14 ? 'taxi' : roll < 0.24 ? 'van' : 'car';
  const color = kind === 'taxi' ? '#e8c400' : kind === 'van' ? '#c9ced8' : rng.pick(TRAFFIC_COLORS);
  return {
    kind,
    spec: {
      ...base,
      key: 'traffic',
      name: kind === 'taxi' ? 'CAB' : kind === 'van' ? 'VAN' : 'CAR',
      accel: 60,
      vmax: kind === 'van' ? 260 : 300,
      reverseMax: 80,
      brake: 200,
      grip: 8,
      driftGrip: 4,
      steerRate: 1.9,
      length: kind === 'van' ? 58 : 46,
      width: kind === 'van' ? 27 : 24,
      mass: kind === 'van' ? 1.5 : 1,
      hull: 55,
      body: color,
      accent: '#0b0d12',
      neon: '#000000',
    },
  };
}

export function createTraffic(rng: Rng, city: City, count: number, center?: Vec2): TrafficSystem {
  const agents: TrafficAgent[] = [];
  const ci = center ? clamp(Math.round(center.x / city.spacing), 0, city.grid - 1) : 0;
  const cj = center ? clamp(Math.round(center.y / city.spacing), 0, city.grid - 1) : 0;
  for (let n = 0; n < count; n++) {
    const horizontal = rng.chance(0.5);
    const dir: Vec2 = horizontal ? v2(rng.chance(0.5) ? 1 : -1, 0) : v2(0, rng.chance(0.5) ? 1 : -1);
    const near = center ? rng.chance(0.72) : false;
    const i = near ? clamp(ci + rng.int(-3, 3), 0, city.grid - 1) : rng.int(0, city.grid - 1);
    const j = near ? clamp(cj + rng.int(-3, 3), 0, city.grid - 1) : rng.int(0, city.grid - 1);
    const startNode = {
      i: horizontal ? (dir.x > 0 ? i : i + 1) : i,
      j: horizontal ? j : dir.y > 0 ? j : j + 1,
    };
    const laneOff = rng.chance(0.5) ? 22 : 62;
    const { spec, kind } = makeTrafficSpec(rng);
    const start = { x: startNode.i * city.spacing, y: startNode.j * city.spacing };
    const v = new Vehicle(spec, start, angleOf(dir));
    const trans = buildTransition(city, rng, startNode, dir, laneOff);
    const a = new TrafficAgent(v, trans, laneOff, rng.range(120, 230), kind);
    a.speed = a.cruise * 0.7;
    agents.push(a);
  }
  return {
    agents,
    update(dt, player) {
      updateTraffic(agents, city, dt, player, rng);
    },
  };
}

function buildTransition(
  city: City,
  rng: Rng,
  node: { i: number; j: number },
  din: Vec2,
  off: number
): Transition {
  const n = { x: node.i * city.spacing, y: node.j * city.spacing };
  const options: Vec2[] = [];
  for (const d of [v2(1, 0), v2(-1, 0), v2(0, 1), v2(0, -1)]) {
    if (d.x === -din.x && d.y === -din.y) continue;
    const ni = node.i + d.x;
    const nj = node.j + d.y;
    if (ni < 0 || nj < 0 || ni > city.grid || nj > city.grid) continue;
    options.push(d);
  }
  let dout: Vec2;
  if (options.length === 0) {
    dout = { x: -din.x, y: -din.y };
  } else {
    const straight = options.find((d) => d.x === din.x && d.y === din.y);
    if (straight && rng.chance(0.55)) dout = straight;
    else dout = rng.pick(options);
  }
  const corner = sampleCorner(n, din, dout, off, 58);
  const to = { i: node.i + dout.x, j: node.j + dout.y };
  const nn = { x: to.i * city.spacing, y: to.j * city.spacing };
  const rd = { x: -dout.y, y: dout.x };
  const end = { x: nn.x - dout.x * 58 + rd.x * off, y: nn.y - dout.y * 58 + rd.y * off };
  const points = [...corner, ...linePoints(corner[corner.length - 1], end, 96)];
  const cum: number[] = [0];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += dist(points[i - 1], points[i]);
    cum.push(total);
  }
  return { points, cum, total, outDir: dout, to };
}

function pointAt(tr: Transition, s: number): Vec2 {
  if (s <= 0) return tr.points[0];
  if (s >= tr.total) return tr.points[tr.points.length - 1];
  let lo = 0;
  let hi = tr.cum.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (tr.cum[mid] <= s) lo = mid;
    else hi = mid;
  }
  const segLen = tr.cum[hi] - tr.cum[lo] || 1;
  const t = (s - tr.cum[lo]) / segLen;
  const a = tr.points[lo];
  const b = tr.points[hi];
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function updateTraffic(agents: TrafficAgent[], city: City, dt: number, player: Vehicle, rng: Rng): void {
  for (const a of agents) {
    if (a.free) continue;
    const v = a.v;
    const fwd = v.forward;

    let gap = Infinity;
    for (const b of agents) {
      if (b === a || b.free) continue;
      const dx = b.v.pos.x - v.pos.x;
      const dy = b.v.pos.y - v.pos.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > 170 * 170) continue;
      const d = Math.sqrt(d2);
      const fdot = (dx * fwd.x + dy * fwd.y) / (d || 1);
      if (fdot < 0.7) continue;
      if (d < gap) gap = d;
    }
    {
      const dx = player.pos.x - v.pos.x;
      const dy = player.pos.y - v.pos.y;
      const d = Math.hypot(dx, dy);
      if (d < 130) {
        const fdot = (dx * fwd.x + dy * fwd.y) / (d || 1);
        if (fdot > 0.4) gap = Math.min(gap, d);
      }
    }

    let target = a.cruise;
    if (gap < 100) target = Math.min(target, Math.max(0, (gap - 26) * 3.2));
    if (gap < 38) target = 0;
    if (a.trans.total - a.segT < 110) target = Math.min(target, 145);

    const rate = target > a.speed ? 170 : 430;
    const prev = a.speed;
    a.speed = clamp(a.speed + clamp(target - a.speed, -rate * dt, rate * dt), 0, 400);
    a.brakeFlash = target < prev ? 1 : Math.max(0, a.brakeFlash - dt * 4);

    let step = a.speed * dt;
    let guard = 0;
    while (step > 0 && guard++ < 8) {
      const left = a.trans.total - a.segT;
      if (step <= left) {
        a.segT += step;
        step = 0;
      } else {
        step -= left;
        a.trans = buildTransition(city, rng, a.trans.to, a.trans.outDir, a.laneOff);
        a.segT = 0;
      }
    }
    void guard;

    const p = pointAt(a.trans, a.segT);
    const p2 = pointAt(a.trans, Math.min(a.trans.total, a.segT + 10));
    if (dist(p, p2) > 0.5) {
      const want = angleOf(sub(p2, p));
      let diff = want - v.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      v.heading += clamp(diff, -8 * dt, 8 * dt);
    }
    v.pos = { x: p.x, y: p.y };
    v.vel = { x: Math.cos(v.heading) * a.speed, y: Math.sin(v.heading) * a.speed };
    v.speed = a.speed;
    v.forwardSpeed = a.speed;
    v.lateralSpeed = 0;
    a.stuck = a.speed < 6 ? a.stuck + dt : 0;
  }
}

// ---------------------------------------------------------------------------
// Pedestrians: they walk the sidewalk ring of one block. Fleeing is expressed
// as a temporary offset from the ring, so they never end up inside a building.
// ---------------------------------------------------------------------------

export interface Ped {
  block: number;
  /** distance around the ring */
  s: number;
  speed: number;
  dirSign: number;
  seed: number;
  color: string;
  skin: string;
  offX: number;
  offY: number;
  flees: number;
  ring: { x: number; y: number; w: number; h: number; perim: number };
}

function ringOf(block: { x: number; y: number; w: number; h: number }, inset = -10) {
  const x = block.x + inset;
  const y = block.y + inset;
  const w = block.w - inset * 2;
  const h = block.h - inset * 2;
  return { x, y, w, h, perim: 2 * (w + h) };
}

function pointOnRing(r: { x: number; y: number; w: number; h: number; perim: number }, s: number): Vec2 {
  let t = s % r.perim;
  if (t < 0) t += r.perim;
  if (t < r.w) return { x: r.x + t, y: r.y };
  t -= r.w;
  if (t < r.h) return { x: r.x + r.w, y: r.y + t };
  t -= r.h;
  if (t < r.w) return { x: r.x + r.w - t, y: r.y + r.h };
  t -= r.w;
  return { x: r.x, y: r.y + r.h - t };
}

export function createPeds(rng: Rng, city: City, count: number): Ped[] {
  const peds: Ped[] = [];
  const shirts = ['#ef4444', '#3b82f6', '#eab308', '#22c55e', '#e879f9', '#f8fafc', '#94a3b8', '#fb923c'];
  const skins = ['#f4d6b0', '#d9a066', '#8d5524', '#ffd9c0', '#c68642', '#5c3a21'];
  for (let n = 0; n < count; n++) {
    const block = rng.int(0, city.blocks.length - 1);
    const ring = ringOf(city.blocks[block], -9);
    peds.push({
      block,
      s: rng.range(0, ring.perim),
      speed: rng.range(16, 30),
      dirSign: rng.chance(0.5) ? 1 : -1,
      seed: rng.int(0, 1e9),
      color: rng.pick(shirts),
      skin: rng.pick(skins),
      offX: 0,
      offY: 0,
      flees: 0,
      ring,
    });
  }
  return peds;
}

export function pedPosition(p: Ped): Vec2 {
  const base = pointOnRing(p.ring, p.s);
  return { x: base.x + p.offX, y: base.y + p.offY };
}

export function updatePeds(peds: Ped[], dt: number, player: Vehicle): void {
  for (const p of peds) {
    const pos = pedPosition(p);
    const dx = pos.x - player.pos.x;
    const dy = pos.y - player.pos.y;
    const d = Math.hypot(dx, dy);
    if (d < 130 && player.speed > 60) {
      const power = clamp((130 - d) / 130, 0, 1) * clamp(player.speed / 260, 0.2, 1.6);
      const n = d > 0.01 ? 1 / d : 0;
      p.offX += dx * n * 250 * power * dt;
      p.offY += dy * n * 250 * power * dt;
      p.flees = 1.4;
    }
    if (p.flees > 0) {
      p.flees -= dt;
      p.offX *= Math.exp(-1.1 * dt);
      p.offY *= Math.exp(-1.1 * dt);
      if (p.flees <= 0) {
        p.offX = 0;
        p.offY = 0;
      }
    } else {
      p.s += p.speed * p.dirSign * dt;
    }
  }
}
