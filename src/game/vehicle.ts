import type { CarSpec, DriveInput, Vec2 } from '../types';
import { clamp, clamp01, dist, dot, fromAngle, len, norm } from '../core/math';
import type { StaticIndex } from '../world/collision';

export const CAR_SPECS: CarSpec[] = [
  {
    key: 'stallion',
    name: 'VELOCE GT',
    blurb: 'Balanced. Forgiving. The courier everybody trusts.',
    accel: 132,
    vmax: 480,
    reverseMax: 140,
    brake: 260,
    grip: 8.2,
    driftGrip: 2.1,
    steerRate: 2.4,
    length: 46,
    width: 24,
    mass: 1.6,
    hull: 100,
    body: '#e6e9f2',
    accent: '#22d3ee',
    neon: '#22d3ee',
  },
  {
    key: 'bruiser',
    name: 'BRUISER V8',
    blurb: 'Heavy muscle. Shrugs off PITs, hates corners.',
    accel: 152,
    vmax: 500,
    reverseMax: 140,
    brake: 250,
    grip: 6.6,
    driftGrip: 1.7,
    steerRate: 2.0,
    length: 52,
    width: 26,
    mass: 1.95,
    hull: 145,
    body: '#f0b03a',
    accent: '#f97316',
    neon: '#f59e0b',
  },
  {
    key: 'wraith',
    name: 'WRAITH X',
    blurb: 'Prototype electric. Nobody is supposed to have this.',
    accel: 162,
    vmax: 570,
    reverseMax: 150,
    brake: 280,
    grip: 9.0,
    driftGrip: 2.4,
    steerRate: 2.45,
    length: 44,
    width: 23,
    mass: 1.5,
    hull: 90,
    body: '#1b1f2e',
    accent: '#c084fc',
    neon: '#a855f7',
  },
];

/** numerically integrate the top speed a spec actually reaches */
export function topSpeedOf(spec: CarSpec): number {
  let v = 0;
  for (let i = 0; i < 1200; i++) {
    const a = spec.accel * (1 - Math.min(1, v / spec.vmax)) - v * 0.05 - 0.00003 * v * v;
    v = Math.max(0, v + a / 60);
  }
  return v;
}

export function specByKey(key: string): CarSpec {
  return CAR_SPECS.find((c) => c.key === key) ?? CAR_SPECS[0];
}

export interface CollisionInfo {
  impact: number;
  nx: number;
  ny: number;
  x: number;
  y: number;
}

export class Vehicle {
  spec: CarSpec;
  pos: Vec2;
  vel: Vec2;
  heading: number;
  /** cosmetic steering angle for the wheels */
  steerVis = 0;
  spin = 0;
  health: number;
  maxHealth: number;
  nitro = 0.55;
  boosting = false;
  drifting = false;
  driftPower = 0;
  speed = 0;
  forwardSpeed = 0;
  lateralSpeed = 0;
  wrecked = false;
  wreckTimer = 0;
  /** time since the last hard impact, for AI stun */
  stunned = 0;
  onRoad = true;
  offRoadDrag = 1;
  lastCollision: CollisionInfo | null = null;
  /** brief mercy window after a hit, so a pile-up cannot delete a car */
  invuln = 0;

  constructor(spec: CarSpec, pos: Vec2, heading = 0) {
    this.spec = spec;
    this.pos = { ...pos };
    this.heading = heading;
    this.vel = { x: 0, y: 0 };
    this.maxHealth = spec.hull;
    this.health = spec.hull;
  }

  get forward(): Vec2 {
    return fromAngle(this.heading);
  }

  get right(): Vec2 {
    return { x: -Math.sin(this.heading), y: Math.cos(this.heading) };
  }

  get radius(): number {
    return this.spec.width * 0.56;
  }

  /** front and rear collision circles */
  axles(): [Vec2, Vec2] {
    const f = this.forward;
    const d = this.spec.length * 0.27;
    return [
      { x: this.pos.x + f.x * d, y: this.pos.y + f.y * d },
      { x: this.pos.x - f.x * d, y: this.pos.y - f.y * d },
    ];
  }

  takeDamage(n: number): number {
    if (this.invuln > 0 || this.wrecked || n <= 0) return 0;
    const before = this.health;
    this.health = Math.max(0, this.health - n);
    this.invuln = 0.55;
    if (this.health <= 0) this.wreck();
    return before - this.health;
  }

