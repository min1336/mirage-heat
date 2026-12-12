import type { City, Vec2 } from '../types';
import type { StaticIndex } from '../world/collision';
import { Rng } from '../core/rng';
import { angleDiff, clamp, dist, norm, turnToward } from '../core/math';
import { CAR_SPECS, Vehicle, steerToward } from './vehicle';

export const COP_SPEC: typeof CAR_SPECS[number] = {
  ...CAR_SPECS[0],
  key: 'interceptor',
  name: 'MCPD INTERCEPTOR',
  accel: 142,
  vmax: 492,
  reverseMax: 170,
  brake: 270,
  grip: 8.6,
  driftGrip: 2.3,
  steerRate: 2.3,
  length: 48,
  width: 25,
  mass: 0.85,
  hull: 95,
  body: '#e9edf5',
  accent: '#1b2a5e',
  neon: '#000000',
};

export class Cop {
  v: Vehicle;
  state: 'pursue' | 'block' | 'wrecked' = 'pursue';
  stuck = 0;
  reverse = 0;
  siren = 0;
  aggression = 1;
  id: number;
  /** seconds until this unit gives up and despawns */
  life = 0;
  flash = 0;
  blockHeading = 0;
  lastNoise = 0;
  backoff = 0;
  lastSeen: Vec2 | null = null;
  hasLos = false;

  constructor(id: number, pos: Vec2, heading: number) {
    this.id = id;
    this.v = new Vehicle({ ...COP_SPEC }, pos, heading);
    this.siren = id * 1.7;
  }
}

export interface CopContext {
  city: City;
  index: StaticIndex;
  heat: number;
  player: Vehicle;
  rng: Rng;
  dt: number;
}

export function updateCop(cop: Cop, ctx: CopContext): void {
  const { player, dt, index, heat, rng } = ctx;
  const v = cop.v;
  cop.siren += dt * (3 + heat * 0.6);
  cop.flash += dt;
  if (v.wrecked) {
    cop.state = 'wrecked';
    cop.life += dt;
    v.step(dt, { throttle: 0, steer: 0, handbrake: false, boost: false }, undefined);
    return;
  }
  if (cop.state === 'wrecked') return;

  if (cop.state === 'block') {
    v.step(dt, { throttle: 0, steer: 0, handbrake: true, boost: false }, index);
    const d = dist(v.pos, player.pos);
    if (d < 210 || player.speed < 40) {
      cop.state = 'pursue';
      cop.stuck = 0;
    }
    return;
  }

  const d = dist(v.pos, player.pos);
  cop.hasLos = !ctx.index.blocked(v.pos, player.pos);
  if (cop.hasLos) cop.lastSeen = { x: player.pos.x, y: player.pos.y };
  if (d > 2400) cop.life += dt * 2.5;
  else cop.life = Math.max(0, cop.life - dt);

  // aim ahead of the player, fan out so they don't stack in one line
  const lead = clamp(d / (v.spec.vmax * 0.9), 0.18, 0.9);
  const memory = cop.lastSeen ?? { x: player.pos.x, y: player.pos.y };
  const aim = cop.hasLos
    ? { x: player.pos.x + player.vel.x * lead, y: player.pos.y + player.vel.y * lead }
    : { x: memory.x, y: memory.y };
  const lateral = (cop.id % 3) - 1;
  const perp = { x: -player.forward.y, y: player.forward.x };
  aim.x += perp.x * lateral * 26;
  aim.y += perp.y * lateral * 26;

  let steer = steerToward(v, aim, 1.05);

  // --- obstacle avoidance: probe three rays ------------------------------
  const probe = 150;
  const f = v.forward;
  const blockedCenter = index.raycast(v.pos, f, probe);
  if (blockedCenter < probe) {
    const left = { x: Math.cos(v.heading - 0.62), y: Math.sin(v.heading - 0.62) };
    const right = { x: Math.cos(v.heading + 0.62), y: Math.sin(v.heading + 0.62) };
    const dl = index.raycast(v.pos, left, probe * 1.2);
    const dr = index.raycast(v.pos, right, probe * 1.2);
    steer = dl > dr ? -1 : 1;
  }

  // stuck? back out with opposite lock
  if (Math.abs(v.forwardSpeed) < 22 && cop.stuck < 3) cop.stuck += dt;
  else if (v.forwardSpeed > 60) cop.stuck = 0;
  if (cop.stuck > 1.1 && cop.reverse <= 0) {
    cop.reverse = 0.9 + rng.next() * 0.5;
    cop.stuck = 0;
  }

  let throttle = 1;
  if (d < 95 && Math.abs(angleDiff(v.heading, Math.atan2(player.pos.y - v.pos.y, player.pos.x - v.pos.x))) < 0.5) {
    throttle = 0.45; // don't ram at full speed from behind, set up a PIT
  }
  if (!cop.hasLos) throttle *= 0.86;
  if (cop.backoff > 0) {
    cop.backoff -= dt;
    throttle = -0.15;
    steer = -steer;
  }
  if (cop.reverse > 0) {
    cop.reverse -= dt;
    throttle = -1;
    steer = -steer;
  }

  v.step(dt, { throttle, steer, handbrake: d > 300 && heat < 3, boost: false }, index);

  // rubber band: keep the pressure on but never teleport
  const distFactor = clamp(1 - (d - 260) / 2400, 0.8, 1.06);
  if (d > 320) {
    const k = Math.pow(distFactor, dt * 2.2);
    v.vel.x *= k;
    v.vel.y *= k;
  }
}

export interface RoadblockPlan {
  pos: Vec2;
  heading: number;
}

/** Pick a point ~350 units down the road ahead of the player for a roadblock. */
export function planRoadblock(city: City, player: Vehicle, rng: Rng): RoadblockPlan | null {
  const ahead = {
    x: player.pos.x + player.forward.x * 420,
    y: player.pos.y + player.forward.y * 420,
  };
  // snap to the nearest intersection ahead
  let best: Vec2 | null = null;
  let bestT = Infinity;
  for (let i = 0; i <= city.grid; i++) {
    for (let j = 0; j <= city.grid; j++) {
      const n = { x: i * city.spacing, y: j * city.spacing };
      const t =
        (n.x - player.pos.x) * player.forward.x + (n.y - player.pos.y) * player.forward.y;
      const lateral = Math.abs(
        (n.x - player.pos.x) * -player.forward.y + (n.y - player.pos.y) * player.forward.x
      );
      if (t < 220 || lateral > 260) continue;
      if (t < bestT) {
        bestT = t;
        best = n;
      }
    }
  }
  if (!best) {
    if (!city.blocks.length) return null;
    return { pos: ahead, heading: player.heading + Math.PI / 2 };
  }
  void rng;
  const across = Math.round(player.forward.x) === 0 ? 0 : Math.PI / 2;
  return { pos: best, heading: across + (rng.chance(0.5) ? 0.12 : -0.12) };
}
