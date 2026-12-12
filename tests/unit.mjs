/**
 * Unit tests for the deterministic simulation. Run with:
 *   node tests/unit.mjs
 * The bundle under test is dist/sim.mjs - the same code the browser runs.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  Rng,
  buildCity,
  StaticIndex,
  Vehicle,
  CAR_SPECS,
  specByKey,
  collideVehicles,
  createTraffic,
  createPeds,
  MissionRunner,
  buildRunPlan,
  Director,
  PersonaEngine,
  llmLine,
  DEFAULT_LLM,
  World,
  rankFor,
  loadSave,
  writeSave,
  M,
} from '../dist/sim.mjs';

const car = (key = 'stallion') => new Vehicle(specByKey(key), { x: 0, y: 0 }, 0);
const NO = { throttle: 0, steer: 0, handbrake: false, boost: false };

test('RNG is deterministic and stays in range', () => {
  const a = new Rng(42);
  const b = new Rng(42);
  const seqA = Array.from({ length: 200 }, () => a.next());
  const seqB = Array.from({ length: 200 }, () => b.next());
  assert.deepEqual(seqA, seqB);
  assert.ok(seqA.every((v) => v >= 0 && v < 1));
  assert.notDeepEqual(seqA.slice(0, 5), Array.from({ length: 200 }, () => new Rng(43).next()).slice(0, 5));
});

test('math helpers behave at the wrap-around', () => {
  assert.ok(Math.abs(M.angleDiff(0.1, -0.1) + 0.2) < 1e-9);
  assert.ok(Math.abs(M.angleDiff(3.1, -3.1)) < 0.1);
  assert.equal(M.clamp(5, 0, 3), 3);
  assert.equal(M.clamp01(-1), 0);
  const r = M.circleAabb({ x: 0, y: 0 }, 2, { x: -10, y: -10, w: 20, h: 20 });
  assert.equal(r.hit, true);
  assert.ok(r.depth > 0);
});

test('city generation is deterministic and drivable', () => {
  const a = buildCity(1234);
  const b = buildCity(1234);
  const c = buildCity(5678);
  assert.equal(a.blocks.length, 100);
  assert.deepEqual(
    a.buildings.slice(0, 5).map((x) => [x.x, x.y, x.w, x.h, x.height]),
    b.buildings.slice(0, 5).map((x) => [x.x, x.y, x.w, x.h, x.height])
  );
  assert.notDeepEqual(a.buildings[0], c.buildings[0]);

  // roads stay clear of buildings
  for (const bl of a.buildings) {
    const onRoad =
      bl.x < 88 + 1 ||
      bl.y < 88 + 1 ||
      bl.x + bl.w > a.worldSize + 88 - 1 ||
      bl.y + bl.h > a.worldSize + 88 - 1;
    assert.equal(onRoad, false, 'building overlaps the outer ring');
    assert.ok(bl.x >= 88 + 20, 'building starts inside the sidewalk');
  }
  assert.equal(a.districts.length, 9);
});

test('city: every sampled road point sits on asphalt', async () => {
  const { randomRoadPoint, isOnRoad } = await import('../dist/sim.mjs');
  const city = buildCity(1234);
  const rng = new Rng(77);
  for (let i = 0; i < 80; i++) {
    const p = randomRoadPoint(rng, city);
    assert.ok(isOnRoad(city, p), `point ${p.x},${p.y} is not on a road`);
  }
});

test('vehicle accelerates, brakes and reverses', () => {
  const v = car();
  for (let i = 0; i < 600; i++) v.step(1 / 60, { ...NO, throttle: 1 });
  assert.ok(v.speed > 320, `expected speed, got ${v.speed}`);
  assert.ok(v.pos.x > 2000);
  assert.ok(Math.abs(v.pos.y) < 1);

  const speedBefore = v.speed;
  for (let i = 0; i < 60; i++) v.step(1 / 60, { ...NO, throttle: -1 });
  assert.ok(v.speed < speedBefore * 0.5, `brakes should bite (${v.speed} of ${speedBefore})`);

  const forwardX = v.pos.x;
  for (let i = 0; i < 240; i++) v.step(1 / 60, { ...NO, throttle: -1 });
  assert.ok(v.forwardSpeed < -20, 'should reverse');
  assert.ok(v.pos.x < forwardX, 'reverse moves backwards');
});

test('steering rotates the car, handbrake makes it slide', () => {
  const v = car();
  for (let i = 0; i < 180; i++) v.step(1 / 60, { ...NO, throttle: 1 });
  const h0 = v.heading;
  for (let i = 0; i < 30; i++) v.step(1 / 60, { ...NO, throttle: 0.6, steer: 1 });
  assert.ok(v.heading > h0 + 0.4, 'heading should change');

  const v2 = car();
  for (let i = 0; i < 180; i++) v2.step(1 / 60, { ...NO, throttle: 1 });
  for (let i = 0; i < 30; i++) v2.step(1 / 60, { throttle: 0.9, steer: 1, handbrake: true, boost: false });
  assert.ok(Math.abs(v2.lateralSpeed) > Math.abs(v.lateralSpeed), 'handbrake should produce slip');
});

test('a wall stops the car instead of letting it through', () => {
  const city = buildCity(1234);
  const index = new StaticIndex(city);
  const b = city.buildings[0];
  const v = new Vehicle(specByKey('stallion'), { x: b.x - 120, y: b.y + b.h / 2 }, 0);
  for (let i = 0; i < 300; i++) v.step(1 / 60, { ...NO, throttle: 1 }, index);
  assert.ok(v.pos.x < b.x + 2, `car tunnelled into the building at ${v.pos.x} vs ${b.x}`);
  assert.ok(v.health < v.maxHealth, 'impact should hurt');
});

test('damage has a mercy window and wrecking is terminal', () => {
  const v = car();
  const first = v.takeDamage(10);
  assert.equal(first, 10);
  assert.equal(v.takeDamage(10), 0, 'invulnerable right after a hit');
  v.invuln = 0;
  v.takeDamage(1000);
  assert.equal(v.wrecked, true);
  assert.equal(v.health, 0);
  v.repair();
  assert.equal(v.wrecked, false);
  assert.equal(v.health, v.maxHealth);
});

test('car vs car collision is mass weighted and mutual', () => {
  const a = new Vehicle(specByKey('stallion'), { x: 0, y: 0 }, 0);
  const b = new Vehicle(specByKey('bruiser'), { x: 24, y: 0 }, Math.PI);
  a.vel.x = 300;
  b.vel.x = -100;
  const impact = collideVehicles(a, b);
  assert.ok(impact > 300, 'relative speed should register');
  assert.ok(a.vel.x < 300 && b.vel.x > -100, 'both should be pushed apart');
  assert.ok(a.pos.x < 0, 'lighter car pushed further');
  assert.ok(b.pos.x > 24);
});

test('traffic follows lanes, peds stay near their block', () => {
  const city = buildCity(31);
  const rng = new Rng(31);
  const traffic = createTraffic(rng, city, 24);
  const player = car();
  for (let i = 0; i < 600; i++) traffic.update(1 / 60, player);
  for (const a of traffic.agents) {
    assert.ok(Number.isFinite(a.v.pos.x) && Number.isFinite(a.v.pos.y));
    assert.ok(a.speed >= 0);
    const distToGridX = Math.abs(a.v.pos.x - Math.round(a.v.pos.x / city.spacing) * city.spacing);
    const distToGridY = Math.abs(a.v.pos.y - Math.round(a.v.pos.y / city.spacing) * city.spacing);
    assert.ok(Math.min(distToGridX, distToGridY) < city.half + 4, `traffic left the road at ${a.v.pos.x},${a.v.pos.y}`);
  }
  const peds = createPeds(new Rng(32), city, 40);
  assert.equal(peds.length, 40);
  assert.ok(peds.every((p) => p.ring.w > 0 && p.ring.h > 0));
});

test('missions: reach, courier, checkpoints complete when you arrive', () => {
  const city = buildCity(99);
  let cash = 0;
  let heat = 0;
  const events = [];
  const ctx = {
    player: car(),
    city,
    heat,
    setHeat: (h) => {
      heat = h;
    },
    spawnTarget: () => ({ x: 500, y: 500 }),
    emit: (e) => events.push(e),
    addCash: (n) => {
      cash += n;
    },
    rng: new Rng(1),
  };
  const runner = new MissionRunner();
  runner.start({ kind: 'reach', title: 'T', brief: '', reward: 100, timeLimit: 30, heat: 0 }, ctx);
  ctx.player.place({ x: 500, y: 500 }, 0);
  runner.update(1 / 60, ctx);
  assert.equal(runner.current.phase, 'done');
  assert.equal(cash, 100);

  // courier needs pickup then delivery
  cash = 0;
  const r2 = new MissionRunner();
  r2.start({ kind: 'courier', title: 'C', brief: '', reward: 200, timeLimit: 30, heat: 2 }, ctx);
  assert.equal(heat, 2);
  ctx.player.place({ x: 500, y: 500 }, 0);
  r2.update(1 / 60, ctx);
  assert.equal(r2.current.phase, 'carry');
  ctx.player.place({ x: 500, y: 500 }, 0);
  r2.update(1 / 60, ctx);
  assert.equal(r2.current.phase, 'done');
  assert.equal(cash, 200);

  // checkpoints count down
  cash = 0;
  const r3 = new MissionRunner();
  r3.start({ kind: 'checkpoints', title: 'K', brief: '', reward: 300, timeLimit: 40, heat: 3, checkpoints: 3 }, ctx);
  ctx.player.place({ x: 500, y: 500 }, 0);
  r3.update(1 / 60, ctx);
  assert.equal(r3.current.checkpointsLeft, 2);
  ctx.player.place({ x: 500, y: 500 }, 0);
  r3.update(1 / 60, ctx);
  ctx.player.place({ x: 500, y: 500 }, 0);
  r3.update(1 / 60, ctx);
  assert.equal(r3.current.phase, 'done');
  assert.equal(cash, 300);
});

test('missions fail on time and on a wreck', () => {
  const ctx = {
    player: car(),
    city: buildCity(5),
    heat: 0,
    setHeat: () => {},
    spawnTarget: () => ({ x: 900, y: 900 }),
    emit: () => {},
    addCash: () => {},
    rng: new Rng(1),
  };
  const runner = new MissionRunner();
  runner.start({ kind: 'reach', title: 'T', brief: '', reward: 1, timeLimit: 1, heat: 0 }, ctx);
  for (let i = 0; i < 70; i++) runner.update(1 / 60, ctx);
  assert.equal(runner.current.phase, 'failed');
  assert.equal(runner.current.failReason, 'OUT OF TIME');

  const r2 = new MissionRunner();
  ctx.player = car();
  r2.start({ kind: 'reach', title: 'T', brief: '', reward: 1, timeLimit: 10, heat: 0 }, ctx);
  ctx.player.wreck();
  r2.update(1 / 60, ctx);
  assert.equal(r2.current.phase, 'failed');
  assert.equal(r2.current.failReason, 'WRECKED');
});

test('run plan scales with skill and stays inside balance bounds', () => {
  const low = buildRunPlan(new Rng(1), 0);
  const high = buildRunPlan(new Rng(1), 1);
  assert.equal(low.length, 4);
  assert.ok(high[0].reward > low[0].reward);
  for (const m of [...low, ...high]) {
    assert.ok(m.timeLimit >= 40 && m.timeLimit <= 90, `time limit out of range: ${m.timeLimit}`);
    assert.ok(m.heat >= 0 && m.heat <= 5);
  }
});

test('director: heat raises pressure, a wreck calms it down', () => {
  const d = new Director(3);
  const base = { time: 30, heat: 0, speed: 100, drifting: false, health: 100, maxHealth: 100, missionKind: null, missionTimeLeft: 0, cops: 0, nearestCop: 9999, crashes: 0, nearMisses: 0, raining: 0, playerSkill: 0.5 };
  for (let i = 0; i < 300; i++) d.update(1 / 60, base);
  const calm = d.pressure;
  for (let i = 0; i < 300; i++) d.update(1 / 60, { ...base, heat: 4, missionKind: 'survive', cops: 4, nearestCop: 300 });
  const hot = d.pressure;
  assert.ok(hot > calm, `pressure should rise: ${calm} -> ${hot}`);
  assert.ok(hot <= 1 && hot >= 0);

  for (let i = 0; i < 400; i++) d.update(1 / 60, { ...base, heat: 0, health: 10, crashes: 9 });
  assert.ok(d.pressure < hot);
  const out = d.update(1 / 60, { ...base, heat: 0 });
  assert.equal(out.policeBudget, 0);
  assert.ok(out.trafficTarget > 20 && out.trafficTarget < 130);
});

test('persona engine fills slots, varies lines and is deterministic', () => {
  const ctxFor = (kind) => ({
    kind,
    street: 'Ocean Drive',
    district: 'MARINA',
    speed: 300,
    cash: 4200,
    heat: 3,
    carName: 'VELOCE GT',
    missionTitle: 'THE COURIER',
    value: 2400,
  });
  const a = new PersonaEngine(5);
  const b = new PersonaEngine(5);
  const lines = [];
  for (let i = 0; i < 40; i++) {
    const line = a.line(ctxFor(i % 2 ? 'crash' : 'drift'));
    const twin = b.line(ctxFor(i % 2 ? 'crash' : 'drift'));
    assert.equal(line.text, twin.text, 'seeded engines agree');
    assert.ok(line.text.length > 10);
    assert.ok(!line.text.includes('{'), `unfilled slot: ${line.text}`);
    assert.ok(['MOTH', 'VOLT', 'DISPATCH', 'MARISOL', 'TITO'].includes(line.speaker));
    lines.push(line.text);
  }
  const unique = new Set(lines);
  assert.ok(unique.size >= 8, `too repetitive: ${unique.size} unique lines`);
  // no immediate repeats
  for (let i = 1; i < lines.length; i++) assert.notEqual(lines[i], lines[i - 1]);
});

test('llm client fails closed and parses a compatible response', async () => {
  assert.equal(await llmLine({ ...DEFAULT_LLM, enabled: false }, 'x'), null);
  assert.equal(await llmLine({ ...DEFAULT_LLM, enabled: true, apiKey: '' }, 'x'), null);

  const realFetch = globalThis.fetch;
  let seen = null;
  globalThis.fetch = async (url, init) => {
    seen = { url, body: JSON.parse(init.body), headers: init.headers };
    return { ok: true, json: async () => ({ choices: [{ message: { content: '  "Nice angle on Ocean Drive."  ' } }] }) };
  };
  const line = await llmLine(
    { enabled: true, endpoint: 'https://example.com/v1/', model: 'm', apiKey: 'sk-test', timeoutMs: 2000 },
    'kind=drift'
  );
  assert.equal(line, 'Nice angle on Ocean Drive.');
  assert.equal(seen.url, 'https://example.com/v1/chat/completions');
  assert.equal(seen.body.model, 'm');
  assert.equal(seen.headers.Authorization, 'Bearer sk-test');

  globalThis.fetch = async () => ({ ok: false, json: async () => ({}) });
  assert.equal(await llmLine({ enabled: true, endpoint: 'https://example.com/v1', model: 'm', apiKey: 'k', timeoutMs: 500 }, 'x'), null);
  globalThis.fetch = async () => {
    throw new Error('offline');
  };
  assert.equal(await llmLine({ enabled: true, endpoint: 'https://example.com/v1', model: 'm', apiKey: 'k', timeoutMs: 500 }, 'x'), null);
  globalThis.fetch = realFetch;
});

test('progress: ranks and storage without localStorage', () => {
  assert.equal(rankFor(0, 0), 'D');
  assert.equal(rankFor(20000, 0), 'B');
  assert.equal(rankFor(40000, 4000), 'S');
  const s = loadSave();
  assert.equal(s.bestScore, 0);
  assert.equal(s.selectedCar, 'stallion');
  writeSave(s);
});

test('world determinism: same seed and inputs give the same night', () => {
  const run = () => {
    const w = new World(4242, 'stallion', 'run');
    for (let i = 0; i < 900; i++) {
      w.update(1 / 60, { throttle: i % 200 < 150 ? 1 : 0.2, steer: Math.sin(i / 90) * 0.7, handbrake: i % 300 > 280, boost: false });
    }
    return w.snapshot();
  };
  const a = run();
  const b = run();
  assert.equal(a.player.x, b.player.x);
  assert.equal(a.player.y, b.player.y);
  assert.equal(a.heat, b.heat);
  assert.equal(a.score, b.score);
  assert.equal(a.traffic, b.traffic);
});

test('world: free roam has no clock and repairs a wreck', () => {
  const w = new World(11, 'stallion', 'free');
  assert.equal(w.missions.current, null);
  w.player.wreck();
  for (let i = 0; i < 300; i++) w.update(1 / 60, NO);
  assert.equal(w.player.wrecked, false, 'free roam should recover');
  assert.equal(w.state, 'playing');
});

test('world: heat brings police, then they lose you and it cools', () => {
  const w = new World(2222, 'stallion', 'free');
  w.setHeat(3);
  for (let i = 0; i < 180; i++) w.update(1 / 60, NO);
  assert.ok(w.cops.length > 0, 'police should respond to heat');
  // teleport far away and cut line of sight for long enough
  w.player.place({ x: 100, y: 100 }, 0);
  for (let i = 0; i < 60 * 20; i++) {
    w.player.place({ x: 200, y: 200 }, 0);
    for (const c of w.cops) c.v.pos = { x: 5000, y: 5000 };
    w.update(1 / 60, NO);
  }
  assert.ok(w.heat < 3, `heat should fall, still ${w.heat}`);
});
