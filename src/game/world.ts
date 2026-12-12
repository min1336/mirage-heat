import type { City, DriveInput, GameEvent, MissionSpec, Vec2 } from '../types';
import { Rng } from '../core/rng';
import { clamp, clamp01, damp, dist } from '../core/math';
import { buildCity, districtAt, randomRoadPoint, streetName } from '../world/city';
import { StaticIndex } from '../world/collision';
import { createPeds, createTraffic, pedPosition, updatePeds, type Ped, type TrafficAgent, type TrafficSystem } from '../world/traffic';
import { Vehicle, collideVehicles, specByKey } from './vehicle';
import { Cop, planRoadblock, updateCop } from './police';
import { MissionRunner, buildRunPlan, type MissionCtx } from './missions';
import { Director, type DirectorOutput } from './director';
import { PersonaEngine, type LineContext, type LineKind } from '../ai/dialogue';
import { rankFor } from './progress';

export type WorldMode = 'run' | 'free';
export type WorldState = 'playing' | 'won' | 'failed';

export interface RunResult {
  score: number;
  cash: number;
  rank: string;
  missions: number;
  crashes: number;
  nearMisses: number;
  distance: number;
  drift: number;
  time: number;
  reason: string;
}

export interface Chopper {
  x: number;
  y: number;
  active: boolean;
  spin: number;
}

const MAX_COPS = 6;

export class World {
  city: City;
  index: StaticIndex;
  traffic: TrafficSystem;
  peds: Ped[];
  player: Vehicle;
  cops: Cop[] = [];
  missions = new MissionRunner();
  director = new Director();
  persona = new PersonaEngine();
  events: GameEvent[] = [];
  rng: Rng;

  mode: WorldMode = 'run';
  state: WorldState = 'playing';
  time = 0;
  heat = 0;
  cash = 0;
  score = 0;
  combo = 1;
  comboTime = 0;
  driftPoints = 0;
  crashes = 0;
  nearMisses = 0;
  distance = 0;
  missionIndex = 0;
  plan: MissionSpec[] = [];
  intermission = 0;
  result: RunResult | null = null;
  rain = 0;
  chopper: Chopper = { x: 0, y: 0, active: false, spin: 0 };
  pressure = 0.4;
  aggression = 1;
  skill = 0.5;
  radio: { speaker: string; text: string; t: number } | null = null;
  seed: number;

  private escapeTimer = 0;
  private copSpawnTimer = 2.5;
  private roadblockTimer = 8;
  private radioCooldown = 0;
  private lastDriftLine = 0;
  private nearMissCooldown = 0;
  private directorOut: DirectorOutput | null = null;
  private copId = 1;
  private respawnTimer = 0;
  spareTraffic: TrafficAgent[] = [];

  constructor(seed: number, carKey: string, mode: WorldMode) {
    this.seed = seed;
    this.rng = new Rng(seed);
    this.city = buildCity(seed);
    this.index = new StaticIndex(this.city);
    this.traffic = createTraffic(this.rng.fork(101), this.city, 96, { x: this.city.spacing * 4, y: this.city.spacing * 4 });
    this.spareTraffic = createTraffic(this.rng.fork(303), this.city, 26).agents;
    this.peds = createPeds(this.rng.fork(202), this.city, 210);
    const spec = specByKey(carKey);
    const start = { x: this.city.spacing * 4 + 22, y: this.city.spacing * 4 };
    this.player = new Vehicle(spec, start, 0);
    this.mode = mode;
    this.state = 'playing';
    this.chopper.x = start.x;
    this.chopper.y = start.y;
    if (mode === 'run') {
      this.plan = buildRunPlan(this.rng, this.skill);
      this.startMission(0);
    }
  }

  get activeMission() {
    return this.missions.current;
  }