  step(dt: number, input: DriveInput, index?: StaticIndex): void {
    this.stunned = Math.max(0, this.stunned - dt);
    this.invuln = Math.max(0, this.invuln - dt);
    if (this.wrecked) {
      this.wreckTimer += dt;
      this.vel.x *= Math.exp(-2.4 * dt);
      this.vel.y *= Math.exp(-2.4 * dt);
      this.pos.x += this.vel.x * dt;
      this.pos.y += this.vel.y * dt;
      this.speed = len(this.vel);
      this.forwardSpeed = 0;
      this.lateralSpeed = 0;
      this.drifting = false;
      return;
    }

    const spec = this.spec;
    const throttle = clamp(input.throttle, -1, 1);
    const steer = clamp(input.steer, -1, 1);

    // --- steering rotates the chassis first -------------------------------
    const speedAbs = Math.abs(this.forwardSpeed);
    const speedSteer = clamp(speedAbs / 120, 0, 1) / (1 + speedAbs / 2600);
    const driftSteer = input.handbrake && speedAbs > 90 ? 1.3 : 1;
    const yaw = steer * spec.steerRate * speedSteer * driftSteer * (this.forwardSpeed < -4 ? -1 : 1);
    this.spin *= Math.exp(-3.2 * dt);
    this.heading += (yaw + this.spin) * dt;
    this.steerVis += (steer - this.steerVis) * Math.min(1, dt * 14);

    // --- decompose world velocity in the new frame -------------------------
    const f = this.forward;
    const r = this.right;
    let fs = dot(this.vel, f);
    let ls = dot(this.vel, r);

    // engine / brakes
    const wantBoost = input.boost && this.nitro > 0.01 && throttle > 0.1;
    this.boosting = wantBoost;
    const boostMul = wantBoost ? 1.75 : 1;
    const vmax = spec.vmax * (wantBoost ? 1.22 : 1);

    if (throttle > 0.02) {
      if (fs < vmax) {
        fs += spec.accel * boostMul * throttle * (1 - clamp(fs / vmax, 0, 1)) * dt;
      }
    } else if (throttle < -0.02) {
      if (fs > 8) {
        fs -= spec.brake * -throttle * dt;
      } else {
        fs += spec.accel * 0.55 * throttle * dt;
        fs = Math.max(fs, -spec.reverseMax);
      }
    }

    if (wantBoost) {
      this.nitro = Math.max(0, this.nitro - 0.30 * dt);
    } else {
      this.nitro = Math.min(1, this.nitro + 0.035 * dt);
    }

    // handbrake slows the wheel, not the car: mostly kills lateral grip
    if (input.handbrake) fs -= fs * 0.55 * dt;

    // rolling resistance + aero drag
    fs *= Math.exp(-0.05 * dt);
    fs -= Math.sign(fs) * 0.00003 * fs * fs * dt;

    // lateral grip
    const grip = input.handbrake ? spec.driftGrip : spec.grip;
    ls *= Math.exp(-grip * dt);

    // --- recompose and integrate -------------------------------------------
    this.vel.x = f.x * fs + r.x * ls;
    this.vel.y = f.y * fs + r.y * ls;

    if (this.stunned > 0) {
      this.vel.x *= 0.985;
      this.vel.y *= 0.985;
    }

    this.pos.x += this.vel.x * dt;
    this.pos.y += this.vel.y * dt;

    this.forwardSpeed = fs;
    this.lateralSpeed = ls;
    this.speed = Math.hypot(this.vel.x, this.vel.y);
    this.drifting = Math.abs(ls) > 46 && this.speed > 110;
    this.driftPower = this.drifting ? clamp01(Math.abs(ls) / 220) : 0;

    if (index) this.collideStatic(index);
  }

