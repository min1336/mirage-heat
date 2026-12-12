var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

// src/core/rng.ts
var Rng = class _Rng {
  constructor(seed) {
    __publicField(this, "s");
    this.s = seed >>> 0 || 2654435769;
  }
  /** float in [0, 1) */
  next() {
    this.s = this.s + 1831565813 >>> 0;
    let t = this.s;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }
  range(min, max) {
    return min + this.next() * (max - min);
  }
  int(min, max) {
    return Math.floor(this.range(min, max + 1));
  }
  chance(p) {
    return this.next() < p;
  }
  pick(items) {
    return items[Math.floor(this.next() * items.length) % items.length];
  }
  /** weighted pick; weights must be non-negative */
  weighted(items, weight) {
    let total = 0;
    for (const it of items) total += Math.max(0, weight(it));
    if (total <= 0) return this.pick(items);
    let r = this.next() * total;
    for (const it of items) {
      r -= Math.max(0, weight(it));
      if (r <= 0) return it;
    }
    return items[items.length - 1];
  }
  shuffle(items) {
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      const tmp = items[i];
      items[i] = items[j];
      items[j] = tmp;
    }
    return items;
  }
  fork(salt) {
    return new _Rng((this.s ^ Math.imul(salt + 1, 2246822507)) >>> 0);
  }
};
function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// src/core/math.ts
var math_exports = {};
__export(math_exports, {
  TAU: () => TAU,
  aabbContains: () => aabbContains,
  add: () => add,
  angleDiff: () => angleDiff,
  angleOf: () => angleOf,
  circleAabb: () => circleAabb,
  clamp: () => clamp,
  clamp01: () => clamp01,
  closestOnAabb: () => closestOnAabb,
  damp: () => damp,
  deg: () => deg,
  dist: () => dist,
  dist2: () => dist2,
  dot: () => dot,
  fromAngle: () => fromAngle,
  hash1: () => hash1,
  len: () => len,
  lerp: () => lerp,
  lerpAngle: () => lerpAngle,
  norm: () => norm,
  rad: () => rad,
  scale: () => scale,
  segmentAabb: () => segmentAabb,
  smoothstep: () => smoothstep,
  sub: () => sub,
  turnToward: () => turnToward,
  v2: () => v2
});
var TAU = Math.PI * 2;
var clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
var clamp01 = (v) => v < 0 ? 0 : v > 1 ? 1 : v;
var lerp = (a, b, t) => a + (b - a) * t;
var damp = (a, b, rate, dt) => b + (a - b) * Math.exp(-rate * dt);
var smoothstep = (t) => {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
};
var v2 = (x = 0, y = 0) => ({ x, y });
var add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
var sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
var scale = (a, s) => ({ x: a.x * s, y: a.y * s });
var dot = (a, b) => a.x * b.x + a.y * b.y;
var len = (a) => Math.hypot(a.x, a.y);
var dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
var dist2 = (a, b) => {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
};
var norm = (a) => {
  const l = Math.hypot(a.x, a.y) || 1;
  return { x: a.x / l, y: a.y / l };
};
var fromAngle = (a) => ({ x: Math.cos(a), y: Math.sin(a) });
var angleOf = (v) => Math.atan2(v.y, v.x);
function angleDiff(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d <= -Math.PI) d += TAU;
  return d;
}
var lerpAngle = (a, b, t) => a + angleDiff(a, b) * clamp01(t);
var turnToward = (a, b, maxStep) => {
  const d = angleDiff(a, b);
  return a + clamp(d, -maxStep, maxStep);
};
function aabbContains(r, p) {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}
function closestOnAabb(r, p) {
  return {
    x: clamp(p.x, r.x, r.x + r.w),
    y: clamp(p.y, r.y, r.y + r.h)
  };
}
function circleAabb(p, radius, r) {
  const cx = clamp(p.x, r.x, r.x + r.w);
  const cy = clamp(p.y, r.y, r.y + r.h);
  let dx = p.x - cx;
  let dy = p.y - cy;
  let d2 = dx * dx + dy * dy;
  if (d2 > radius * radius) return { hit: false, x: p.x, y: p.y, nx: 0, ny: 0, depth: 0 };
  if (d2 > 1e-9) {
    const d = Math.sqrt(d2);
    const depth = radius - d;
    return { hit: true, x: p.x + dx / d * depth, y: p.y + dy / d * depth, nx: dx / d, ny: dy / d, depth };
  }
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
function segmentAabb(a, b, r) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let tmin = 0;
  let tmax = 1;
  for (const axis of [0, 1]) {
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
function hash1(n) {
  let x = Math.imul(n ^ 668265261, 374761393);
  x ^= x >>> 15;
  x = Math.imul(x, 625341585);
  x ^= x >>> 13;
  return (x >>> 0) / 2147483648 - 1;
}
var deg = (rad2) => rad2 * 180 / Math.PI;
var rad = (d) => d * Math.PI / 180;

// src/world/city.ts
var STREETS_NS = [
  "Ocean Drive",
  "Collins Ave",
  "Washington Ave",
  "Meridian Ave",
  "Bayshore Dr",
  "Calle Ocho",
  "Flagler St",
  "Brickell Ave",
  "Alton Rd",
  "Venetian Way",
  "Harbor Blvd"
];
var STREETS_EW = [
  "Sunset Blvd",
  "Neon Row",
  "Fifth St",
  "Espanola Way",
  "Lincoln Rd",
  "Dade Blvd",
  "Palm Court",
  "Biscayne Blvd",
  "Coral Way",
  "Dock St",
  "Shoreline Dr"
];
var DISTRICT_NAMES = [
  ["PALM HEIGHTS", "THE STRIP", "MARINA"],
  ["LITTLE HAVANA", "DOWNTOWN", "DOCKS"],
  ["SUNSET PARK", "INDUSTRIAL", "BEACON BEACH"]
];
var CITY_GRID = 10;
var CITY_SPACING = 560;
var CITY_ROAD = 176;
function buildCity(seed = 1337) {
  const rng = new Rng(seed);
  const grid = CITY_GRID;
  const spacing = CITY_SPACING;
  const roadWidth = CITY_ROAD;
  const half = roadWidth / 2;
  const worldSize = grid * spacing;
  const sidewalk = 26;
  const shoreX = worldSize + 40;
  const blocks = [];
  const buildings = [];
  const props = [];
  const districts = [];
  for (let dj = 0; dj < 3; dj++) {
    for (let di = 0; di < 3; di++) {
      districts.push({
        name: DISTRICT_NAMES[dj][di],
        i0: di * (grid / 3),
        j0: dj * (grid / 3),
        i1: (di + 1) * (grid / 3) - 1,
        j1: (dj + 1) * (grid / 3) - 1
      });
    }
  }
  for (let j = 0; j < grid; j++) {
    for (let i = 0; i < grid; i++) {
      const bx = i * spacing + half + sidewalk;
      const by = j * spacing + half + sidewalk;
      const bw = spacing - roadWidth - sidewalk * 2;
      const bh = spacing - roadWidth - sidewalk * 2;
      const block = {
        i,
        j,
        x: bx,
        y: by,
        w: bw,
        h: bh,
        kind: pickKind(rng, i, j),
        buildings: [],
        props: []
      };
      blocks.push(block);
      for (const [lx, ly] of [
        [bx - 12, by + bh * 0.25],
        [bx - 12, by + bh * 0.75],
        [bx + bw + 12, by + bh * 0.25],
        [bx + bw + 12, by + bh * 0.75],
        [bx + bw * 0.25, by - 12],
        [bx + bw * 0.75, by - 12],
        [bx + bw * 0.25, by + bh + 12],
        [bx + bw * 0.75, by + bh + 12]
      ]) {
        block.props.push({ kind: "lamp", x: lx, y: ly, seed: rng.int(0, 9999) });
      }
      if (block.kind === "park") {
        const trees = rng.int(7, 12);
        for (let k = 0; k < trees; k++) {
          block.props.push({
            kind: rng.chance(0.3) ? "palm" : "tree",
            x: bx + rng.range(bw * 0.1, bw * 0.9),
            y: by + rng.range(bh * 0.1, bh * 0.9),
            seed: rng.int(0, 9999)
          });
        }
      } else if (block.kind === "plaza") {
        for (let k = 0; k < 4; k++) {
          block.props.push({
            kind: "palm",
            x: bx + (k % 2 === 0 ? bw * 0.16 : bw * 0.84),
            y: by + (k < 2 ? bh * 0.16 : bh * 0.84),
            seed: rng.int(0, 9999)
          });
        }
      } else {
        const lots = splitLot(rng, { x: bx, y: by, w: bw, h: bh }, block.kind === "towers" ? 4 : 4);
        for (const lot of lots) {
          const gap = block.kind === "lot" ? rng.range(14, 26) : 0;
          const height = block.kind === "towers" ? rng.range(120, 235) : block.kind === "lowrise" ? rng.range(38, 115) : rng.range(18, 42);
          const b = {
            x: lot.x,
            y: lot.y,
            w: lot.w,
            h: lot.h,
            height,
            hue: rng.chance(0.65) ? rng.int(206, 228) : rng.pick([258, 286, 320, 336, 24]),
            seed: rng.int(0, 1e9),
            signHue: rng.chance(block.kind === "towers" ? 0.75 : 0.4) ? rng.pick([185, 300, 330, 25, 160, 265]) : -1,
            block: blocks.length - 1
          };
          block.buildings.push(b);
          buildings.push(b);
          void gap;
        }
      }
    }
  }
  for (let j = 0; j < grid; j++) {
    const y = j * spacing + spacing / 2;
    props.push({ kind: "palm", x: worldSize + 26, y: y - 40, seed: j * 7 + 1 });
    props.push({ kind: "palm", x: worldSize + 66, y: y + 40, seed: j * 7 + 2 });
  }
  for (const b of blocks) for (const p of b.props) props.push(p);
  return {
    grid,
    spacing,
    roadWidth,
    half,
    worldSize,
    blocks,
    buildings,
    props,
    districts,
    shoreX
  };
}
function pickKind(rng, i, j) {
  const roll = rng.next();
  const downtown = i >= 3 && i <= 5 && j >= 3 && j <= 6;
  const water = i >= 8;
  if (downtown) return roll < 0.82 ? "towers" : "plaza";
  if (water) return roll < 0.45 ? "lowrise" : roll < 0.65 ? "lot" : roll < 0.85 ? "park" : "plaza";
  if (roll < 0.34) return "lowrise";
  if (roll < 0.56) return "towers";
  if (roll < 0.7) return "park";
  if (roll < 0.84) return "lot";
  return "plaza";
}
function splitLot(rng, lot, maxPieces) {
  let pieces = [{ ...lot }];
  const target = rng.int(1, maxPieces);
  let guard = 0;
  while (pieces.length < target && guard++ < 8) {
    pieces.sort((a, b) => b.w * b.h - a.w * a.h);
    const p = pieces.shift();
    if (!p) break;
    const vertical = p.w >= p.h ? rng.chance(0.8) : rng.chance(0.2);
    const cut = rng.range(0.38, 0.62);
    if (vertical && p.w > 90) {
      const w1 = p.w * cut - 7;
      const w2 = p.w * (1 - cut) - 7;
      pieces.push({ x: p.x, y: p.y, w: Math.max(40, w1), h: p.h });
      pieces.push({ x: p.x + p.w * cut + 7, y: p.y, w: Math.max(40, w2), h: p.h });
    } else if (!vertical && p.h > 90) {
      const h1 = p.h * cut - 7;
      const h2 = p.h * (1 - cut) - 7;
      pieces.push({ x: p.x, y: p.y, w: p.w, h: Math.max(40, h1) });
      pieces.push({ x: p.x, y: p.y + p.h * cut + 7, w: p.w, h: Math.max(40, h2) });
    } else {
      pieces.push(p);
      break;
    }
  }
  return pieces;
}
function nodePos(city, i, j) {
  return { x: clamp(i, 0, city.grid) * city.spacing, y: clamp(j, 0, city.grid) * city.spacing };
}
function blockAt(city, p) {
  const i = Math.floor(p.x / city.spacing);
  const j = Math.floor(p.y / city.spacing);
  if (i < 0 || j < 0 || i >= city.grid || j >= city.grid) return null;
  return city.blocks[j * city.grid + i];
}
function districtAt(city, p) {
  const i = clamp(Math.floor(p.x / city.spacing), 0, city.grid - 1);
  const j = clamp(Math.floor(p.y / city.spacing), 0, city.grid - 1);
  const di = Math.floor(i / (city.grid / 3));
  const dj = Math.floor(j / (city.grid / 3));
  return city.districts[dj * 3 + di];
}
function streetName(city, p) {
  const ni = Math.round(p.x / city.spacing);
  const nj = Math.round(p.y / city.spacing);
  const ddx = Math.abs(p.x - ni * city.spacing);
  const ddy = Math.abs(p.y - nj * city.spacing);
  if (ddx < ddy) return STREETS_NS[clamp(ni, 0, STREETS_NS.length - 1)];
  return STREETS_EW[clamp(nj, 0, STREETS_EW.length - 1)];
}
function isOnRoad(city, p) {
  const dx = Math.abs(p.x - Math.round(p.x / city.spacing) * city.spacing);
  const dy = Math.abs(p.y - Math.round(p.y / city.spacing) * city.spacing);
  return dx <= city.half || dy <= city.half || p.x > city.worldSize + 10;
}
function randomRoadPoint(rng, city, awayFrom, minDist = 0) {
  for (let tries = 0; tries < 40; tries++) {
    const horizontal = rng.chance(0.5);
    const lane = rng.pick([-22, 22, -66, 66]);
    if (horizontal) {
      const j = rng.int(0, city.grid);
      const x = rng.range(city.half + 40, city.worldSize - city.half - 40);
      const p2 = { x, y: j * city.spacing + lane };
      if (!awayFrom || dist(p2, awayFrom) > minDist) return p2;
    } else {
      const i = rng.int(0, city.grid);
      const y = rng.range(city.half + 40, city.worldSize - city.half - 40);
      const p2 = { x: i * city.spacing + lane, y };
      if (!awayFrom || dist(p2, awayFrom) > minDist) return p2;
    }
  }
  const p = { x: city.spacing * 5, y: city.spacing * 5 + 22 };
  return p;
}
function snapToRoad(city, p) {
  const ni = Math.round(p.x / city.spacing);
  const nj = Math.round(p.y / city.spacing);
  const dx = p.x - ni * city.spacing;
  const dy = p.y - nj * city.spacing;
  if (Math.abs(dx) < Math.abs(dy)) return { x: ni * city.spacing + 22, y: p.y };
  return { x: p.x, y: nj * city.spacing + 22 };
}
var PALM_ANGLE = rad(18);

// src/world/collision.ts
var StaticIndex = class {
  constructor(city, cell = 220) {
    __publicField(this, "cell");
    __publicField(this, "map", /* @__PURE__ */ new Map());
    __publicField(this, "boxes");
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
  key(i, j) {
    return i + 4096 << 13 | j + 4096;
  }
  /** indices of boxes touching the circle (broad phase) */
  near(p, r, out = []) {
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
  resolve(p, radius) {
    const idx = this.near(p, radius);
    let hit = null;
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
  blocked(a, b, inflate = 0) {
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
        if (x > box.x - inflate && x < box.x + box.w + inflate && y > box.y - inflate && y < box.y + box.h + inflate)
          return true;
      }
    }
    return false;
  }
  /** first blocking hit distance along a ray, or Infinity */
  raycast(a, dir, maxLen) {
    const b = { x: a.x + dir.x * maxLen, y: a.y + dir.y * maxLen };
    let best = Infinity;
    const idx = this.near({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, maxLen / 2 + 40);
    for (const bi of idx) {
      const t = segmentAabb(a, b, this.boxes[bi]);
      if (t !== null && t * maxLen < best) best = t * maxLen;
    }
    return best;
  }
};

// src/game/vehicle.ts
var CAR_SPECS = [
  {
    key: "stallion",
    name: "VELOCE GT",
    blurb: "Balanced. Forgiving. The courier everybody trusts.",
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
    body: "#e6e9f2",
    accent: "#22d3ee",
    neon: "#22d3ee"
  },
  {
    key: "bruiser",
    name: "BRUISER V8",
    blurb: "Heavy muscle. Shrugs off PITs, hates corners.",
    accel: 152,
    vmax: 500,
    reverseMax: 140,
    brake: 250,
    grip: 6.6,
    driftGrip: 1.7,
    steerRate: 2,
    length: 52,
    width: 26,
    mass: 1.95,
    hull: 145,
    body: "#f0b03a",
    accent: "#f97316",
    neon: "#f59e0b"
  },
  {
    key: "wraith",
    name: "WRAITH X",
    blurb: "Prototype electric. Nobody is supposed to have this.",
    accel: 162,
    vmax: 570,
    reverseMax: 150,
    brake: 280,
    grip: 9,
    driftGrip: 2.4,
    steerRate: 2.45,
    length: 44,
    width: 23,
    mass: 1.5,
    hull: 90,
    body: "#1b1f2e",
    accent: "#c084fc",
    neon: "#a855f7"
  }
];
function specByKey(key) {
  return CAR_SPECS.find((c) => c.key === key) ?? CAR_SPECS[0];
}
var Vehicle = class {
  constructor(spec, pos, heading = 0) {
    __publicField(this, "spec");
    __publicField(this, "pos");
    __publicField(this, "vel");
    __publicField(this, "heading");
    /** cosmetic steering angle for the wheels */
    __publicField(this, "steerVis", 0);
    __publicField(this, "spin", 0);
    __publicField(this, "health");
    __publicField(this, "maxHealth");
    __publicField(this, "nitro", 0.55);
    __publicField(this, "boosting", false);
    __publicField(this, "drifting", false);
    __publicField(this, "driftPower", 0);
    __publicField(this, "speed", 0);
    __publicField(this, "forwardSpeed", 0);
    __publicField(this, "lateralSpeed", 0);
    __publicField(this, "wrecked", false);
    __publicField(this, "wreckTimer", 0);
    /** time since the last hard impact, for AI stun */
    __publicField(this, "stunned", 0);
    __publicField(this, "onRoad", true);
    __publicField(this, "offRoadDrag", 1);
    __publicField(this, "lastCollision", null);
    /** brief mercy window after a hit, so a pile-up cannot delete a car */
    __publicField(this, "invuln", 0);
    this.spec = spec;
    this.pos = { ...pos };
    this.heading = heading;
    this.vel = { x: 0, y: 0 };
    this.maxHealth = spec.hull;
    this.health = spec.hull;
  }
  get forward() {
    return fromAngle(this.heading);
  }
  get right() {
    return { x: -Math.sin(this.heading), y: Math.cos(this.heading) };
  }
  get radius() {
    return this.spec.width * 0.56;
  }
  /** front and rear collision circles */
  axles() {
    const f = this.forward;
    const d = this.spec.length * 0.27;
    return [
      { x: this.pos.x + f.x * d, y: this.pos.y + f.y * d },
      { x: this.pos.x - f.x * d, y: this.pos.y - f.y * d }
    ];
  }
  takeDamage(n) {
    if (this.invuln > 0 || this.wrecked || n <= 0) return 0;
    const before = this.health;
    this.health = Math.max(0, this.health - n);
    this.invuln = 0.55;
    if (this.health <= 0) this.wreck();
    return before - this.health;
  }
  step(dt, input, index) {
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
    const speedAbs = Math.abs(this.forwardSpeed);
    const speedSteer = clamp(speedAbs / 120, 0, 1) / (1 + speedAbs / 2600);
    const driftSteer = input.handbrake && speedAbs > 90 ? 1.3 : 1;
    const yaw = steer * spec.steerRate * speedSteer * driftSteer * (this.forwardSpeed < -4 ? -1 : 1);
    this.spin *= Math.exp(-3.2 * dt);
    this.heading += (yaw + this.spin) * dt;
    this.steerVis += (steer - this.steerVis) * Math.min(1, dt * 14);
    const f = this.forward;
    const r = this.right;
    let fs = dot(this.vel, f);
    let ls = dot(this.vel, r);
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
      this.nitro = Math.max(0, this.nitro - 0.3 * dt);
    } else {
      this.nitro = Math.min(1, this.nitro + 0.035 * dt);
    }
    if (input.handbrake) fs -= fs * 0.55 * dt;
    fs *= Math.exp(-0.05 * dt);
    fs -= Math.sign(fs) * 3e-5 * fs * fs * dt;
    const grip = input.handbrake ? spec.driftGrip : spec.grip;
    ls *= Math.exp(-grip * dt);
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
  collideStatic(index) {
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
          if (impact > 70) {
            const scrub = Math.max(0.7, 1 - impact / 1600);
            this.vel.x *= scrub;
            this.vel.y *= scrub;
          }
          this.spin += (res.hit.nx * this.forward.y - res.hit.ny * this.forward.x) * impact * 16e-4;
          const damage = Math.max(0, Math.min(16, (impact - 120) * 0.055));
          if (damage > 0.4) this.takeDamage(damage);
          this.lastCollision = { impact, nx: res.hit.nx, ny: res.hit.ny, x: axle.x, y: axle.y };
          this.stunned = Math.max(this.stunned, Math.min(0.35, impact / 900));
        }
      }
    }
  }
  wreck() {
    if (this.wrecked) return;
    this.wrecked = true;
    this.health = 0;
    this.spin = (this.pos.x * 0.37 + this.pos.y * 0.11) % 6 - 3;
    this.nitro = 0;
  }
  repair() {
    this.wrecked = false;
    this.wreckTimer = 0;
    this.health = this.maxHealth;
  }
  /** Place the car, killing momentum. */
  place(pos, heading) {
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
  get pointAhead() {
    const f = this.forward;
    return { x: this.pos.x + f.x * this.spec.length * 0.5, y: this.pos.y + f.y * this.spec.length * 0.5 };
  }
  distanceTo(p) {
    return dist(this.pos, p);
  }
};
function collideVehicles(a, b) {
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
  const j = -(1 + e) * vn / (1 / ma + 1 / mb);
  a.vel.x -= j / ma * nx;
  a.vel.y -= j / ma * ny;
  b.vel.x += j / mb * nx;
  b.vel.y += j / mb * ny;
  const impact = -vn;
  const dmg = Math.max(0, Math.min(14, (impact - 110) * 0.055));
  if (dmg > 0.5) {
    a.takeDamage(dmg * (mb / ma));
    b.takeDamage(dmg * (ma / mb));
    a.stunned = Math.max(a.stunned, Math.min(0.4, impact / 700));
    b.stunned = Math.max(b.stunned, Math.min(0.4, impact / 700));
  }
  a.spin += (ny * a.forward.x - nx * a.forward.y) * impact * 1e-3;
  b.spin -= (ny * b.forward.x - nx * b.forward.y) * impact * 1e-3;
  return impact;
}
function steerToward(v, target, aggression = 1) {
  const to = norm({ x: target.x - v.pos.x, y: target.y - v.pos.y });
  const f = v.forward;
  const cross = f.x * to.y - f.y * to.x;
  const dotp = f.x * to.x + f.y * to.y;
  const angle = Math.atan2(cross, dotp);
  return clamp(angle * 2.4 * aggression, -1, 1);
}

// src/world/traffic.ts
function sampleCorner(n, din, dout, off, r) {
  const rd = { x: -din.y, y: din.x };
  const ro = { x: -dout.y, y: dout.x };
  const p0 = { x: n.x - din.x * r + rd.x * off, y: n.y - din.y * r + rd.y * off };
  const p2 = { x: n.x + dout.x * r + ro.x * off, y: n.y + dout.y * r + ro.y * off };
  const c = { x: n.x + rd.x * off + ro.x * off, y: n.y + rd.y * off + ro.y * off };
  const pts = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    const a = (1 - t) * (1 - t);
    const b = 2 * (1 - t) * t;
    const d = t * t;
    pts.push({ x: a * p0.x + b * c.x + d * p2.x, y: a * p0.y + b * c.y + d * p2.y });
  }
  return pts;
}
function linePoints(a, b, step = 96) {
  const d = norm(sub(b, a));
  const l = dist(a, b);
  const n = Math.max(1, Math.ceil(l / step));
  const out = [];
  for (let i = 1; i <= n; i++) {
    out.push({ x: a.x + d.x * l * (i / n), y: a.y + d.y * l * (i / n) });
  }
  return out;
}
var TRAFFIC_COLORS = [
  "#c8ccd8",
  "#8f96a8",
  "#2b3145",
  "#7a1f2b",
  "#1f4d6b",
  "#d8c37a",
  "#3f6b4a",
  "#5a3f6b"
];
var TrafficAgent = class {
  constructor(v, trans, laneOff, cruise, kind) {
    __publicField(this, "v");
    __publicField(this, "laneOff");
    __publicField(this, "trans");
    __publicField(this, "segT", 0);
    __publicField(this, "cruise");
    __publicField(this, "targetSpeed");
    __publicField(this, "speed", 0);
    __publicField(this, "color");
    __publicField(this, "kind");
    /** knocked out of the lane by a crash: coasts on its own physics */
    __publicField(this, "free", false);
    __publicField(this, "stuck", 0);
    __publicField(this, "brakeFlash", 0);
    __publicField(this, "headlights", true);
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
};
function makeTrafficSpec(rng) {
  const base = CAR_SPECS[0];
  const roll = rng.next();
  const kind = roll < 0.14 ? "taxi" : roll < 0.24 ? "van" : "car";
  const color = kind === "taxi" ? "#e8c400" : kind === "van" ? "#c9ced8" : rng.pick(TRAFFIC_COLORS);
  return {
    kind,
    spec: {
      ...base,
      key: "traffic",
      name: kind === "taxi" ? "CAB" : kind === "van" ? "VAN" : "CAR",
      accel: 60,
      vmax: kind === "van" ? 260 : 300,
      reverseMax: 80,
      brake: 200,
      grip: 8,
      driftGrip: 4,
      steerRate: 1.9,
      length: kind === "van" ? 58 : 46,
      width: kind === "van" ? 27 : 24,
      mass: kind === "van" ? 1.5 : 1,
      hull: 55,
      body: color,
      accent: "#0b0d12",
      neon: "#000000"
    }
  };
}
function createTraffic(rng, city, count, center) {
  const agents = [];
  const ci = center ? clamp(Math.round(center.x / city.spacing), 0, city.grid - 1) : 0;
  const cj = center ? clamp(Math.round(center.y / city.spacing), 0, city.grid - 1) : 0;
  for (let n = 0; n < count; n++) {
    const horizontal = rng.chance(0.5);
    const dir = horizontal ? v2(rng.chance(0.5) ? 1 : -1, 0) : v2(0, rng.chance(0.5) ? 1 : -1);
    const near = center ? rng.chance(0.72) : false;
    const i = near ? clamp(ci + rng.int(-3, 3), 0, city.grid - 1) : rng.int(0, city.grid - 1);
    const j = near ? clamp(cj + rng.int(-3, 3), 0, city.grid - 1) : rng.int(0, city.grid - 1);
    const startNode = {
      i: horizontal ? dir.x > 0 ? i : i + 1 : i,
      j: horizontal ? j : dir.y > 0 ? j : j + 1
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
    }
  };
}
function buildTransition(city, rng, node, din, off) {
  const n = { x: node.i * city.spacing, y: node.j * city.spacing };
  const options = [];
  for (const d of [v2(1, 0), v2(-1, 0), v2(0, 1), v2(0, -1)]) {
    if (d.x === -din.x && d.y === -din.y) continue;
    const ni = node.i + d.x;
    const nj = node.j + d.y;
    if (ni < 0 || nj < 0 || ni > city.grid || nj > city.grid) continue;
    options.push(d);
  }
  let dout;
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
  const cum = [0];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += dist(points[i - 1], points[i]);
    cum.push(total);
  }
  return { points, cum, total, outDir: dout, to };
}
function pointAt(tr, s) {
  if (s <= 0) return tr.points[0];
  if (s >= tr.total) return tr.points[tr.points.length - 1];
  let lo = 0;
  let hi = tr.cum.length - 1;
  while (lo < hi - 1) {
    const mid = lo + hi >> 1;
    if (tr.cum[mid] <= s) lo = mid;
    else hi = mid;
  }
  const segLen = tr.cum[hi] - tr.cum[lo] || 1;
  const t = (s - tr.cum[lo]) / segLen;
  const a = tr.points[lo];
  const b = tr.points[hi];
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}
function updateTraffic(agents, city, dt, player, rng) {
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
function ringOf(block, inset = -10) {
  const x = block.x + inset;
  const y = block.y + inset;
  const w = block.w - inset * 2;
  const h = block.h - inset * 2;
  return { x, y, w, h, perim: 2 * (w + h) };
}
function pointOnRing(r, s) {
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
function createPeds(rng, city, count) {
  const peds = [];
  const shirts = ["#ef4444", "#3b82f6", "#eab308", "#22c55e", "#e879f9", "#f8fafc", "#94a3b8", "#fb923c"];
  const skins = ["#f4d6b0", "#d9a066", "#8d5524", "#ffd9c0", "#c68642", "#5c3a21"];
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
      ring
    });
  }
  return peds;
}
function pedPosition(p) {
  const base = pointOnRing(p.ring, p.s);
  return { x: base.x + p.offX, y: base.y + p.offY };
}
function updatePeds(peds, dt, player) {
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

// src/game/police.ts
var COP_SPEC = {
  ...CAR_SPECS[0],
  key: "interceptor",
  name: "MCPD INTERCEPTOR",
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
  body: "#e9edf5",
  accent: "#1b2a5e",
  neon: "#000000"
};
var Cop = class {
  constructor(id, pos, heading) {
    __publicField(this, "v");
    __publicField(this, "state", "pursue");
    __publicField(this, "stuck", 0);
    __publicField(this, "reverse", 0);
    __publicField(this, "siren", 0);
    __publicField(this, "aggression", 1);
    __publicField(this, "id");
    /** seconds until this unit gives up and despawns */
    __publicField(this, "life", 0);
    __publicField(this, "flash", 0);
    __publicField(this, "blockHeading", 0);
    __publicField(this, "lastNoise", 0);
    __publicField(this, "backoff", 0);
    __publicField(this, "lastSeen", null);
    __publicField(this, "hasLos", false);
    this.id = id;
    this.v = new Vehicle({ ...COP_SPEC }, pos, heading);
    this.siren = id * 1.7;
  }
};
function updateCop(cop, ctx) {
  const { player, dt, index, heat, rng } = ctx;
  const v = cop.v;
  cop.siren += dt * (3 + heat * 0.6);
  cop.flash += dt;
  if (v.wrecked) {
    cop.state = "wrecked";
    cop.life += dt;
    v.step(dt, { throttle: 0, steer: 0, handbrake: false, boost: false }, void 0);
    return;
  }
  if (cop.state === "wrecked") return;
  if (cop.state === "block") {
    v.step(dt, { throttle: 0, steer: 0, handbrake: true, boost: false }, index);
    const d2 = dist(v.pos, player.pos);
    if (d2 < 210 || player.speed < 40) {
      cop.state = "pursue";
      cop.stuck = 0;
    }
    return;
  }
  const d = dist(v.pos, player.pos);
  cop.hasLos = !ctx.index.blocked(v.pos, player.pos);
  if (cop.hasLos) cop.lastSeen = { x: player.pos.x, y: player.pos.y };
  if (d > 2400) cop.life += dt * 2.5;
  else cop.life = Math.max(0, cop.life - dt);
  const lead = clamp(d / (v.spec.vmax * 0.9), 0.18, 0.9);
  const memory = cop.lastSeen ?? { x: player.pos.x, y: player.pos.y };
  const aim = cop.hasLos ? { x: player.pos.x + player.vel.x * lead, y: player.pos.y + player.vel.y * lead } : { x: memory.x, y: memory.y };
  const lateral = cop.id % 3 - 1;
  const perp = { x: -player.forward.y, y: player.forward.x };
  aim.x += perp.x * lateral * 26;
  aim.y += perp.y * lateral * 26;
  let steer = steerToward(v, aim, 1.05);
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
  if (Math.abs(v.forwardSpeed) < 22 && cop.stuck < 3) cop.stuck += dt;
  else if (v.forwardSpeed > 60) cop.stuck = 0;
  if (cop.stuck > 1.1 && cop.reverse <= 0) {
    cop.reverse = 0.9 + rng.next() * 0.5;
    cop.stuck = 0;
  }
  let throttle = 1;
  if (d < 95 && Math.abs(angleDiff(v.heading, Math.atan2(player.pos.y - v.pos.y, player.pos.x - v.pos.x))) < 0.5) {
    throttle = 0.45;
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
  const distFactor = clamp(1 - (d - 260) / 2400, 0.8, 1.06);
  if (d > 320) {
    const k = Math.pow(distFactor, dt * 2.2);
    v.vel.x *= k;
    v.vel.y *= k;
  }
}
function planRoadblock(city, player, rng) {
  const ahead = {
    x: player.pos.x + player.forward.x * 420,
    y: player.pos.y + player.forward.y * 420
  };
  let best = null;
  let bestT = Infinity;
  for (let i = 0; i <= city.grid; i++) {
    for (let j = 0; j <= city.grid; j++) {
      const n = { x: i * city.spacing, y: j * city.spacing };
      const t = (n.x - player.pos.x) * player.forward.x + (n.y - player.pos.y) * player.forward.y;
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

// src/game/missions.ts
var REACH_RADIUS = 62;
var RUN_MISSIONS = [
  {
    kind: "reach",
    title: "WARM UP",
    brief: "Pick up the package before the buyer gets nervous.",
    reward: 1200,
    timeLimit: 46,
    heat: 0
  },
  {
    kind: "courier",
    title: "THE COURIER",
    brief: "Package is hot. Get it across the bay before the sirens find you.",
    reward: 2800,
    timeLimit: 78,
    heat: 2
  },
  {
    kind: "survive",
    title: "HEAT",
    brief: "They know the plate. Stay moving, then lose them at the safehouse.",
    reward: 4600,
    timeLimit: 50,
    heat: 3
  },
  {
    kind: "checkpoints",
    title: "THE SCORE",
    brief: "Three drops, one night. Do not stop for anything.",
    reward: 9e3,
    timeLimit: 74,
    heat: 4,
    checkpoints: 3
  }
];
var MissionRunner = class {
  constructor() {
    __publicField(this, "current", null);
    /** how many missions finished in this run */
    __publicField(this, "completed", 0);
  }
  start(spec, ctx) {
    const target = ctx.spawnTarget(ctx.player.pos, 900);
    const rt = {
      spec,
      phase: spec.kind === "courier" ? "goto" : spec.kind === "survive" ? "survive" : "goto",
      target,
      timeLeft: spec.timeLimit,
      checkpointsLeft: spec.checkpoints ?? 1,
      survivedFor: 0,
      failReason: "",
      resolved: false
    };
    this.current = rt;
    if (spec.heat > 0) ctx.setHeat(Math.max(ctx.heat, spec.heat));
    ctx.emit({ name: "missionStart", text: spec.title });
    return rt;
  }
  update(dt, ctx) {
    const m = this.current;
    if (!m || m.phase === "done" || m.phase === "failed") return;
    m.resolved = false;
    if (ctx.player.wrecked) {
      this.fail(m, "WRECKED", ctx);
      return;
    }
    if (m.phase === "survive") {
      m.survivedFor += dt;
      m.timeLeft = Math.max(0, m.spec.timeLimit - m.survivedFor);
      if (m.survivedFor >= m.spec.timeLimit) {
        m.phase = "escape";
        m.target = ctx.spawnTarget(ctx.player.pos, 900);
        m.timeLeft = 75;
        ctx.emit({ name: "toast", text: "LOSING THEM IS THE JOB NOW" });
      }
      return;
    }
    m.timeLeft = Math.max(0, m.timeLeft - dt);
    if (m.timeLeft <= 0) {
      this.fail(m, "OUT OF TIME", ctx);
      return;
    }
    if (m.phase === "escape") {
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
    if (m.phase === "goto" && m.spec.kind === "courier") {
      m.phase = "carry";
      m.target = ctx.spawnTarget(ctx.player.pos, 1600);
      m.timeLeft = Math.max(m.timeLeft, 46);
      ctx.setHeat(Math.max(ctx.heat, m.spec.heat));
      ctx.emit({ name: "pickup", text: "PACKAGE SECURED" });
      return;
    }
    if (m.phase === "goto" && m.spec.kind === "checkpoints") {
      m.checkpointsLeft -= 1;
      m.timeLeft = Math.max(m.timeLeft, 34);
      if (m.checkpointsLeft <= 0) {
        this.complete(m, ctx);
      } else {
        m.target = ctx.spawnTarget(ctx.player.pos, 700);
        ctx.emit({ name: "toast", text: `DROP ${m.spec.checkpoints - m.checkpointsLeft + 1}/${m.spec.checkpoints} CLEAR` });
      }
      return;
    }
    this.complete(m, ctx);
  }
  complete(m, ctx) {
    m.phase = "done";
    m.resolved = true;
    this.completed += 1;
    ctx.addCash(m.spec.reward);
    ctx.emit({ name: "missionComplete", text: m.spec.title, value: m.spec.reward });
  }
  fail(m, reason, ctx) {
    m.phase = "failed";
    m.failReason = reason;
    m.resolved = true;
    ctx.emit({ name: "missionFail", text: reason });
  }
  /** 0..1 progress for the HUD */
  progress() {
    const m = this.current;
    if (!m) return 0;
    if (m.spec.kind === "survive") return clamp(m.survivedFor / m.spec.timeLimit, 0, 1);
    if (m.spec.kind === "checkpoints") {
      const total = m.spec.checkpoints ?? 1;
      return clamp((total - m.checkpointsLeft) / total, 0, 1);
    }
    return m.phase === "done" ? 1 : clamp(1 - m.timeLeft / m.spec.timeLimit, 0, 1);
  }
};
function buildRunPlan(rng, skill) {
  const plan = RUN_MISSIONS.map((m) => ({ ...m }));
  plan[1].brief = rng.chance(0.5) ? "Package is hot. Get it across the bay before the sirens find you." : "Buyer moved the drop. Same package, worse neighbourhood.";
  const bonus = Math.round(skill * 900);
  for (const m of plan) m.reward += bonus;
  plan[3].heat = Math.min(5, 3 + Math.round(skill * 2));
  return plan;
}

// src/game/director.ts
var Director = class {
  constructor(seed = 11) {
    __publicField(this, "rng");
    __publicField(this, "pressure", 0.45);
    __publicField(this, "tension", 0.3);
    __publicField(this, "rain", 0);
    __publicField(this, "aggression", 1);
    __publicField(this, "chatterTimer", 5);
    __publicField(this, "chromeTimer", 0);
    __publicField(this, "weatherClock", 0);
    __publicField(this, "rainTarget", 0);
    __publicField(this, "nextWeatherAt", 75);
    __publicField(this, "lastCrashes", 0);
    __publicField(this, "crashWindow", []);
    __publicField(this, "quietTime", 0);
    this.rng = new Rng(seed);
  }
  reset() {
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
  crashRate(view) {
    if (view.crashes !== this.lastCrashes) {
      const add2 = view.crashes - this.lastCrashes;
      for (let i = 0; i < add2; i++) this.crashWindow.push(view.time);
      this.lastCrashes = view.crashes;
    }
    while (this.crashWindow.length && view.time - this.crashWindow[0] > 60) this.crashWindow.shift();
    return this.crashWindow.length;
  }
  update(dt, view) {
    const crashRate = this.crashRate(view);
    const wantsChase = view.heat >= 2 || view.missionKind === "survive" || view.missionKind === "escape" || view.missionKind === "courier";
    const wantsBreather = view.health / view.maxHealth < 0.32 || crashRate >= 5 || view.missionTimeLeft > 0 && view.missionTimeLeft < 8 && view.speed < 60;
    let targetPressure = 0.42;
    if (wantsChase) targetPressure += 0.26;
    if (view.heat >= 3) targetPressure += 0.2;
    if (view.heat >= 5) targetPressure += 0.15;
    if (wantsBreather) targetPressure -= 0.32;
    if (view.drifting) targetPressure += 0.04;
    targetPressure += (view.playerSkill - 0.5) * 0.18;
    targetPressure = clamp01(targetPressure);
    this.pressure = damp(this.pressure, targetPressure, 0.55, dt);
    this.quietTime += dt;
    const release = view.heat === 0 && view.nearestCop > 900 && view.missionKind === null;
    const targetTension = release ? 0.15 : this.pressure;
    this.tension = damp(this.tension, targetTension, release ? 1.4 : 0.7, dt);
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
    const budget = view.heat === 0 ? 0 : clamp(1 + view.heat * 0.6 + this.pressure * 0.9, 1, 4.5);
    const damagedRelief = view.health / view.maxHealth < 0.25 ? 1.4 : 0;
    const aggression = clamp(
      0.9 + (view.playerSkill - 0.5) * 0.3 + (1 - view.health / view.maxHealth) * -0.1,
      0.85,
      1.2
    );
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
      tension: this.tension
    };
  }
  /** Called by the world when something dramatic resolves. */
  onRelease() {
    this.tension = 0.1;
    this.quietTime = 0;
    this.chatterTimer = Math.min(this.chatterTimer, 3.5);
  }
};

// src/ai/dialogue.ts
var SLOTS = /\{(\w+)\}/g;
function fmt(ctx, key) {
  switch (key) {
    case "street":
      return ctx.street;
    case "district":
      return ctx.district;
    case "speed":
      return `${Math.round(ctx.speed * 0.36)} KM/H`;
    case "cash":
      return `$${Math.round(ctx.cash).toLocaleString("en-US")}`;
    case "car":
      return ctx.carName;
    case "heat":
      return `${ctx.heat} STAR${ctx.heat === 1 ? "" : "S"}`;
    case "mission":
      return ctx.missionTitle ?? "the job";
    case "value":
      return ctx.value !== void 0 ? Math.round(ctx.value).toLocaleString("en-US") : "0";
    default:
      return "";
  }
}
function fill(text, ctx) {
  return text.replace(SLOTS, (_m, key) => fmt(ctx, key));
}
var MOTH = {
  runStart: [
    ["Engine is warm, {car}. {district} is yours for one night.", "Do not make me regret the keys."],
    ["One night, four jobs, one car. It is a {car}.", "Try to bring it back with the paint on."],
    ["You want to be somebody in this city?", "Then drive like the city owes you."]
  ],
  missionStart: [
    ["Job is live: {mission}.", "Clock is running, {street}."],
    ["{mission}. The buyer is already nervous.", "Move."],
    ["Listen. {mission}.", "No heroics, no headlines. Just the drop."]
  ],
  missionComplete: [
    ["Clean. {cash} is yours.", "Do not spend it in one club."],
    ["That is how it is done.", "Next one is bigger. Try to stay alive for it."],
    ["Paid. {street} is still talking about it.", "Let them talk."]
  ],
  missionFail: [
    ["You had it.", "And then you did not."],
    ["That was not the plan.", "The plan is now: survive the conversation with me."]
  ],
  crash: [
    ["That was a {value} dollar panel.", "You are paying for it out of your cut."],
    ["The wall did not move, {car}.", "{speed} is not a personality."],
    ["I heard that from three blocks away.", "On {street}. Everyone heard it."],
    ["Beautiful.", "You just turned a car into a rumour."]
  ],
  drift: [
    ["Sideways on {street} at {speed}.", "Show-off."],
    ["That is a lot of angle for a courier.", "Keep it."],
    ["The tyres are screaming louder than the radio.", "I like it."]
  ],
  nearMiss: [
    ["You missed that pedestrian.", "They will remember it longer than you will."],
    ["Close. Too close.", "This city has enough ghosts."]
  ],
  wantedUp: [
    ["{heat} now.", "You are officially interesting to the police."],
    ["They called it in on {street}.", "Lose them before the chopper comes."]
  ],
  wantedDown: [
    ["They lost the plate.", "Stay boring for a minute."]
  ],
  escaped: [
    ["You lost them.", "I did not think you had that in you."],
    ["Clean tail. Clean night.", "Do not get comfortable."]
  ],
  pickup: [
    ["Package secured.", "Do not open it. Do not weigh it. Just drive."]
  ],
  lowTime: [
    ["Clock is bleeding, {car}.", "{mission}. Move."]
  ],
  heatHigh: [
    ["{heat}. Every unit in this city is awake.", "You have maybe one corner left."]
  ],
  wrecked: [
    ["That car is done.", "So is the night, unless you can walk."]
  ],
  idle: [
    ["You are parked on {street}.", "This is not a sightseeing city."],
    ["Engine is running. Your career is not.", "Drive."]
  ],
  radioBumper: [
    ["MOTH on the line.", "Back to the night."]
  ],
  callIn: [
    ["Caller says you drifted {street} like it was a religion.", "I told them it was Tuesday."],
    ["Somebody on {street} filmed you.", "You are trending in {district}."]
  ]
};
var VOLT = {
  runStart: [
    ["Good evening, Mirage.", "The city is wet, the lanes are optional, and the night is long."]
  ],
  missionStart: [
    ["We have a driver on the move.", "{mission}, live on Neon FM."]
  ],
  missionComplete: [
    ["Paid in full, baby.", "{cash} and a story for the grandkids."]
  ],
  drift: [
    ["Angle! Angle! Angle!", "That is {speed} of pure disrespect on {street}."],
    ["Tyres on fire, heart on ice.", "Neon FM, where the road rules are suggestions."],
    ["Somebody get that driver a record deal.", "No, get them brakes."]
  ],
  crash: [
    ["Ouch. That is going to leave a mark on the insurance and the soul.", "On {street}, folks."]
  ],
  nearMiss: [
    ["Did you see that?", "That pedestrian is still doing the math on their life."]
  ],
  wantedUp: [
    ["{heat}, and the sky is getting louder.", "Mirage, we have a chase."]
  ],
  escaped: [
    ["And the night goes quiet.", "They lost them at {street}."]
  ],
  heatHigh: [
    ["{heat}! The whole department is listening to this station right now.", "No pressure."]
  ],
  callIn: [
    ["Line one, you are on Neon FM.", "They want to know if that was you on {street}. It was."],
    ['This one is from {district}: "who taught that driver to park like that?"', "Nobody. That is the point."]
  ],
  idle: [
    ["Still parked on {street}, folks.", "Even the palm trees are getting impatient."]
  ],
  radioBumper: [
    ["You are on Neon FM, 98.6, the only station that admits the city is fictional.", "More after this."]
  ]
};
var DISPATCH = {
  wantedUp: [
    ["All units, all units.", "Suspect in a {car} heading through {street}. {heat}."],
    ["We have a failure to yield on {street}.", "Suspect is driving a {car}."]
  ],
  heatHigh: [
    ["Air one, keep the light on them.", "Ground units, box them at the next intersection."],
    ["Suspect is at {speed}.", "Do not engage alone."]
  ],
  escaped: [
    ["...Dispatch, I lost visual.", "Repeat, I lost them near {street}."]
  ],
  missionFail: [
    ["Suspect is down, {street}.", "Send a tow."]
  ],
  wantedDown: [
    ["Suspect is cold. Hold positions.", "We will pick them up another night."]
  ]
};
var MARISOL = {
  callIn: [
    ["Hi, is this the station?", "I just saw a car go past my window sideways on {street}. It was beautiful and I am angry about it."],
    ["I want to report a crime.", "It was not a crime. It was art. On {street}."]
  ],
  idle: [
    ["My cousin says you can get anything on {street}.", "I said, honey, not a clean getaway."]
  ]
};
var TITO = {
  callIn: [
    ["Yo, put the driver on.", "I bet they cannot do that again on {street}."],
    ["Neon FM, my brother drives a cab and he says the driver is crazy.", "I say the driver is the only honest person in {district}."]
  ],
  drift: [
    ["That is not driving, that is dancing.", "Somebody put {street} on the map."]
  ]
};
var POOLS = {
  MOTH,
  VOLT,
  DISPATCH,
  MARISOL,
  TITO
};
var SPEAKER_BY_KIND = {
  runStart: ["MOTH", "VOLT"],
  missionStart: ["MOTH", "VOLT"],
  missionComplete: ["MOTH", "VOLT"],
  missionFail: ["MOTH", "DISPATCH"],
  crash: ["MOTH", "VOLT"],
  drift: ["VOLT", "MOTH", "TITO"],
  nearMiss: ["MOTH", "VOLT"],
  wantedUp: ["DISPATCH", "VOLT"],
  wantedDown: ["DISPATCH", "MOTH"],
  escaped: ["MOTH", "VOLT", "DISPATCH"],
  pickup: ["MOTH"],
  lowTime: ["MOTH"],
  idle: ["MOTH", "VOLT", "MARISOL"],
  heatHigh: ["DISPATCH", "VOLT", "MOTH"],
  wrecked: ["MOTH"],
  callIn: ["MARISOL", "TITO", "VOLT"],
  radioBumper: ["VOLT", "MOTH"]
};
var PersonaEngine = class {
  constructor(seed = 7) {
    __publicField(this, "rng");
    __publicField(this, "recent", []);
    __publicField(this, "mood", 0);
    this.rng = new Rng(seed);
  }
  /** React to what the player just did; the mood colours later lines. */
  observe(kind) {
    const boost = {
      drift: 0.12,
      nearMiss: 0.06,
      missionComplete: 0.3,
      missionFail: -0.35,
      crash: -0.22,
      wrecked: -0.5,
      escaped: 0.25
    };
    this.mood = clamp(this.mood + (boost[kind] ?? 0), -1, 1);
  }
  line(ctx) {
    const speakers = SPEAKER_BY_KIND[ctx.kind] ?? ["MOTH"];
    let speaker = this.rng.pick(speakers);
    if (ctx.kind === "drift" && this.mood > 0.3 && this.rng.chance(0.5)) speaker = "VOLT";
    if (ctx.kind === "crash" && this.mood < -0.3) speaker = "MOTH";
    const pool = POOLS[speaker][ctx.kind] ?? POOLS.MOTH[ctx.kind] ?? POOLS.MOTH.idle;
    const beats = this.rng.pick(pool);
    const chosen = [];
    for (const beat of beats) {
      if (this.rng.chance(0.92) || chosen.length === 0) chosen.push(fill(beat, ctx));
    }
    let text = chosen.join(" ");
    let attempts = 0;
    while (this.recent.includes(text) && attempts++ < 6) {
      const other = this.rng.pick(pool);
      text = other.map((b) => fill(b, ctx)).join(" ");
    }
    this.recent.push(text);
    if (this.recent.length > 12) this.recent.shift();
    return { speaker, text };
  }
  /** Build the compact state brief handed to a BYOK model. */
  brief(ctx) {
    return [
      `kind=${ctx.kind}`,
      `speaker_pool=${SPEAKER_BY_KIND[ctx.kind]?.join(",") ?? "MOTH"}`,
      `street=${ctx.street}`,
      `district=${ctx.district}`,
      `speed_kmh=${Math.round(ctx.speed * 0.36)}`,
      `cash=${Math.round(ctx.cash)}`,
      `wanted_stars=${ctx.heat}`,
      `car=${ctx.carName}`,
      ctx.missionTitle ? `mission=${ctx.missionTitle}` : "",
      `mood=${this.mood.toFixed(2)}`
    ].filter(Boolean).join(" ");
  }
  moodLabel() {
    if (this.mood > 0.45) return "impressed";
    if (this.mood > 0.1) return "warm";
    if (this.mood < -0.45) return "furious";
    if (this.mood < -0.1) return "cold";
    return "neutral";
  }
};

// src/ai/llm.ts
var DEFAULT_LLM = {
  enabled: false,
  endpoint: "https://api.openai.com/v1",
  model: "gpt-4o-mini",
  apiKey: "",
  timeoutMs: 6e3
};
var SYSTEM = `You are the in-game radio and fixer of MIRAGE HEAT, a neon-noir driving game.
Write ONE short line of dialogue (max 22 words) for the given speaker pool and event.
Hard rules: stay in the fiction, never mention being an AI or a model, no slurs, no sexual content,
no real brands, no GTA or Rockstar references. Use at most one line, no quotes, no speaker prefix.`;
async function llmLine(config, brief) {
  if (!config.enabled || !config.apiKey || !config.endpoint || !config.model) return null;
  const base = config.endpoint.replace(/\/+$/, "");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1500, config.timeoutMs));
  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`
      },
      body: JSON.stringify({
        model: config.model,
        temperature: 0.95,
        max_tokens: 60,
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: brief }
        ]
      }),
      signal: controller.signal
    });
    if (!res.ok) return null;
    const data = await res.json();
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) return null;
    return text.replace(/^["'`]|["'`]$/g, "").slice(0, 240);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// src/game/progress.ts
var KEY = "mirage-heat-save-v1";
var DEFAULT_SAVE = {
  bestScore: 0,
  bestCash: 0,
  bestRank: "-",
  runs: 0,
  wins: 0,
  totalDrift: 0,
  totalDistance: 0,
  totalNearMiss: 0,
  selectedCar: "stallion",
  unlocked: ["stallion"],
  seenIntro: false,
  settings: { music: true, sfx: true, voice: true, quality: "high", touch: false }
};
function storage() {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage;
  } catch {
    return null;
  }
}
function loadSave() {
  const s = storage();
  if (!s) return { ...DEFAULT_SAVE, settings: { ...DEFAULT_SAVE.settings } };
  try {
    const raw = s.getItem(KEY);
    if (!raw) return { ...DEFAULT_SAVE, settings: { ...DEFAULT_SAVE.settings } };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_SAVE,
      ...parsed,
      settings: { ...DEFAULT_SAVE.settings, ...parsed.settings ?? {} },
      unlocked: parsed.unlocked?.length ? parsed.unlocked : ["stallion"]
    };
  } catch {
    return { ...DEFAULT_SAVE, settings: { ...DEFAULT_SAVE.settings } };
  }
}
function writeSave(data) {
  const s = storage();
  if (!s) return;
  try {
    s.setItem(KEY, JSON.stringify(data));
  } catch {
  }
}
function rankFor(score, cash) {
  const v = score + cash * 0.5;
  if (v >= 42e3) return "S";
  if (v >= 28e3) return "A";
  if (v >= 16e3) return "B";
  if (v >= 7e3) return "C";
  return "D";
}

// src/game/world.ts
var MAX_COPS = 6;
var World = class {
  constructor(seed, carKey, mode) {
    __publicField(this, "city");
    __publicField(this, "index");
    __publicField(this, "traffic");
    __publicField(this, "peds");
    __publicField(this, "player");
    __publicField(this, "cops", []);
    __publicField(this, "missions", new MissionRunner());
    __publicField(this, "director", new Director());
    __publicField(this, "persona", new PersonaEngine());
    __publicField(this, "events", []);
    __publicField(this, "rng");
    __publicField(this, "mode", "run");
    __publicField(this, "state", "playing");
    __publicField(this, "time", 0);
    __publicField(this, "heat", 0);
    __publicField(this, "cash", 0);
    __publicField(this, "score", 0);
    __publicField(this, "combo", 1);
    __publicField(this, "comboTime", 0);
    __publicField(this, "driftPoints", 0);
    __publicField(this, "crashes", 0);
    __publicField(this, "nearMisses", 0);
    __publicField(this, "distance", 0);
    __publicField(this, "missionIndex", 0);
    __publicField(this, "plan", []);
    __publicField(this, "intermission", 0);
    __publicField(this, "result", null);
    __publicField(this, "rain", 0);
    __publicField(this, "chopper", { x: 0, y: 0, active: false, spin: 0 });
    __publicField(this, "pressure", 0.4);
    __publicField(this, "aggression", 1);
    __publicField(this, "skill", 0.5);
    __publicField(this, "radio", null);
    __publicField(this, "seed");
    __publicField(this, "escapeTimer", 0);
    __publicField(this, "copSpawnTimer", 2.5);
    __publicField(this, "roadblockTimer", 8);
    __publicField(this, "radioCooldown", 0);
    __publicField(this, "lastDriftLine", 0);
    __publicField(this, "nearMissCooldown", 0);
    __publicField(this, "directorOut", null);
    __publicField(this, "copId", 1);
    __publicField(this, "respawnTimer", 0);
    __publicField(this, "spareTraffic", []);
    __publicField(this, "lastBrief", "");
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
    this.state = "playing";
    this.chopper.x = start.x;
    this.chopper.y = start.y;
    if (mode === "run") {
      this.plan = buildRunPlan(this.rng, this.skill);
      this.startMission(0);
    }
  }
  get activeMission() {
    return this.missions.current;
  }
  get objective() {
    if (this.mode === "free") return "FREE ROAM";
    const m = this.missions.current;
    if (!m) return "";
    if (m.phase === "escape") return "LOSE THE COPS \u2014 REACH THE SAFEHOUSE";
    if (m.phase === "carry") return "DELIVER THE PACKAGE";
    if (m.spec.kind === "survive") return "SURVIVE THE HEAT";
    if (m.spec.kind === "checkpoints") return `DROP ${m.spec.checkpoints - m.checkpointsLeft + 1} OF ${m.spec.checkpoints}`;
    return m.spec.title;
  }
  startMission(i) {
    this.missionIndex = i;
    const spec = this.plan[i];
    if (!spec) return;
    this.missions.start(spec, this.missionCtx());
    this.radioFor("missionStart", spec.title);
  }
  missionCtx() {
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
      rng: this.rng
    };
  }
  spawnTarget(away, minDist) {
    const p = randomRoadPoint(this.rng, this.city, away, minDist);
    return { x: p.x, y: p.y };
  }
  emit(e) {
    this.events.push(e);
  }
  drainEvents() {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }
  setHeat(n) {
    const next = clamp(Math.round(n), 0, 5);
    if (next === this.heat) return;
    const up = next > this.heat;
    this.heat = next;
    this.escapeTimer = 0;
    if (up) this.emit({ name: "heatUp", value: this.heat });
    else this.emit({ name: "heatDown", value: this.heat });
  }
  // -------------------------------------------------------------------------
  // radio
  // -------------------------------------------------------------------------
  radioFor(kind, missionTitle, value) {
    if (this.radioCooldown > 0 && kind !== "missionComplete" && kind !== "missionFail") return;
    const ctx = {
      kind,
      street: streetName(this.city, this.player.pos),
      district: districtAt(this.city, this.player.pos).name,
      speed: this.player.speed,
      cash: this.cash,
      heat: this.heat,
      carName: this.player.spec.name,
      missionTitle,
      value
    };
    this.persona.observe(kind);
    const line = this.persona.line(ctx);
    this.radio = { speaker: line.speaker, text: line.text, t: 0 };
    this.radioCooldown = 3.4;
    this.emit({ name: "radio", text: `${line.speaker}: ${line.text}` });
    this.lastBrief = this.persona.brief(ctx);
  }
  /** A BYOK line replaces the local one once the model answers. */
  useLlmLine(text, speaker = "VOLT") {
    if (!text) return;
    this.radio = { speaker, text, t: 0 };
    this.emit({ name: "radio", text: `${speaker}: ${text}` });
  }
  // -------------------------------------------------------------------------
  // simulation
  // -------------------------------------------------------------------------
  update(dt, input) {
    if (this.state !== "playing") {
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
    if (this.mode === "free" && this.player.wrecked) {
      this.respawnTimer += dt;
      if (this.respawnTimer > 4) {
        this.respawnTimer = 0;
        const p = randomRoadPoint(this.rng, this.city, void 0, 0);
        this.player.repair();
        this.player.place(p, this.rng.range(0, Math.PI * 2));
        this.setHeat(0);
        this.emit({ name: "toast", text: "TOWED. BACK ON THE ROAD." });
      }
    }
    this.combo = this.comboTime > 0 ? clamp(1 + this.comboTime * 0.55, 1, 6) : 1;
  }
  boundPlayer() {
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
    if (p.x > this.city.worldSize + 120) {
      this.player.vel.x *= 0.9;
      this.player.vel.y *= 0.9;
    }
  }
  updateDrift(dt, prev) {
    if (this.player.drifting) {
      this.comboTime = Math.min(this.comboTime + dt, 6);
      const gain = this.player.speed * this.player.driftPower * dt * 0.55;
      this.driftPoints += gain;
      this.score += gain * this.combo;
      if (!prev && this.time - this.lastDriftLine > 9) {
        this.lastDriftLine = this.time;
        this.radioFor("drift");
      }
      if (this.player.speed > 320) this.emit({ name: "driftScore", value: this.player.driftPower });
    } else {
      this.comboTime = Math.max(0, this.comboTime - dt * 0.9);
    }
    if (this.player.lastCollision && this.player.lastCollision.impact > 110) {
      const c = this.player.lastCollision;
      this.crashes += 1;
      this.emit({ name: "crash", value: c.impact, x: c.x, y: c.y });
      this.score = Math.max(0, this.score - 120);
      this.skill = clamp01(this.skill - 0.015);
      this.persona.observe("crash");
      if (this.radioCooldown <= 0) this.radioFor("crash", void 0, c.impact * 1.6);
    }
  }
  updateHeat(dt) {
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
        this.emit({ name: "heatDown", value: this.heat });
        if (this.heat === 0) {
          this.emit({ name: "escaped" });
          this.score += 900;
          this.radioFor("escaped");
          this.director.onRelease();
        } else if (was >= 3) {
          this.radioFor("wantedDown");
        }
      }
    } else {
      this.escapeTimer = Math.max(0, this.escapeTimer - dt * 1.6);
    }
  }
  updateCops(dt) {
    const budget = this.directorOut?.policeBudget ?? 0;
    const wanted = Math.min(MAX_COPS, Math.ceil(budget));
    this.copSpawnTimer -= dt;
    const canSpawn = this.cops.length === 0 || this.escapeTimer < 2.5;
    if (this.cops.length < wanted && this.copSpawnTimer <= 0 && canSpawn) {
      this.spawnCop();
      this.copSpawnTimer = clamp(1.9 - this.heat * 0.16, 0.55, 2);
    }
    this.roadblockTimer -= dt;
    if (this.heat >= 3 && this.roadblockTimer <= 0 && this.cops.filter((c) => c.state === "block").length < 2) {
      this.spawnRoadblock();
      this.roadblockTimer = clamp(16 - this.heat, 7, 16);
    }
    const ctx = {
      city: this.city,
      index: this.index,
      heat: this.heat,
      player: this.player,
      rng: this.rng,
      dt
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
        this.emit({ name: "crash", value: c.v.lastCollision.impact, x: c.v.pos.x, y: c.v.pos.y });
      }
      if (c.state === "wrecked") {
        c.life += dt * 0.4;
        if (c.v.wreckTimer > 14) c.life += dt;
      }
    }
    for (const c of this.cops) {
      if (c.v.wrecked) continue;
      const d = dist(c.v.pos, this.player.pos);
      if (d > 90) continue;
      const impact = collideVehicles(this.player, c.v);
      if (impact > 60) {
        this.emit({ name: "crash", value: impact, x: this.player.pos.x, y: this.player.pos.y });
        this.crashes += 1;
        c.backoff = Math.max(c.backoff, 1.1);
        c.v.invuln = Math.max(c.v.invuln, 0.3);
      }
      if (c.v.wrecked) {
        this.emit({ name: "copWrecked", x: c.v.pos.x, y: c.v.pos.y });
        this.score += 450;
        this.director.onRelease();
      }
    }
    this.cops = this.cops.filter((c) => c.life < 6);
  }
  spawnCop() {
    const away = this.player.pos;
    let pos = randomRoadPoint(this.rng, this.city, away, 620);
    const behind = {
      x: away.x - this.player.forward.x * 650,
      y: away.y - this.player.forward.y * 650
    };
    if (behind.x > 60 && behind.y > 60 && behind.x < this.city.worldSize && behind.y < this.city.worldSize) {
      pos = { x: Math.round(behind.x / this.city.spacing) * this.city.spacing + 22, y: behind.y };
    }
    const heading = Math.atan2(away.y - pos.y, away.x - pos.x);
    const cop = new Cop(this.copId++, pos, heading);
    cop.aggression = this.aggression;
    this.cops.push(cop);
    this.emit({ name: "copSpawn" });
  }
  spawnRoadblock() {
    const plan = planRoadblock(this.city, this.player, this.rng);
    if (!plan) return;
    for (const off of [-52, 52]) {
      const p = {
        x: plan.pos.x + Math.cos(plan.heading + Math.PI / 2) * off,
        y: plan.pos.y + Math.sin(plan.heading + Math.PI / 2) * off
      };
      const cop = new Cop(this.copId++, p, plan.heading);
      cop.state = "block";
      this.cops.push(cop);
    }
    this.emit({ name: "toast", text: "ROADBLOCK AHEAD" });
  }
  updateTrafficAndCollisions(dt) {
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
        this.emit({ name: "crash", value: impact, x: a.v.pos.x, y: a.v.pos.y });
        if (impact > 120) {
          this.crashes += 1;
          this.score = Math.max(0, this.score - 40);
        }
        this.persona.observe("crash");
      }
    }
    const target = this.directorOut?.trafficTarget ?? 78;
    if (this.traffic.agents.length < target && this.rng.chance(dt * 1.5)) {
      this.addTrafficCar();
    } else if (this.traffic.agents.length > target + 8) {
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
  addTrafficCar() {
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
  checkNearMiss(dt) {
    void dt;
    if (this.nearMissCooldown > 0 || this.player.speed < 170) return;
    for (const p of this.peds) {
      const pos = pedPosition(p);
      const d = dist(pos, this.player.pos);
      if (d < 52) {
        this.nearMisses += 1;
        this.nearMissCooldown = 0.7;
        this.score += 90 * this.combo;
        this.emit({ name: "nearMiss", x: pos.x, y: pos.y });
        this.persona.observe("nearMiss");
        if (this.radioCooldown <= 0) this.radioFor("nearMiss");
        return;
      }
    }
  }
  updateDirector(dt) {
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
      playerSkill: this.skill
    };
    this.directorOut = this.director.update(dt, view);
    this.rain = this.directorOut.rain;
    this.pressure = this.directorOut.pressure;
    this.aggression = this.directorOut.aggression;
    if (this.directorOut.chatter && this.radioCooldown <= 0) {
      const kind = this.heat >= 4 ? "heatHigh" : this.player.speed < 20 ? "idle" : this.heat >= 2 ? "wantedUp" : "callIn";
      this.radioFor(kind);
    }
  }
  updateMissions(dt) {
    if (this.mode !== "run") return;
    if (this.state !== "playing") return;
    if (this.intermission > 0) {
      this.intermission -= dt;
      if (this.intermission <= 0) this.startMission(this.missionIndex);
      return;
    }
    const m = this.missions.current;
    if (!m) return;
    if (m.phase === "done" || m.phase === "failed") {
      if (m.resolved) {
        if (m.phase === "done") {
          this.skill = clamp01(this.skill + 0.12);
          this.player.health = Math.min(this.player.maxHealth, this.player.health + this.player.maxHealth * 0.3);
          this.radioFor("missionComplete", m.spec.title, m.spec.reward);
          if (this.missionIndex >= this.plan.length - 1) {
            this.finish("RUN COMPLETE");
          } else {
            this.missionIndex += 1;
            this.intermission = 4.2;
            this.emit({ name: "toast", text: "NEXT JOB IN A MOMENT" });
          }
        } else {
          this.skill = clamp01(this.skill - 0.15);
          this.radioFor("missionFail", m.spec.title);
          this.finish(m.failReason || "FAILED");
        }
        m.resolved = false;
      }
      return;
    }
    this.missions.update(dt, this.missionCtx());
    const cur = this.missions.current;
    if (cur && cur.timeLeft > 0 && cur.timeLeft < 10 && this.radioCooldown <= 0 && cur.phase !== "survive") {
      this.radioFor("lowTime", cur.spec.title);
    }
  }
  updateChopper(dt) {
    const active = this.heat >= 4 && this.state === "playing";
    this.chopper.active = active;
    if (!active) return;
    const target = {
      x: this.player.pos.x + this.player.vel.x * 0.8,
      y: this.player.pos.y + this.player.vel.y * 0.8
    };
    this.chopper.x = damp(this.chopper.x, target.x, 1.4, dt);
    this.chopper.y = damp(this.chopper.y, target.y, 1.4, dt);
    this.chopper.spin += dt * 18;
  }
  finish(reason) {
    this.state = reason === "RUN COMPLETE" ? "won" : "failed";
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
      reason
    };
    this.emit({ name: "ui", text: reason });
  }
  /** Free-roam only: make the player hot by shoving a patrol car. */
  provoke() {
    if (this.mode !== "free") return;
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
      escape: Number(this.escapeTimer.toFixed(1))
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
        nitro: this.player.nitro
      },
      heat: this.heat,
      cops: this.cops.length,
      cash: this.cash,
      score: this.score,
      combo: this.combo,
      mission: m ? { index: this.missionIndex, kind: m.spec.kind, phase: m.phase, timeLeft: m.timeLeft, target: m.target } : null,
      rain: this.rain,
      pressure: this.pressure,
      traffic: this.traffic.agents.length,
      result: this.result
    };
  }
};
export {
  CAR_SPECS,
  CITY_GRID,
  CITY_ROAD,
  CITY_SPACING,
  COP_SPEC,
  Cop,
  DEFAULT_LLM,
  DEFAULT_SAVE,
  Director,
  math_exports as M,
  MissionRunner,
  PersonaEngine,
  RUN_MISSIONS,
  Rng,
  StaticIndex,
  TRAFFIC_COLORS,
  Vehicle,
  World,
  blockAt,
  buildCity,
  buildRunPlan,
  collideVehicles,
  createPeds,
  createTraffic,
  districtAt,
  hashSeed,
  isOnRoad,
  llmLine,
  loadSave,
  nodePos,
  pedPosition,
  planRoadblock,
  randomRoadPoint,
  rankFor,
  snapToRoad,
  specByKey,
  steerToward,
  streetName,
  updateCop,
  updatePeds,
  writeSave
};
