import { Rng } from '../core/rng';
import { clamp, dist, hash1, rad } from '../core/math';
import type { Block, Building, City, District, Prop, Vec2 } from '../types';

/**
 * Procedural city. Road grid + blocks, with the sea east of the last avenue.
 * Everything is deterministic for a given seed, which lets the tests compare
 * city stats and lets a run be replayed.
 */

const STREETS_NS = [
  'Ocean Drive',
  'Collins Ave',
  'Washington Ave',
  'Meridian Ave',
  'Bayshore Dr',
  'Calle Ocho',
  'Flagler St',
  'Brickell Ave',
  'Alton Rd',
  'Venetian Way',
  'Harbor Blvd',
];

const STREETS_EW = [
  'Sunset Blvd',
  'Neon Row',
  'Fifth St',
  'Espanola Way',
  'Lincoln Rd',
  'Dade Blvd',
  'Palm Court',
  'Biscayne Blvd',
  'Coral Way',
  'Dock St',
  'Shoreline Dr',
];

const DISTRICT_NAMES = [
  ['PALM HEIGHTS', 'THE STRIP', 'MARINA'],
  ['LITTLE HAVANA', 'DOWNTOWN', 'DOCKS'],
  ['SUNSET PARK', 'INDUSTRIAL', 'BEACON BEACH'],
];

export const CITY_GRID = 10;
export const CITY_SPACING = 560;
export const CITY_ROAD = 176;

export function buildCity(seed = 1337): City {
  const rng = new Rng(seed);
  const grid = CITY_GRID;
  const spacing = CITY_SPACING;
  const roadWidth = CITY_ROAD;
  const half = roadWidth / 2;
  const worldSize = grid * spacing;
  const sidewalk = 26;
  const shoreX = worldSize + 40;

  const blocks: Block[] = [];
  const buildings: Building[] = [];
  const props: Prop[] = [];

  const districts: District[] = [];
  for (let dj = 0; dj < 3; dj++) {
    for (let di = 0; di < 3; di++) {
      districts.push({
        name: DISTRICT_NAMES[dj][di],
        i0: di * (grid / 3),
        j0: dj * (grid / 3),
        i1: (di + 1) * (grid / 3) - 1,
        j1: (dj + 1) * (grid / 3) - 1,
      });
    }
  }

  for (let j = 0; j < grid; j++) {
    for (let i = 0; i < grid; i++) {
      const bx = i * spacing + half + sidewalk;
      const by = j * spacing + half + sidewalk;
      const bw = spacing - roadWidth - sidewalk * 2;
      const bh = spacing - roadWidth - sidewalk * 2;
      const block: Block = {
        i,
        j,
        x: bx,
        y: by,
        w: bw,
        h: bh,
        kind: pickKind(rng, i, j),
        buildings: [],
        props: [],
      };
      blocks.push(block);

      // every block edge gets a lamp or two
      for (const [lx, ly] of [
        [bx - 12, by + bh * 0.25],
        [bx - 12, by + bh * 0.75],
        [bx + bw + 12, by + bh * 0.25],
        [bx + bw + 12, by + bh * 0.75],
        [bx + bw * 0.25, by - 12],
        [bx + bw * 0.75, by - 12],
        [bx + bw * 0.25, by + bh + 12],
        [bx + bw * 0.75, by + bh + 12],
      ]) {
        block.props.push({ kind: 'lamp', x: lx, y: ly, seed: rng.int(0, 9999) });
      }

      if (block.kind === 'park') {
        const trees = rng.int(7, 12);
        for (let k = 0; k < trees; k++) {
          block.props.push({
            kind: rng.chance(0.3) ? 'palm' : 'tree',
            x: bx + rng.range(bw * 0.1, bw * 0.9),
            y: by + rng.range(bh * 0.1, bh * 0.9),
            seed: rng.int(0, 9999),
          });
        }
      } else if (block.kind === 'plaza') {
        for (let k = 0; k < 4; k++) {
          block.props.push({
            kind: 'palm',
            x: bx + (k % 2 === 0 ? bw * 0.16 : bw * 0.84),
            y: by + (k < 2 ? bh * 0.16 : bh * 0.84),
            seed: rng.int(0, 9999),
          });
        }
      } else {
        // split the lot into buildings, leaving alleys
        const lots = splitLot(rng, { x: bx, y: by, w: bw, h: bh }, block.kind === 'towers' ? 4 : 4);
        for (const lot of lots) {
          const gap = block.kind === 'lot' ? rng.range(14, 26) : 0;
          const height =
            block.kind === 'towers'
              ? rng.range(120, 235)
              : block.kind === 'lowrise'
                ? rng.range(38, 115)
                : rng.range(18, 42);
          const b: Building = {
            x: lot.x,
            y: lot.y,
            w: lot.w,
            h: lot.h,
            height,
            hue: rng.chance(0.65) ? rng.int(206, 228) : rng.pick([258, 286, 320, 336, 24]),
            seed: rng.int(0, 1e9),
            signHue: rng.chance(block.kind === 'towers' ? 0.75 : 0.4) ? rng.pick([185, 300, 330, 25, 160, 265]) : -1,
            block: blocks.length - 1,
          };
          block.buildings.push(b);
          buildings.push(b);
          // rooftop clutter props are drawn, not simulated
          void gap;
        }
      }
    }
  }

  // palms along the waterfront avenue
  for (let j = 0; j < grid; j++) {
    const y = j * spacing + spacing / 2;
    props.push({ kind: 'palm', x: worldSize + 26, y: y - 40, seed: j * 7 + 1 });
    props.push({ kind: 'palm', x: worldSize + 66, y: y + 40, seed: j * 7 + 2 });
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
    shoreX,
  };
}