  private collideStatic(index: StaticIndex): void {
    this.lastCollision = null;
    for (const axle of this.axles()) {
      const res = index.resolve(axle, this.radius);
      if (res.hit) {
        const dx = res.p.x - axle.x;
        const dy = res.p.y - axle.y;
        this.pos.x += dx;
        this.pos.y += dy;
        const vn = this.vel.x * res.hit.nx + this.vel.y * res.hit.ny;
        if (vn < 0) {
          const impact = -vn;
          this.vel.x -= res.hit.nx * vn * 1.32;
          this.vel.y -= res.hit.ny * vn * 1.32;
          // only a real hit scrubs speed; a shallow scrape must keep sliding,
          // otherwise the car glues itself to a wall at 0 km/h
          if (impact > 70) {
            const scrub = Math.max(0.7, 1 - impact / 1600);
            this.vel.x *= scrub;
            this.vel.y *= scrub;
          }
          this.spin += (res.hit.nx * this.forward.y - res.hit.ny * this.forward.x) * impact * 0.0016;
          const damage = Math.max(0, Math.min(16, (impact - 120) * 0.055));
          if (damage > 0.4) this.takeDamage(damage);
          this.lastCollision = { impact, nx: res.hit.nx, ny: res.hit.ny, x: axle.x, y: axle.y };
          this.stunned = Math.max(this.stunned, Math.min(0.35, impact / 900));
        }
      }
    }
  }

  wreck(): void {
    if (this.wrecked) return;
    this.wrecked = true;
    this.health = 0;
    this.spin = ((this.pos.x * 0.37 + this.pos.y * 0.11) % 6) - 3;
    this.nitro = 0;
  }

  repair(): void {
    this.wrecked = false;
    this.wreckTimer = 0;
    this.health = this.maxHealth;
  }

  /** Place the car, killing momentum. */
  place(pos: Vec2, heading: number): void {
    this.pos = { ...pos };
    this.heading = heading;
    this.vel = { x: 0, y: 0 };
    this.forwardSpeed = 0;
    this.lateralSpeed = 0;
    this.speed = 0;
    this.spin = 0;
    this.stunned = 0;
    this.steerVis = 0;
  }

  get pointAhead(): Vec2 {
    const f = this.forward;
    return { x: this.pos.x + f.x * this.spec.length * 0.5, y: this.pos.y + f.y * this.spec.length * 0.5 };
  }

  distanceTo(p: Vec2): number {
    return dist(this.pos, p);
  }
}

/** Circle-based car-vs-car collision with mass-weighted impulse. */
export function collideVehicles(a: Vehicle, b: Vehicle): number {
  const ra = a.radius;
  const rb = b.radius;
  const min = ra + rb;
  const dx = b.pos.x - a.pos.x;
  const dy = b.pos.y - a.pos.y;
  const d2 = dx * dx + dy * dy;
  if (d2 > min * min || d2 < 1e-6) return 0;
  const d = Math.sqrt(d2);
  const nx = dx / d;
  const ny = dy / d;
  const overlap = min - d;
  const ma = a.spec.mass;
  const mb = b.spec.mass;
  const shareA = mb / (ma + mb);
  const shareB = ma / (ma + mb);

  a.pos.x -= nx * overlap * shareA;
  a.pos.y -= ny * overlap * shareA;
  b.pos.x += nx * overlap * shareB;
  b.pos.y += ny * overlap * shareB;

  const rvx = b.vel.x - a.vel.x;
  const rvy = b.vel.y - a.vel.y;
  const vn = rvx * nx + rvy * ny;
  if (vn > 0) return 0;
  const e = 0.35;
  const j = (-(1 + e) * vn) / (1 / ma + 1 / mb);
  a.vel.x -= (j / ma) * nx;
  a.vel.y -= (j / ma) * ny;
  b.vel.x += (j / mb) * nx;
  b.vel.y += (j / mb) * ny;

  const impact = -vn;
  const dmg = Math.max(0, Math.min(14, (impact - 110) * 0.055));
  if (dmg > 0.5) {
    a.takeDamage(dmg * (mb / ma));
    b.takeDamage(dmg * (ma / mb));
    a.stunned = Math.max(a.stunned, Math.min(0.4, impact / 700));
    b.stunned = Math.max(b.stunned, Math.min(0.4, impact / 700));
  }
  a.spin += (ny * a.forward.x - nx * a.forward.y) * impact * 0.001;
  b.spin -= (ny * b.forward.x - nx * b.forward.y) * impact * 0.001;
  return impact;
}

/** Steer target helper used by every AI driver. */
export function steerToward(v: Vehicle, target: Vec2, aggression = 1): number {
  const to = norm({ x: target.x - v.pos.x, y: target.y - v.pos.y });
  const f = v.forward;
  const cross = f.x * to.y - f.y * to.x;
  const dotp = f.x * to.x + f.y * to.y;
  const angle = Math.atan2(cross, dotp);
  return clamp(angle * 2.4 * aggression, -1, 1);
}
