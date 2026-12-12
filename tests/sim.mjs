/**
 * Integration test: a road-following bot actually plays the game.
 * Proves the city is navigable, missions resolve, and a seed replays exactly.
 */
import { World } from '../dist/sim.mjs';
import { makeBot } from './bot.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const results = { seeds: [], ok: false };

function play(seed, minutes = 8) {
  const w = new World(seed, 'stallion', 'run');
  const bot = makeBot(w);
  let lastIndex = -1;
  const events = [];
  const frames = Math.round(minutes * 60 * 60);
  for (let i = 0; i < frames; i++) {
    w.update(1 / 60, bot(1 / 60));
    const m = w.activeMission;
    if (m && m.phase === 'done' && w.missionIndex !== lastIndex) {
      lastIndex = w.missionIndex;
      events.push({ mission: w.missionIndex + 1, at: Math.round(i / 60), hp: Math.round(w.player.health) });
    }
    if (w.state !== 'playing') {
      events.push({ end: w.state, reason: w.result?.reason, at: Math.round(i / 60), missions: w.result?.missions });
      break;
    }
  }
  const s = w.snapshot();
  return {
    seed,
    completed: w.missions.completed,
    state: s.state,
    cash: s.cash,
    score: Math.round(s.score),
    distance: Math.round(w.distance),
    mission: s.mission?.kind,
    events,
  };
}

// 1. playability across seeds
for (const seed of [777, 2024, 31337]) {
  const r = play(seed);
  results.seeds.push(r);
  assert.ok(Number.isFinite(r.score), 'score finite');
  assert.ok(r.distance > 1000, `bot should drive, seed ${seed} covered ${r.distance}`);
}
const totalMissions = results.seeds.reduce((n, r) => n + r.completed, 0);
assert.ok(totalMissions >= 3, `bot should finish missions across seeds, got ${totalMissions}`);

// 2. determinism under a real input stream
function replay() {
  const w = new World(4242, 'wraith', 'run');
  const bot = makeBot(w);
  for (let i = 0; i < 2400; i++) w.update(1 / 60, bot(1 / 60));
  return w.snapshot();
}
const a = replay();
const b = replay();
assert.equal(a.player.x, b.player.x);
assert.equal(a.player.y, b.player.y);
assert.equal(a.heat, b.heat);
assert.equal(a.score, b.score);
assert.equal(a.traffic, b.traffic);

// 3. simulation budget
const t0 = performance.now();
const w = new World(9, 'bruiser', 'free');
const NO = { throttle: 0.7, steer: 0.2, handbrake: false, boost: false };
for (let i = 0; i < 3000; i++) w.update(1 / 60, NO);
const simMs = performance.now() - t0;
assert.ok(simMs < 2500, `3000 frames took ${simMs.toFixed(0)} ms`);

// 4. the city is not empty
const city = w.city;
assert.ok(city.buildings.length > 120, `buildings: ${city.buildings.length}`);
assert.ok(w.traffic.agents.length >= 60, `traffic: ${w.traffic.agents.length}`);
assert.ok(w.peds.length >= 100, `peds: ${w.peds.length}`);

results.determinism = { x: a.player.x, y: a.player.y, heat: a.heat, traffic: a.traffic };
results.perf = { frames: 3000, ms: Math.round(simMs), cityBuildings: city.buildings.length, traffic: w.traffic.agents.length };
results.ok = true;

const dir = path.join(import.meta.dirname, 'artifacts');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'sim.json'), JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