  get objective(): string {
    if (this.mode === 'free') return 'FREE ROAM';
    const m = this.missions.current;
    if (!m) return '';
    if (m.phase === 'escape') return 'LOSE THE COPS — REACH THE SAFEHOUSE';
    if (m.phase === 'carry') return 'DELIVER THE PACKAGE';
    if (m.spec.kind === 'survive') return 'SURVIVE THE HEAT';
    if (m.spec.kind === 'checkpoints') return `DROP ${m.spec.checkpoints! - m.checkpointsLeft + 1} OF ${m.spec.checkpoints}`;
    return m.spec.title;
  }

  private startMission(i: number): void {
    this.missionIndex = i;
    const spec = this.plan[i];
    if (!spec) return;
    this.missions.start(spec, this.missionCtx());
    this.radioFor('missionStart', spec.title);
  }

  private missionCtx(): MissionCtx {
    return {
      player: this.player,
      city: this.city,
      heat: this.heat,
      setHeat: (h) => this.setHeat(h),
      spawnTarget: (away, min) => this.spawnTarget(away, min),
      emit: (e) => this.emit(e),
      addCash: (n) => {
        this.cash += n;
      },
      rng: this.rng,
    };
  }

  private spawnTarget(away: Vec2, minDist: number): Vec2 {
    const p = randomRoadPoint(this.rng, this.city, away, minDist);
    return { x: p.x, y: p.y };
  }

  emit(e: GameEvent): void {
    this.events.push(e);
  }