function pickKind(rng: Rng, i: number, j: number): Block['kind'] {
  const roll = rng.next();
  const downtown = i >= 3 && i <= 5 && j >= 3 && j <= 6;
  const water = i >= 8;
  if (downtown) return roll < 0.82 ? 'towers' : 'plaza';
  if (water) return roll < 0.45 ? 'lowrise' : roll < 0.65 ? 'lot' : roll < 0.85 ? 'park' : 'plaza';
  if (roll < 0.34) return 'lowrise';
  if (roll < 0.56) return 'towers';
  if (roll < 0.7) return 'park';
  if (roll < 0.84) return 'lot';
  return 'plaza';
}

interface Lot {
  x: number;
  y: number;
  w: number;
  h: number;
}

function splitLot(rng: Rng, lot: Lot, maxPieces: number): Lot[] {
  let pieces: Lot[] = [{ ...lot }];
  const target = rng.int(1, maxPieces);
  let guard = 0;
  while (pieces.length < target && guard++ < 8) {
    // split the largest piece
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

export function nodePos(city: City, i: number, j: number): Vec2 {
  return { x: clamp(i, 0, city.grid) * city.spacing, y: clamp(j, 0, city.grid) * city.spacing };
}

export function blockAt(city: City, p: Vec2): Block | null {
  const i = Math.floor(p.x / city.spacing);
  const j = Math.floor(p.y / city.spacing);
  if (i < 0 || j < 0 || i >= city.grid || j >= city.grid) return null;
  return city.blocks[j * city.grid + i];
}

export function districtAt(city: City, p: Vec2): District {
  const i = clamp(Math.floor(p.x / city.spacing), 0, city.grid - 1);
  const j = clamp(Math.floor(p.y / city.spacing), 0, city.grid - 1);
  const di = Math.floor(i / (city.grid / 3));
  const dj = Math.floor(j / (city.grid / 3));
  return city.districts[dj * 3 + di];
}

export function streetName(city: City, p: Vec2): string {
  const ni = Math.round(p.x / city.spacing);
  const nj = Math.round(p.y / city.spacing);
  const ddx = Math.abs(p.x - ni * city.spacing);
  const ddy = Math.abs(p.y - nj * city.spacing);
  if (ddx < ddy) return STREETS_NS[clamp(ni, 0, STREETS_NS.length - 1)];
  return STREETS_EW[clamp(nj, 0, STREETS_EW.length - 1)];
}

export function isOnRoad(city: City, p: Vec2): boolean {
  const dx = Math.abs(p.x - Math.round(p.x / city.spacing) * city.spacing);
  const dy = Math.abs(p.y - Math.round(p.y / city.spacing) * city.spacing);
  return dx <= city.half || dy <= city.half || p.x > city.worldSize + 10;
}

/** A random point on the asphalt, away from intersections. */
export function randomRoadPoint(rng: Rng, city: City, awayFrom?: Vec2, minDist = 0): Vec2 {
  for (let tries = 0; tries < 40; tries++) {
    const horizontal = rng.chance(0.5);
    const lane = rng.pick([-22, 22, -66, 66]);
    if (horizontal) {
      const j = rng.int(0, city.grid);
      const x = rng.range(city.half + 40, city.worldSize - city.half - 40);
      const p = { x, y: j * city.spacing + lane };
      if (!awayFrom || dist(p, awayFrom) > minDist) return p;
    } else {
      const i = rng.int(0, city.grid);
      const y = rng.range(city.half + 40, city.worldSize - city.half - 40);
      const p = { x: i * city.spacing + lane, y };
      if (!awayFrom || dist(p, awayFrom) > minDist) return p;
    }
  }
  const p = { x: city.spacing * 5, y: city.spacing * 5 + 22 };
  return p;
}

/** Snap a point onto the closest lane centre line (keeps a heading). */
export function snapToRoad(city: City, p: Vec2): Vec2 {
  const ni = Math.round(p.x / city.spacing);
  const nj = Math.round(p.y / city.spacing);
  const dx = p.x - ni * city.spacing;
  const dy = p.y - nj * city.spacing;
  if (Math.abs(dx) < Math.abs(dy)) return { x: ni * city.spacing + 22, y: p.y };
  return { x: p.x, y: nj * city.spacing + 22 };
}

/** Flicker value for a neon sign / window, stable per seed. */
export function flicker(seed: number, t: number): number {
  const s = hash1(seed);
  const speed = 0.6 + Math.abs(hash1(seed + 7)) * 2.4;
  const base = 0.72 + 0.28 * Math.sin(t * speed + s * 6.28);
  const glitch = Math.sin(t * 11.3 + seed * 0.37) > 0.965 ? 0.25 : 1;
  return base * glitch;
}

export const PALM_ANGLE = rad(18);
