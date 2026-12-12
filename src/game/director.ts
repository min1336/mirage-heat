import { Rng } from '../core/rng';
import { clamp, clamp01, damp, lerp } from '../core/math';

/**
 * The AI Director.
 *
 * It is a drama manager: it never drives a car, it reads the run's telemetry
 * (heat, speed, crashes, mission clock, how the player is doing) and tunes the
 * world around them. Its two goals are in tension, which is what makes a run
 * feel authored instead of random:
 *
 *   pressure  - keep the player busy: more units, roadblocks, rain, a chopper
 *   breathing - never let the pressure become a wall: back off after a wreck,
 *               thin out traffic when the clock is tight, reward clean driving
 *
 * The offline build is this utility model. The optional BYOK model only writes
 * radio lines on top of it (see ai/llm.ts); it never changes the rules, so the
 * game plays the same for a judge with no key and no internet.
 */

export interface DirectorView {
  time: number;
  heat: number;
  speed: number;
  drifting: boolean;
  health: number;
  maxHealth: number;
  missionKind: string | null;
  missionTimeLeft: number;
  cops: number;
  nearestCop: number;
  crashes: number;
  nearMisses: number;
  raining: number;
  playerSkill: number;
}

export interface DirectorOutput {
  /** how many police units the city wants on the road right now */
  policeBudget: number;
  /** target number of traffic agents in the whole city */
  trafficTarget: number;
  /** 0..1 rain amount */
  rain: number;
  /** 0.85 .. 1.2 multiplier on cop aggression */
  aggression: number;
  /** true on frames where a radio bumper would land well */
  chatter: boolean;
  /** helicopter spot when the heat is extreme */
  chopper: boolean;
  pressure: number;
  tension: number;
}

export class Director {
  private rng: Rng;
  pressure = 0.45;
  tension = 0.3;
  rain = 0;
  aggression = 1;
  chatterTimer = 5;
  private chromeTimer = 0;
  private weatherClock = 0;
  private rainTarget = 0;
  private nextWeatherAt = 75;
  private lastCrashes = 0;
  private crashWindow: number[] = [];
  private quietTime = 0;

  constructor(seed = 11) {
    this.rng = new Rng(seed);
  }

  reset(): void {
    this.pressure = 0.45;
    this.tension = 0.3;
    this.rain = 0;
    this.aggression = 1;
    this.chatterTimer = 5;
    this.crashWindow.length = 0;
    this.quietTime = 0;
    this.weatherClock = 0;
    this.rainTarget = 0;
    this.nextWeatherAt = 75;
  }

  /** Crash history over the last ~60 s, in crashes per minute. */
  private crashRate(view: DirectorView): number {
    if (view.crashes !== this.lastCrashes) {
      const add = view.crashes - this.lastCrashes;
      for (let i = 0; i < add; i++) this.crashWindow.push(view.time);
      this.lastCrashes = view.crashes;
    }
    while (this.crashWindow.length && view.time - this.crashWindow[0] > 60) this.crashWindow.shift();
    return this.crashWindow.length;
  }

  update(dt: number, view: DirectorView): DirectorOutput {
    const crashRate = this.crashRate(view);

    // ---- what does this moment want? ------------------------------------
    const wantsChase =
      view.heat >= 2 ||
      view.missionKind === 'survive' ||
      view.missionKind === 'escape' ||
      view.missionKind === 'courier';
    const wantsBreather =
      view.health / view.maxHealth < 0.32 ||
      crashRate >= 5 ||
      (view.missionTimeLeft > 0 && view.missionTimeLeft < 8 && view.speed < 60);

    let targetPressure = 0.42;
    if (wantsChase) targetPressure += 0.26;
    if (view.heat >= 3) targetPressure += 0.2;
    if (view.heat >= 5) targetPressure += 0.15;
    if (wantsBreather) targetPressure -= 0.32;
    if (view.drifting) targetPressure += 0.04;
    // the player is doing well: the director leans in a little
    targetPressure += (view.playerSkill - 0.5) * 0.18;
    targetPressure = clamp01(targetPressure);

    this.pressure = damp(this.pressure, targetPressure, 0.55, dt);

    // tension is a sawtooth: build, then release when something big happens
    this.quietTime += dt;
    const release = view.heat === 0 && view.nearestCop > 900 && view.missionKind === null;
    const targetTension = release ? 0.15 : this.pressure;
    this.tension = damp(this.tension, targetTension, release ? 1.4 : 0.7, dt);

    // ---- weather: one squall a night, telegraphed by the rain sound -------
    this.weatherClock += dt;
    if (this.rainTarget === 0 && this.weatherClock > this.nextWeatherAt) {
      this.rainTarget = 1;
      this.weatherClock = 0;
      this.nextWeatherAt = 90;
    } else if (this.rainTarget === 1 && this.weatherClock > 55) {
      this.rainTarget = 0;
      this.weatherClock = 0;
      this.nextWeatherAt = 80;
    }
    this.rain = damp(this.rain, this.rainTarget, 0.3, dt);
    void this.chromeTimer;

    // ---- police budget ---------------------------------------------------
    const budget = view.heat === 0 ? 0 : clamp(1 + view.heat * 0.6 + this.pressure * 0.9, 1, 4.5);
    const damagedRelief = view.health / view.maxHealth < 0.25 ? 1.4 : 0;
    const aggression = clamp(
      0.9 + (view.playerSkill - 0.5) * 0.3 + (1 - view.health / view.maxHealth) * -0.1,
      0.85,
      1.2
    );

    // ---- radio chatter ---------------------------------------------------
    this.chatterTimer -= dt;
    let chatter = false;
    if (this.chatterTimer <= 0) {
      chatter = true;
      this.chatterTimer = lerp(11, 19, this.rng.next()) + (this.pressure > 0.8 ? -4 : 0);
    }

    const trafficTarget = Math.round(
      clamp(68 + this.pressure * 26 - (wantsBreather ? 12 : 0) - damagedRelief * 10, 40, 110)
    );

    return {
      policeBudget: budget,
      trafficTarget,
      rain: this.rain,
      aggression,
      chatter,
      chopper: view.heat >= 4,
      pressure: this.pressure,
      tension: this.tension,
    };
  }

  /** Called by the world when something dramatic resolves. */
  onRelease(): void {
    this.tension = 0.1;
    this.quietTime = 0;
    this.chatterTimer = Math.min(this.chatterTimer, 3.5);
  }
}
