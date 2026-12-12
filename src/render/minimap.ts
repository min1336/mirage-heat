import type { City } from '../types';
import type { World } from '../game/world';

const cache = new WeakMap<HTMLCanvasElement, { city: City; layer: HTMLCanvasElement; scale: number }>();

function buildLayer(city: City): { layer: HTMLCanvasElement; scale: number } {
  const size = 600;
  const span = city.worldSize + 260;
  const scale = size / span;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d')!;
  g.fillStyle = '#05070c';
  g.fillRect(0, 0, size, size);
  // roads
  g.fillStyle = '#232b3c';
  for (let j = 0; j <= city.grid; j++) {
    g.fillRect(0, (j * city.spacing - city.half) * scale, city.worldSize * scale, city.roadWidth * scale);
  }
  for (let i = 0; i <= city.grid; i++) {
    g.fillRect((i * city.spacing - city.half) * scale, 0, city.roadWidth * scale, city.worldSize * scale);
  }
  // buildings
  g.fillStyle = '#39435c';
  for (const b of city.buildings) {
    g.fillRect(b.x * scale, b.y * scale, Math.max(1, b.w * scale), Math.max(1, b.h * scale));
  }
  // shore
  g.fillStyle = 'rgba(40,110,160,0.18)';
  g.fillRect((city.worldSize + 40) * scale, 0, size, size);
  return { layer: c, scale };
}

export function renderMinimap(canvas: HTMLCanvasElement, world: World, cam: { x: number; y: number; zoom: number }): void {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const css = canvas.clientWidth || 168;
  if (canvas.width !== Math.round(css * dpr)) {
    canvas.width = Math.round(css * dpr);
    canvas.height = Math.round(css * dpr);
  }
  let entry = cache.get(canvas);
  if (!entry || entry.city !== world.city) {
    const { layer, scale } = buildLayer(world.city);
    entry = { city: world.city, layer, scale };
    cache.set(canvas, entry);
  }
  const g = canvas.getContext('2d')!;
  const size = canvas.width;
  const span = world.city.worldSize + 260;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, size, size);
  g.drawImage(entry.layer, 0, 0, size, size);

  const sx = size / span;
  const pt = (x: number, y: number) => [x * sx, y * sx] as const;

  // viewport
  const vw = (window.innerWidth / cam.zoom) * sx;
  const vh = (window.innerHeight / cam.zoom) * sx;
  g.strokeStyle = 'rgba(255,255,255,0.18)';
  g.lineWidth = 1;
  g.strokeRect(cam.x * sx - vw / 2, cam.y * sx - vh / 2, vw, vh);

  // mission target
  const m = world.activeMission;
  if (m?.target) {
    const [tx, ty] = pt(m.target.x, m.target.y);
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 220);
    g.fillStyle = m.phase === 'escape' ? '#4ade80' : '#38bdf8';
    g.beginPath();
    g.arc(tx, ty, 3 + pulse * 2.5, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(56,189,248,0.35)';
    g.beginPath();
    g.arc(tx, ty, 7 + pulse * 4, 0, Math.PI * 2);
    g.stroke();
  }

  // cops
  g.fillStyle = '#f87171';
  for (const c of world.cops) {
    if (c.v.wrecked) continue;
    const [x, y] = pt(c.v.pos.x, c.v.pos.y);
    g.beginPath();
    g.arc(x, y, 2.2, 0, Math.PI * 2);
    g.fill();
  }

  // player arrow
  const [px, py] = pt(world.player.pos.x, world.player.pos.y);
  g.save();
  g.translate(px, py);
  g.rotate(world.player.heading + Math.PI / 2);
  g.fillStyle = '#22d3ee';
  g.beginPath();
  g.moveTo(0, -6);
  g.lineTo(4.4, 5);
  g.lineTo(0, 2.6);
  g.lineTo(-4.4, 5);
  g.closePath();
  g.fill();
  g.restore();
}
