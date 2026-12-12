import type { City, GameEvent, MissionSpec, Vec2 } from '../types';
import { Rng } from '../core/rng';
import { clamp, dist } from '../core/math';
import type { Vehicle } from './vehicle';

export interface MissionCtx {
  player: Vehicle;
  city: City;
  heat: number;
  setHeat(h: number): void;
  spawnTarget(awayFrom: Vec2, minDist: number): Vec2;
  emit(e: GameEvent): void;
  addCash(n: number): void;
  rng: Rng;
}

export type MissionPhase = 'brief' | 'goto' | 'carry' | 'survive' | 'escape' | 'done' | 'failed';

export interface MissionRuntime {
  spec: MissionSpec;
  phase: MissionPhase;
  target: Vec2 | null;
  timeLeft: number;
  checkpointsLeft: number;
  survivedFor: number;
  failReason: string;
  /** true on the frame the mission is resolved */
  resolved: boolean;
}

const REACH_RADIUS = 62;

export const RUN_MISSIONS: MissionSpec[] = [
  {
    kind: 'reach',
    title: 'WARM UP',
    brief: 'Pick up the package before the buyer gets nervous.',
    reward: 1200,
    timeLimit: 46,
    heat: 0,
  },
  {
    kind: 'courier',
    title: 'THE COURIER',
    brief: 'Package is hot. Get it across the bay before the sirens find you.',
    reward: 2800,
    timeLimit: 78,
    heat: 2,
  },
  {
    kind: 'survive',
    title: 'HEAT',
    brief: 'They know the plate. Stay moving, then lose them at the safehouse.',
    reward: 4600,
    timeLimit: 50,
    heat: 3,
  },
  {
    kind: 'checkpoints',
    title: 'THE SCORE',
    brief: 'Three drops, one night. Do not stop for anything.',
    reward: 9000,
    timeLimit: 74,
    heat: 4,
    checkpoints: 3,
  },
];

export class MissionRunner {
  current: MissionRuntime | null = null;
  /** how many missions finished in this run */
  completed = 0;

  start(spec: MissionSpec, ctx: MissionCtx): MissionRuntime {
    const target = ctx.spawnTarget(ctx.player.pos, 900);
    const rt: MissionRuntime = {
      spec,
      phase: spec.kind === 'courier' ? 'goto' : spec.kind === 'survive' ? 'survive' : 'goto',
      target,
      timeLeft: spec.timeLimit,
      checkpointsLeft: spec.checkpoints ?? 1,
      survivedFor: 0,
      failReason: '',
      resolved: false,
    };
    this.current = rt;
    if (spec.heat > 0) ctx.setHeat(Math.max(ctx.heat, spec.heat));
    ctx.emit({ name: 'missionStart', text: spec.title });
    return rt;
  }

  update(dt: number, ctx: MissionCtx): void {
    const m = this.current;
    if (!m || m.phase === 'done' || m.phase === 'failed') return;
    m.resolved = false;

    if (ctx.player.wrecked) {
      this.fail(m, 'WRECKED', ctx);
      return;
    }

    if (m.phase === 'survive') {
      m.survivedFor += dt;
      m.timeLeft = Math.max(0, m.spec.timeLimit - m.survivedFor);
      if (m.survivedFor >= m.spec.timeLimit) {
        m.phase = 'escape';
        m.target = ctx.spawnTarget(ctx.player.pos, 900);
        m.timeLeft = 75;
        ctx.emit({ name: 'toast', text: 'LOSING THEM IS THE JOB NOW' });
      }
      return;
    }

    m.timeLeft = Math.max(0, m.timeLeft - dt);
    if (m.timeLeft <= 0) {
      this.fail(m, 'OUT OF TIME', ctx);
      return;
    }

    if (m.phase === 'escape') {
      if (ctx.heat <= 0) {
        this.complete(m, ctx);
        return;
      }
      if (m.target && dist(ctx.player.pos, m.target) < REACH_RADIUS + 30) {
        ctx.setHeat(0);
        this.complete(m, ctx);
      }
      return;
    }

    if (!m.target) {
      m.target = ctx.spawnTarget(ctx.player.pos, 900);
      return;
    }

    const d = dist(ctx.player.pos, m.target);
    if (d > REACH_RADIUS) return;

    if (m.phase === 'goto' && m.spec.kind === 'courier') {
      m.phase = 'carry';
      m.target = ctx.spawnTarget(ctx.player.pos, 1600);
      m.timeLeft = Math.max(m.timeLeft, 46);
      ctx.setHeat(Math.max(ctx.heat, m.spec.heat));
      ctx.emit({ name: 'pickup', text: 'PACKAGE SECURED' });
      return;
    }

    if (m.phase === 'goto' && m.spec.kind === 'checkpoints') {
      m.checkpointsLeft -= 1;
      m.timeLeft = Math.max(m.timeLeft, 34);
      if (m.checkpointsLeft <= 0) {
        this.complete(m, ctx);
      } else {
        m.target = ctx.spawnTarget(ctx.player.pos, 700);
        ctx.emit({ name: 'toast', text: `DROP ${m.spec.checkpoints! - m.checkpointsLeft + 1}/${m.spec.checkpoints} CLEAR` });
      }
      return;
    }

    this.complete(m, ctx);
  }

  complete(m: MissionRuntime, ctx: MissionCtx): void {
    m.phase = 'done';
    m.resolved = true;
    this.completed += 1;
    ctx.addCash(m.spec.reward);
    ctx.emit({ name: 'missionComplete', text: m.spec.title, value: m.spec.reward });
  }

  fail(m: MissionRuntime, reason: string, ctx: MissionCtx): void {
    m.phase = 'failed';
    m.failReason = reason;
    m.resolved = true;
    ctx.emit({ name: 'missionFail', text: reason });
  }

  /** 0..1 progress for the HUD */
  progress(): number {
    const m = this.current;
    if (!m) return 0;
    if (m.spec.kind === 'survive') return clamp(m.survivedFor / m.spec.timeLimit, 0, 1);
    if (m.spec.kind === 'checkpoints') {
      const total = m.spec.checkpoints ?? 1;
      return clamp((total - m.checkpointsLeft) / total, 0, 1);
    }
    return m.phase === 'done' ? 1 : clamp(1 - m.timeLeft / m.spec.timeLimit, 0, 1);
  }
}

/** The AI director re-plans each run around one of these shapes. */
export function buildRunPlan(rng: Rng, skill: number): MissionSpec[] {
  const plan = RUN_MISSIONS.map((m) => ({ ...m }));
  plan[1].brief =
    rng.chance(0.5)
      ? 'Package is hot. Get it across the bay before the sirens find you.'
      : 'Buyer moved the drop. Same package, worse neighbourhood.';
  const bonus = Math.round(skill * 900);
  for (const m of plan) m.reward += bonus;
  plan[3].heat = Math.min(5, 3 + Math.round(skill * 2));
  return plan;
}