  drainEvents(): GameEvent[] {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  setHeat(n: number): void {
    const next = clamp(Math.round(n), 0, 5);
    if (next === this.heat) return;
    const up = next > this.heat;
    this.heat = next;
    this.escapeTimer = 0;
    if (up) this.emit({ name: 'heatUp', value: this.heat });
    else this.emit({ name: 'heatDown', value: this.heat });
  }

  // -------------------------------------------------------------------------
  // radio
  // -------------------------------------------------------------------------

  private radioFor(kind: LineKind, missionTitle?: string, value?: number): void {
    if (this.radioCooldown > 0 && kind !== 'missionComplete' && kind !== 'missionFail') return;
    const ctx: LineContext = {
      kind,
      street: streetName(this.city, this.player.pos),
      district: districtAt(this.city, this.player.pos).name,
      speed: this.player.speed,
      cash: this.cash,
      heat: this.heat,
      carName: this.player.spec.name,
      missionTitle,
      value,
    };
    this.persona.observe(kind);
    const line = this.persona.line(ctx);
    this.radio = { speaker: line.speaker, text: line.text, t: 0 };
    this.radioCooldown = 3.4;
    this.emit({ name: 'radio', text: `${line.speaker}: ${line.text}` });
    this.lastBrief = this.persona.brief(ctx);
  }

  lastBrief = '';

  /** A BYOK line replaces the local one once the model answers. */
  useLlmLine(text: string, speaker = 'VOLT'): void {
    if (!text) return;
    this.radio = { speaker, text, t: 0 };
    this.emit({ name: 'radio', text: `${speaker}: ${text}` });
  }

  // -------------------------------------------------------------------------
  // simulation
  // -------------------------------------------------------------------------

  update(dt: number, input: DriveInput): void {
    if (this.state !== 'playing') {
      // keep the world breathing on the result screen
      this.time += dt;
      if (this.radio) this.radio.t += dt;
      return;
    }
    this.time += dt;
    this.radioCooldown = Math.max(0, this.radioCooldown - dt);
    this.nearMissCooldown = Math.max(0, this.nearMissCooldown - dt);
    if (this.radio) this.radio.t += dt;

    const prevDrift = this.player.drifting;
    this.player.step(dt, input, this.index);
    this.boundPlayer();

    this.distance += this.player.speed * dt;
    this.updateDrift(dt, prevDrift);
    this.updateHeat(dt);
    this.updateCops(dt);
    this.updateTrafficAndCollisions(dt);
    updatePeds(this.peds, dt, this.player);
    this.checkNearMiss(dt);
    this.updateDirector(dt);
    this.updateMissions(dt);
    this.updateChopper(dt);

    if (this.mode === 'free' && this.player.wrecked) {
      this.respawnTimer += dt;
      if (this.respawnTimer > 4) {
        this.respawnTimer = 0;
        const p = randomRoadPoint(this.rng, this.city, undefined, 0);
        this.player.repair();
        this.player.place(p, this.rng.range(0, Math.PI * 2));
        this.setHeat(0);
        this.emit({ name: 'toast', text: 'TOWED. BACK ON THE ROAD.' });
      }
    }

    this.combo = this.comboTime > 0 ? clamp(1 + this.comboTime * 0.55, 1, 6) : 1;
  }

  private boundPlayer(): void {
    const maxX = this.city.worldSize + 190;
    const maxY = this.city.worldSize + 30;
    const min = -30;
    const p = this.player.pos;
    if (p.x < min) {
      p.x = min;
      this.player.vel.x = Math.abs(this.player.vel.x) * 0.3;
    }
    if (p.y < min) {
      p.y = min;
      this.player.vel.y = Math.abs(this.player.vel.y) * 0.3;
    }
    if (p.x > maxX) {
      p.x = maxX;
      this.player.vel.x = -Math.abs(this.player.vel.x) * 0.2;
      this.player.vel.y *= 0.9;
    }
    if (p.y > maxY) {
      p.y = maxY;
      this.player.vel.y = -Math.abs(this.player.vel.y) * 0.3;
    }
    // surf: the sea is a wall you can feel
    if (p.x > this.city.worldSize + 120) {
      this.player.vel.x *= 0.9;
      this.player.vel.y *= 0.9;
    }
  }

  private updateDrift(dt: number, prev: boolean): void {
    if (this.player.drifting) {
      this.comboTime = Math.min(this.comboTime + dt, 6);
      const gain = this.player.speed * this.player.driftPower * dt * 0.55;
      this.driftPoints += gain;
      this.score += gain * this.combo;
      if (!prev && this.time - this.lastDriftLine > 9) {
        this.lastDriftLine = this.time;
        this.radioFor('drift');
      }
      if (this.player.speed > 320) this.emit({ name: 'driftScore', value: this.player.driftPower });
    } else {
      this.comboTime = Math.max(0, this.comboTime - dt * 0.9);
    }
    if (this.player.lastCollision && this.player.lastCollision.impact > 110) {
      const c = this.player.lastCollision;
      this.crashes += 1;
      this.emit({ name: 'crash', value: c.impact, x: c.x, y: c.y });
      this.score = Math.max(0, this.score - 120);
      this.skill = clamp01(this.skill - 0.015);
      this.persona.observe('crash');
      if (this.radioCooldown <= 0) this.radioFor('crash', undefined, c.impact * 1.6);
    }
  }

  private updateHeat(dt: number): void {
    if (this.heat === 0) {
      this.escapeTimer = 0;
      return;
    }
    let nearest = Infinity;
    let spotted = false;
    for (const c of this.cops) {
      if (c.v.wrecked) continue;
      const d = dist(c.v.pos, this.player.pos);
      nearest = Math.min(nearest, d);
      if (c.hasLos || d < 260) spotted = true;
    }
    if (this.cops.every((c) => c.v.wrecked)) spotted = false;
    const hidden = !spotted || nearest > 650;
    if (hidden) {
      this.escapeTimer += dt;
      const need = this.heat >= 4 ? 11 : 7;
      if (this.escapeTimer >= need) {
        const was = this.heat;
        this.heat = Math.max(0, this.heat - 1);
        this.escapeTimer = 0;
        this.emit({ name: 'heatDown', value: this.heat });
        if (this.heat === 0) {
          this.emit({ name: 'escaped' });
          this.score += 900;
          this.radioFor('escaped');
          this.director.onRelease();
        } else if (was >= 3) {
          this.radioFor('wantedDown');
        }
      }
    } else {
      this.escapeTimer = Math.max(0, this.escapeTimer - dt * 1.6);
    }
  }

  private updateCops(dt: number): void {
    const budget = this.directorOut?.policeBudget ?? 0;
    const wanted = Math.min(MAX_COPS, Math.ceil(budget));
    this.copSpawnTimer -= dt;
    const canSpawn = this.cops.length === 0 || this.escapeTimer < 2.5;
    if (this.cops.length < wanted && this.copSpawnTimer <= 0 && canSpawn) {
      this.spawnCop();
      this.copSpawnTimer = clamp(1.9 - this.heat * 0.16, 0.55, 2);
    }
    this.roadblockTimer -= dt;
    if (this.heat >= 3 && this.roadblockTimer <= 0 && this.cops.filter((c) => c.state === 'block').length < 2) {
      this.spawnRoadblock();
      this.roadblockTimer = clamp(16 - this.heat, 7, 16);
    }

    const ctx = {
      city: this.city,
      index: this.index,
      heat: this.heat,
      player: this.player,
      rng: this.rng,
      dt,
    };
    for (const c of this.cops) {
      c.aggression = this.aggression;
      if (this.heat === 0 && !c.v.wrecked) {
        c.v.step(dt, { throttle: 0, steer: 0, handbrake: true, boost: false }, this.index);
        c.life += dt * 1.1;
        continue;
      }
      updateCop(c, ctx);
      if (!c.v.wrecked && c.v.lastCollision && c.v.lastCollision.impact > 150 && this.time - c.lastNoise > 0.5) {
        c.lastNoise = this.time;
        this.emit({ name: 'crash', value: c.v.lastCollision.impact, x: c.v.pos.x, y: c.v.pos.y });
      }
      if (c.state === 'wrecked') {
        c.life += dt * 0.4;
        if (c.v.wreckTimer > 14) c.life += dt;
      }
    }

    // player vs cops
    for (const c of this.cops) {
      if (c.v.wrecked) continue;
      const d = dist(c.v.pos, this.player.pos);
      if (d > 90) continue;
      const impact = collideVehicles(this.player, c.v);
      if (impact > 60) {
        this.emit({ name: 'crash', value: impact, x: this.player.pos.x, y: this.player.pos.y });
        this.crashes += 1;
        // the unit that hit the player peels off instead of grinding forever
        c.backoff = Math.max(c.backoff, 1.1);
        c.v.invuln = Math.max(c.v.invuln, 0.3);
      }
      if (c.v.wrecked) {
        this.emit({ name: 'copWrecked', x: c.v.pos.x, y: c.v.pos.y });
        this.score += 450;
        this.director.onRelease();
      }
    }

    this.cops = this.cops.filter((c) => c.life < 6);
  }

  private spawnCop(): void {
    const away = this.player.pos;
    let pos = randomRoadPoint(this.rng, this.city, away, 620);
    // prefer behind the player so the chase starts in the mirror
    const behind = {
      x: away.x - this.player.forward.x * 650,
      y: away.y - this.player.forward.y * 650,
    };
    if (behind.x > 60 && behind.y > 60 && behind.x < this.city.worldSize && behind.y < this.city.worldSize) {
      pos = { x: Math.round(behind.x / this.city.spacing) * this.city.spacing + 22, y: behind.y };
    }
    const heading = Math.atan2(away.y - pos.y, away.x - pos.x);
    const cop = new Cop(this.copId++, pos, heading);
    cop.aggression = this.aggression;
    this.cops.push(cop);
    this.emit({ name: 'copSpawn' });
  }

  private spawnRoadblock(): void {
    const plan = planRoadblock(this.city, this.player, this.rng);
    if (!plan) return;
    for (const off of [-52, 52]) {
      const p = {
        x: plan.pos.x + Math.cos(plan.heading + Math.PI / 2) * off,
        y: plan.pos.y + Math.sin(plan.heading + Math.PI / 2) * off,
      };
      const cop = new Cop(this.copId++, p, plan.heading);
      cop.state = 'block';
      this.cops.push(cop);
    }
    this.emit({ name: 'toast', text: 'ROADBLOCK AHEAD' });
  }

  private updateTrafficAndCollisions(dt: number): void {
    this.traffic.update(dt, this.player);
    for (const a of this.traffic.agents) {
      if (a.free) {
        a.v.step(dt, { throttle: 0, steer: 0, handbrake: true, boost: false }, this.index);
        continue;
      }
      const d = dist(a.v.pos, this.player.pos);
      if (d > 70) continue;
      const impact = collideVehicles(this.player, a.v);
      if (impact > 25) {
        a.free = true;
        a.v.heading = Math.atan2(a.v.vel.y, a.v.vel.x) || a.v.heading;
        this.emit({ name: 'crash', value: impact, x: a.v.pos.x, y: a.v.pos.y });
        if (impact > 120) {
          this.crashes += 1;
          this.score = Math.max(0, this.score - 40);
        }
        this.persona.observe('crash');
      }
    }

    // dynamic traffic count from the director
    const target = this.directorOut?.trafficTarget ?? 78;
    if (this.traffic.agents.length < target && this.rng.chance(dt * 1.5)) {
      this.addTrafficCar();
    } else if (this.traffic.agents.length > target + 8) {
      // retire the farthest free car
      let best = -1;
      let bestD = 1400;
      for (let i = 0; i < this.traffic.agents.length; i++) {
        const a = this.traffic.agents[i];
        if (!a.free) continue;
        const d = dist(a.v.pos, this.player.pos);
        if (d > bestD) {
          bestD = d;
          best = i;
        }
      }
      if (best >= 0) this.traffic.agents.splice(best, 1);
    }
  }

  private addTrafficCar(): void {
    const spare = this.spareTraffic.pop();
    if (!spare) return;
    const p = randomRoadPoint(this.rng, this.city, this.player.pos, 700);
    spare.v.place(p, this.rng.range(0, Math.PI * 2));
    spare.free = false;
    spare.segT = 0;
    spare.speed = spare.cruise * 0.5;
    spare.v.health = spare.v.maxHealth;
    this.traffic.agents.push(spare);
  }

  private checkNearMiss(dt: number): void {
    void dt;
    if (this.nearMissCooldown > 0 || this.player.speed < 170) return;
    for (const p of this.peds) {
      const pos = pedPosition(p);
      const d = dist(pos, this.player.pos);
      if (d < 52) {
        this.nearMisses += 1;
        this.nearMissCooldown = 0.7;
        this.score += 90 * this.combo;
        this.emit({ name: 'nearMiss', x: pos.x, y: pos.y });
        this.persona.observe('nearMiss');
        if (this.radioCooldown <= 0) this.radioFor('nearMiss');
        return;
      }
    }
  }

  private updateDirector(dt: number): void {
    let nearestCop = Infinity;
    for (const c of this.cops) nearestCop = Math.min(nearestCop, dist(c.v.pos, this.player.pos));
    const view = {
      time: this.time,
      heat: this.heat,
      speed: this.player.speed,
      drifting: this.player.drifting,
      health: this.player.health,
      maxHealth: this.player.maxHealth,
      missionKind: this.missions.current?.spec.kind ?? null,
      missionTimeLeft: this.missions.current?.timeLeft ?? 0,
      cops: this.cops.length,
      nearestCop,
      crashes: this.crashes,
      nearMisses: this.nearMisses,
      raining: this.rain,
      playerSkill: this.skill,
    };
    this.directorOut = this.director.update(dt, view);
    this.rain = this.directorOut.rain;
    this.pressure = this.directorOut.pressure;
    this.aggression = this.directorOut.aggression;
    if (this.directorOut.chatter && this.radioCooldown <= 0) {
      const kind: LineKind = this.heat >= 4 ? 'heatHigh' : this.player.speed < 20 ? 'idle' : this.heat >= 2 ? 'wantedUp' : 'callIn';
      this.radioFor(kind);
    }
  }

  private updateMissions(dt: number): void {
    if (this.mode !== 'run') return;
    if (this.state !== 'playing') return;

    if (this.intermission > 0) {
      this.intermission -= dt;
      if (this.intermission <= 0) this.startMission(this.missionIndex);
      return;
    }

    const m = this.missions.current;
    if (!m) return;
    if (m.phase === 'done' || m.phase === 'failed') {
      if (m.resolved) {
        if (m.phase === 'done') {
          this.skill = clamp01(this.skill + 0.12);
          this.player.health = Math.min(this.player.maxHealth, this.player.health + this.player.maxHealth * 0.3);
          this.radioFor('missionComplete', m.spec.title, m.spec.reward);
          if (this.missionIndex >= this.plan.length - 1) {
            this.finish('RUN COMPLETE');
          } else {
            this.missionIndex += 1;
            this.intermission = 4.2;
            this.emit({ name: 'toast', text: 'NEXT JOB IN A MOMENT' });
          }
        } else {
          this.skill = clamp01(this.skill - 0.15);
          this.radioFor('missionFail', m.spec.title);
          this.finish(m.failReason || 'FAILED');
        }
        m.resolved = false;
      }
      return;
    }

    this.missions.update(dt, this.missionCtx());
    const cur = this.missions.current;
    if (cur && cur.timeLeft > 0 && cur.timeLeft < 10 && this.radioCooldown <= 0 && cur.phase !== 'survive') {
      this.radioFor('lowTime', cur.spec.title);
    }
  }

  private updateChopper(dt: number): void {
    const active = this.heat >= 4 && this.state === 'playing';
    this.chopper.active = active;
    if (!active) return;
    const target = {
      x: this.player.pos.x + this.player.vel.x * 0.8,
      y: this.player.pos.y + this.player.vel.y * 0.8,
    };
    this.chopper.x = damp(this.chopper.x, target.x, 1.4, dt);
    this.chopper.y = damp(this.chopper.y, target.y, 1.4, dt);
    this.chopper.spin += dt * 18;
  }

  private finish(reason: string): void {
    this.state = reason === 'RUN COMPLETE' ? 'won' : 'failed';
    this.result = {
      score: Math.round(this.score + this.cash * 0.35),
      cash: this.cash,
      rank: rankFor(this.score, this.cash),
      missions: this.missions.completed,
      crashes: this.crashes,
      nearMisses: this.nearMisses,
      distance: this.distance,
      drift: this.driftPoints,
      time: this.time,
      reason,
    };
    this.emit({ name: 'ui', text: reason });
  }

  /** Free-roam only: make the player hot by shoving a patrol car. */
  provoke(): void {
    if (this.mode !== 'free') return;
    this.setHeat(2);
  }

  /** what the AI director is thinking, for the on-screen debug panel */
  debugInfo() {
    const m = this.missions.current;
    return {
      pressure: Number(this.pressure.toFixed(2)),
      tension: Number(this.director.tension.toFixed(2)),
      aggression: Number(this.aggression.toFixed(2)),
      rain: Number(this.rain.toFixed(2)),
      traffic: this.traffic.agents.length,
      cops: this.cops.length,
      heat: this.heat,
      mission: m ? `${m.spec.kind}/${m.phase}` : this.mode,
      timeLeft: m ? Math.ceil(m.timeLeft) : 0,
      skill: Number(this.skill.toFixed(2)),
      escape: Number(this.escapeTimer.toFixed(1)),
    };
  }

  snapshot() {
    const m = this.missions.current;
    return {
      t: this.time,
      state: this.state,
      mode: this.mode,
      player: {
        x: this.player.pos.x,
        y: this.player.pos.y,
        heading: this.player.heading,
        speed: this.player.speed,
        health: this.player.health,
        wrecked: this.player.wrecked,
        drifting: this.player.drifting,
        nitro: this.player.nitro,
      },
      heat: this.heat,
      cops: this.cops.length,
      cash: this.cash,
      score: this.score,
      combo: this.combo,
      mission: m
        ? { index: this.missionIndex, kind: m.spec.kind, phase: m.phase, timeLeft: m.timeLeft, target: m.target }
        : null,
      rain: this.rain,
      pressure: this.pressure,
      traffic: this.traffic.agents.length,
      result: this.result,
    };
  }
}

