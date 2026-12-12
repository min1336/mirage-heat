import type { City, Vec2 } from '../types';
import { clamp, dist, damp, angleDiff, hash1, lerp } from '../core/math';
import type { World } from '../game/world';
import { pedPosition, type Ped } from '../world/traffic';
import { carSprite, drawBuilding, drawCar, drawHeadlightCone, drawLamp, drawPalm, drawPed, hexA, roundRect, shade } from './sprites';
import { renderMinimap } from './minimap';

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  kind: 'spark' | 'smoke' | 'dust' | 'rain' | 'ring';
};

type Skid = { x1: number; y1: number; x2: number; y2: number; a: number; w: number };

export interface HudState {
  speed: number;
  gear: string;
}

export class Renderer {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  mini: HTMLCanvasElement | null = null;
  width = 1280;
  height = 800;
  dpr = 1;
  cam = { x: 0, y: 0, angle: 0, zoom: 0.85, shake: 0, mode: 'chase' as 'chase' | 'top' };
  time = 0;
  private particles: Particle[] = [];
  private skids: Skid[] = [];
  private lastSkid: Vec2 | null = null;
  private quality: 'high' | 'low' = 'high';
  bloomEnabled = true;
  reducedMotion = false;
  private bloomTick = 0;
  private bloomCanvas: HTMLCanvasElement | null = null;
  private bloomCtx: CanvasRenderingContext2D | null = null;

  constructor(canvas: HTMLCanvasElement, mini?: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('canvas 2d unavailable');
    this.ctx = ctx;
    this.mini = mini ?? null;
  }

  resize(width: number, height: number, dpr: number, quality: 'high' | 'low'): void {
    this.width = width;
    this.height = height;
    let cap = Math.min(dpr, quality === 'high' ? 2 : 1);
    const maxPixels = 3_600_000;
    if (width * height * cap * cap > maxPixels) cap = Math.max(1, Math.sqrt(maxPixels / (width * height)));
    this.dpr = cap;
    this.canvas.width = Math.round(width * this.dpr);
    this.canvas.height = Math.round(height * this.dpr);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.quality = quality;
  }

  reset(center: Vec2): void {
    this.cam.x = center.x;
    this.cam.y = center.y;
    this.cam.angle = 0;
    this.cam.shake = 0;
    this.particles.length = 0;
    this.skids.length = 0;
  }

  /** Follow the player, with speed zoom and drift lead. */
  updateCamera(world: World, dt: number, snap = false): void {
    const p = world.player;
    const lead = clamp(p.speed / 900, 0, 1);
    const targetX = p.pos.x + Math.cos(p.heading) * 90 * lead;
    const targetY = p.pos.y + Math.sin(p.heading) * 90 * lead;
    const baseZoom =
      (this.width < 700 ? this.width / 640 : this.width / 1120) * (1 - 0.16 * clamp(p.speed / 620, 0, 1));
    const targetZoom = clamp(baseZoom, 0.24, 1.15);

    if (snap) {
      this.cam.x = targetX;
      this.cam.y = targetY;
      this.cam.angle = p.heading;
      this.cam.zoom = targetZoom;
      return;
    }
    this.cam.x = damp(this.cam.x, targetX, 6.5, dt);
    this.cam.y = damp(this.cam.y, targetY, 6.5, dt);
    if (this.cam.mode === 'chase') {
      // a little counter-rotation while drifting, so the world reads better
      const drift = clamp(p.lateralSpeed / 240, -0.35, 0.35);
      this.cam.angle += angleDiff(this.cam.angle, p.heading + drift) * Math.min(1, dt * 5.2);
    } else {
      this.cam.angle += angleDiff(this.cam.angle, 0) * Math.min(1, dt * 5);
    }
    this.cam.zoom = damp(this.cam.zoom, targetZoom, 3.2, dt);
    this.cam.shake = Math.max(0, this.cam.shake - dt * 2.8);
  }

  /** Convert world events into pixels: sparks, smoke, skid marks, shake. */
  handleEvents(world: World, events: { name: string; value?: number; x?: number; y?: number }[]): void {
    for (const e of events) {
      if (e.name === 'crash' && e.x !== undefined && e.y !== undefined) {
        const power = clamp((e.value ?? 100) / 300, 0.2, 1.6);
        this.cam.shake = Math.min(1.2, this.cam.shake + power * 0.55);
        const n = this.quality === 'high' ? Math.round(10 + power * 12) : 6;
        for (let i = 0; i < n; i++) {
          const a = Math.random() * Math.PI * 2;
          const s = 40 + Math.random() * 160 * power;
          this.particles.push({
            x: e.x,
            y: e.y,
            vx: Math.cos(a) * s,
            vy: Math.sin(a) * s,
            life: 0.3 + Math.random() * 0.45,
            max: 0.75,
            size: 1 + Math.random() * 2.2,
            color: Math.random() < 0.5 ? '#ffd479' : '#ff8a3d',
            kind: 'spark',
          });
        }
        for (let i = 0; i < 4; i++) {
          this.particles.push({
            x: e.x,
            y: e.y,
            vx: (Math.random() - 0.5) * 40,
            vy: (Math.random() - 0.5) * 40,
            life: 0.6,
            max: 0.9,
            size: 10 + Math.random() * 14,
            color: 'rgba(180,190,210,0.35)',
            kind: 'smoke',
          });
        }
      }
      if (e.name === 'nearMiss' && e.x !== undefined && e.y !== undefined) {
        this.particles.push({
          x: e.x,
          y: e.y,
          vx: 0,
          vy: 0,
          life: 0.6,
          max: 0.6,
          size: 10,
          color: '#7dd3fc',
          kind: 'ring',
        });
      }
    }
    void world;
  }

  draw(world: World, dt: number, radioText: string | null): void {
    this.time += dt;
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = '#04060b';
    ctx.fillRect(0, 0, w, h);

    const shake = this.reducedMotion ? 0 : this.cam.shake * 9;
    const sx = shake * hash1(Math.floor(this.time * 60));
    const sy = shake * hash1(Math.floor(this.time * 60) + 7);
    const theta = this.cam.mode === 'chase' ? -Math.PI / 2 - this.cam.angle : 0;

    ctx.save();
    ctx.translate(w / 2 + sx, h / 2 + sy);
    ctx.rotate(theta);
    ctx.scale(this.cam.zoom, this.cam.zoom);
    ctx.translate(-this.cam.x, -this.cam.y);

    const viewR = (Math.hypot(w, h) / 2) / this.cam.zoom + 260;
    const cam = this.cam;

    this.drawGround(world.city, viewR);
    this.drawRoads(world.city, viewR);
    this.drawBlocks(world.city, viewR);
    this.drawSkids();
    this.drawLamps(world, viewR);
    this.drawBuildings(world.city, viewR, world.rain);
    this.drawTarget(world, viewR);
    this.drawPeds(world.peds, viewR);
    this.drawCars(world, viewR);
    this.drawChopper(world);
    this.drawParticles(dt, viewR);
    ctx.restore();

    if (this.quality === 'high' && this.bloomEnabled && this.bloomTick++ % 2 === 0) this.bloom();
    this.drawScreenFx(world, radioText);
    void cam;
    if (this.mini) renderMinimap(this.mini, world, this.cam);
  }

  /** cheap full-frame bloom: downscale, contrast, blur back additively */
  private bloom(): void {
    const ctx = this.ctx;
    const bw = Math.max(1, Math.floor(this.width / 4));
    const bh = Math.max(1, Math.floor(this.height / 4));
    if (!this.bloomCanvas) {
      this.bloomCanvas = document.createElement('canvas');
      this.bloomCtx = this.bloomCanvas.getContext('2d');
    }
    const bc = this.bloomCtx;
    if (!bc) return;
    if (this.bloomCanvas.width !== bw || this.bloomCanvas.height !== bh) {
      this.bloomCanvas.width = bw;
      this.bloomCanvas.height = bh;
    }
    bc.setTransform(1, 0, 0, 1, 0, 0);
    bc.globalCompositeOperation = 'source-over';
    bc.clearRect(0, 0, bw, bh);
    bc.imageSmoothingEnabled = true;
    bc.drawImage(this.canvas, 0, 0, this.canvas.width, this.canvas.height, 0, 0, bw, bh);
    bc.globalCompositeOperation = 'multiply';
    bc.fillStyle = 'rgba(120,170,255,0.55)';
    bc.fillRect(0, 0, bw, bh);

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.5;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.bloomCanvas, 0, 0, this.width, this.height);
    ctx.restore();
  }

  private drawGround(city: City, viewR: number): void {
    const ctx = this.ctx;
    // ocean east of the shore
    const shore = city.worldSize + 40;
    if (this.cam.x + viewR > shore) {
      const g = ctx.createLinearGradient(shore, 0, shore + 900, 0);
      g.addColorStop(0, '#071b2a');
      g.addColorStop(0.4, '#061523');
      g.addColorStop(1, '#030a12');
      ctx.fillStyle = g;
      ctx.fillRect(shore, this.cam.y - viewR, 1400, viewR * 2);
      // moving whitecaps
      ctx.strokeStyle = 'rgba(120,190,220,0.13)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 26; i++) {
        const y = this.cam.y - viewR + ((i * 137 + this.time * 18) % (viewR * 2));
        const x = shore + 40 + ((i * 211) % 900);
        ctx.moveTo(x, y);
        ctx.lineTo(x + 60, y);
      }
      ctx.stroke();
      // sand
      ctx.fillStyle = '#2a2418';
      ctx.fillRect(shore - 66, this.cam.y - viewR, 66, viewR * 2);
    }
  }

  private drawRoads(city: City, viewR: number): void {
    const ctx = this.ctx;
    const S = city.spacing;
    const half = city.half;
    const minX = this.cam.x - viewR;
    const maxX = this.cam.x + viewR;
    const minY = this.cam.y - viewR;
    const maxY = this.cam.y + viewR;

    ctx.fillStyle = '#171c27';
    for (let j = 0; j <= city.grid; j++) {
      const y = j * S;
      if (y < minY - half || y > maxY + half) continue;
      ctx.fillRect(-half, y - half, city.worldSize + half * 2, city.roadWidth);
    }
    for (let i = 0; i <= city.grid; i++) {
      const x = i * S;
      if (x < minX - half || x > maxX + half) continue;
      ctx.fillRect(x - half, -half, city.roadWidth, city.worldSize + half * 2);
    }

    // lane paint
    ctx.strokeStyle = 'rgba(230,235,245,0.13)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([16, 26]);
    ctx.beginPath();
    for (let j = 0; j <= city.grid; j++) {
      const y = j * S;
      if (y < minY - half || y > maxY + half) continue;
      for (const off of [-44, 44]) {
        ctx.moveTo(0, y + off);
        ctx.lineTo(city.worldSize, y + off);
      }
    }
    for (let i = 0; i <= city.grid; i++) {
      const x = i * S;
      if (x < minX - half || x > maxX + half) continue;
      for (const off of [-44, 44]) {
        ctx.moveTo(x + off, 0);
        ctx.lineTo(x + off, city.worldSize);
      }
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // centre line (double yellow) only on the main avenues
    ctx.strokeStyle = 'rgba(226,186,74,0.30)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let j = 0; j <= city.grid; j += 2) {
      const y = j * S;
      if (y < minY - half || y > maxY + half) continue;
      ctx.moveTo(0, y - 1.6);
      ctx.lineTo(city.worldSize, y - 1.6);
      ctx.moveTo(0, y + 1.6);
      ctx.lineTo(city.worldSize, y + 1.6);
    }
    for (let i = 0; i <= city.grid; i += 2) {
      const x = i * S;
      if (x < minX - half || x > maxX + half) continue;
      ctx.moveTo(x - 1.6, 0);
      ctx.lineTo(x - 1.6, city.worldSize);
      ctx.moveTo(x + 1.6, 0);
      ctx.lineTo(x + 1.6, city.worldSize);
    }
    ctx.stroke();

    // crosswalks at visible intersections
    ctx.fillStyle = 'rgba(235,240,250,0.10)';
    for (let j = 0; j <= city.grid; j++) {
      for (let i = 0; i <= city.grid; i++) {
        const x = i * S;
        const y = j * S;
        if (x < minX - 120 || x > maxX + 120 || y < minY - 120 || y > maxY + 120) continue;
        for (let k = 0; k < 5; k++) {
          ctx.fillRect(x - half + 16 + k * 16, y - half - 14, 9, 14);
          ctx.fillRect(x - half + 16 + k * 16, y + half, 9, 14);
          ctx.fillRect(x - half - 14, y - half + 16 + k * 16, 14, 9);
          ctx.fillRect(x + half, y - half + 16 + k * 16, 14, 9);
        }
      }
    }
  }

  private drawBlocks(city: City, viewR: number): void {
    const ctx = this.ctx;
    for (const b of city.blocks) {
      if (Math.abs(b.x + b.w / 2 - this.cam.x) > viewR + b.w) continue;
      if (Math.abs(b.y + b.h / 2 - this.cam.y) > viewR + b.h) continue;
      // sidewalk
      ctx.fillStyle = '#232a3a';
      ctx.fillRect(b.x - 26, b.y - 26, b.w + 52, b.h + 52);
      ctx.fillStyle = b.kind === 'park' ? '#0f1d15' : b.kind === 'plaza' ? '#1c2030' : '#12161f';
      ctx.fillRect(b.x, b.y, b.w, b.h);

      if (b.kind === 'park') {
        ctx.fillStyle = 'rgba(32,88,56,0.14)';
        ctx.fillRect(b.x + 26, b.y + 26, b.w - 52, b.h - 52);
        ctx.strokeStyle = 'rgba(120,160,130,0.12)';
        ctx.lineWidth = 14;
        ctx.beginPath();
        ctx.arc(b.x + b.w / 2, b.y + b.h / 2, Math.min(b.w, b.h) * 0.34, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (b.kind === 'plaza') {
        ctx.strokeStyle = 'rgba(160,180,220,0.05)';
        ctx.lineWidth = 1;
        for (let i = 1; i < 6; i++) {
          ctx.beginPath();
          ctx.moveTo(b.x, b.y + (b.h * i) / 6);
          ctx.lineTo(b.x + b.w, b.y + (b.h * i) / 6);
          ctx.stroke();
        }
      }
      if (b.kind === 'lot') {
        ctx.fillStyle = 'rgba(255,255,255,0.05)';
        for (let i = 0; i < 5; i++) {
          ctx.fillRect(b.x + 20 + i * 58, b.y + 20, 2, 40);
          ctx.fillRect(b.x + 20 + i * 58, b.y + b.h - 60, 2, 40);
        }
      }
    }
  }

  private drawLamps(world: World, viewR: number): void {
    let count = 0;
    for (const p of world.city.props) {
      if (p.kind !== 'lamp') continue;
      if (Math.abs(p.x - this.cam.x) > viewR || Math.abs(p.y - this.cam.y) > viewR) continue;
      drawLamp(this.ctx, p.x, p.y, this.time);
      if (++count > 90) break;
    }
    for (const p of world.city.props) {
      if (p.kind === 'lamp') continue;
      if (Math.abs(p.x - this.cam.x) > viewR || Math.abs(p.y - this.cam.y) > viewR) continue;
      if (p.kind === 'palm') drawPalm(this.ctx, p.x, p.y, p.seed, this.time);
      else if (p.kind === 'tree') {
        this.ctx.fillStyle = 'rgba(0,0,0,0.35)';
        this.ctx.beginPath();
        this.ctx.ellipse(p.x + 3, p.y + 4, 13, 9, 0.4, 0, Math.PI * 2);
        this.ctx.fill();
        this.ctx.fillStyle = '#152c20';
        this.ctx.beginPath();
        this.ctx.arc(p.x, p.y, 11, 0, Math.PI * 2);
        this.ctx.fill();
      }
    }
  }

  private drawBuildings(city: City, viewR: number, rain: number): void {
    const visible = [];
    for (const b of city.buildings) {
      const d = dist({ x: b.x + b.w / 2, y: b.y + b.h / 2 }, this.cam);
      if (d < viewR + Math.max(b.w, b.h) + b.height) visible.push({ b, d });
    }
    visible.sort((a, b) => b.d - a.d);
    for (const v of visible) drawBuilding(this.ctx, v.b, this.cam, this.time, rain, this.quality);
  }

  private drawTarget(world: World, viewR: number): void {
    const m = world.activeMission;
    if (!m || !m.target) return;
    const t = m.target;
    if (Math.abs(t.x - this.cam.x) > viewR || Math.abs(t.y - this.cam.y) > viewR) return;
    const ctx = this.ctx;
    const pulse = (Math.sin(this.time * 3) + 1) / 2;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const color = m.phase === 'escape' ? '#4ade80' : '#38bdf8';
    for (let i = 0; i < 3; i++) {
      const r = 40 + ((this.time * 60 + i * 40) % 120);
      ctx.strokeStyle = hexA(color, 0.35 * (1 - ((r - 40) / 120)));
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(t.x, t.y, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    const g = ctx.createRadialGradient(t.x, t.y, 2, t.x, t.y, 120);
    g.addColorStop(0, hexA(color, 0.35 + pulse * 0.2));
    g.addColorStop(1, hexA(color, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(t.x, t.y, 120, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(t.x, t.y, 7 + pulse * 3, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawPeds(peds: Ped[], viewR: number): void {
    for (const p of peds) {
      const pos = pedPosition(p);
      if (Math.abs(pos.x - this.cam.x) > viewR || Math.abs(pos.y - this.cam.y) > viewR) continue;
      drawPed(this.ctx, pos, p.color, p.skin, p.seed % 7, this.time);
    }
  }

  private drawCars(world: World, viewR: number): void {
    const ctx = this.ctx;
    const player = world.player;

    // headlight cones first, additive
    for (const a of world.traffic.agents) {
      const p = a.v.pos;
      if (Math.abs(p.x - this.cam.x) > viewR || Math.abs(p.y - this.cam.y) > viewR) continue;
      drawHeadlightCone(ctx, p, a.v.heading, 150, 42, 0.10);
    }
    for (const c of world.cops) {
      if (c.v.wrecked) continue;
      drawHeadlightCone(ctx, c.v.pos, c.v.heading, 190, 50, 0.13);
    }
    drawHeadlightCone(ctx, player.pos, player.heading, 250, 54, 0.13);

    for (const a of world.traffic.agents) {
      const p = a.v.pos;
      if (Math.abs(p.x - this.cam.x) > viewR || Math.abs(p.y - this.cam.y) > viewR) continue;
      const sprite = carSprite(a.v.spec, 'traffic');
      drawCar(ctx, sprite, p, a.v.heading, a.v.spec, {
        brake: a.brakeFlash > 0.2,
        t: this.time,
        neon: false,
      });
      if (a.v.wrecked) this.drawWreck(p, a.v.spec.length);
    }

    for (const c of world.cops) {
      const p = c.v.pos;
      if (Math.abs(p.x - this.cam.x) > viewR || Math.abs(p.y - this.cam.y) > viewR) continue;
      const sprite = carSprite(c.v.spec, 'cop');
      drawCar(ctx, sprite, p, c.v.heading, c.v.spec, {
        brake: c.v.forwardSpeed < -2,
        t: this.time,
        copFlash: c.state === 'wrecked' ? undefined : c.flash,
      });
      if (c.v.wrecked) this.drawWreck(p, c.v.spec.length);
    }

    drawCar(ctx, carSprite(player.spec, 'player'), player.pos, player.heading, player.spec, {
      brake: player.forwardSpeed < -2 || (player.forwardSpeed > 2 && this.time > 0 && false),
      boost: player.boosting,
      neon: true,
      t: this.time,
    });

    if (player.wrecked) this.drawWreck(player.pos, player.spec.length);

    // skid trail from the player
    if ((player.drifting || (player.speed > 60 && player.lateralSpeed > 30)) && !player.wrecked) {
      const f = player.forward;
      const r = player.right;
      const back = {
        x: player.pos.x - f.x * player.spec.length * 0.34,
        y: player.pos.y - f.y * player.spec.length * 0.34,
      };
      for (const side of [-1, 1]) {
        const p = {
          x: back.x + r.x * side * player.spec.width * 0.36,
          y: back.y + r.y * side * player.spec.width * 0.36,
        };
        if (this.lastSkid) {
          this.skids.push({
            x1: this.lastSkid.x,
            y1: this.lastSkid.y,
            x2: p.x,
            y2: p.y,
            a: 0.5,
            w: 4.5,
          });
        }
        this.lastSkid = p;
      }
      if (this.skids.length > 1800) this.skids.splice(0, 300);
    } else {
      this.lastSkid = null;
    }
  }

  private drawWreck(p: Vec2, len: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.fillStyle = 'rgba(20,20,24,0.55)';
    for (let i = 0; i < 3; i++) {
      const a = this.time * 1.2 + i * 2;
      const r = 8 + i * 7;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r, Math.sin(a) * r, 5 + i * 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    void len;
  }

  private drawSkids(): void {
    const ctx = this.ctx;
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineCap = 'round';
    for (const s of this.skids) {
      ctx.strokeStyle = `rgba(10,10,12,${s.a * 0.5})`;
      ctx.lineWidth = s.w;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
  }

  private drawChopper(world: World): void {
    if (!world.chopper.active) return;
    const ctx = this.ctx;
    const { x, y } = world.chopper;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(x, y, 10, x, y, 210);
    g.addColorStop(0, 'rgba(200,230,255,0.20)');
    g.addColorStop(0.5, 'rgba(170,210,255,0.08)');
    g.addColorStop(1, 'rgba(150,190,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, 210, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(x + 70, y - 50);
    ctx.fillStyle = 'rgba(6,8,12,0.9)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 16, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(180,200,230,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-22, 0);
    ctx.lineTo(22, 0);
    ctx.moveTo(0, -9);
    ctx.lineTo(0, 9);
    ctx.stroke();
    const blink = Math.sin(this.time * 9) > 0;
    ctx.fillStyle = blink ? '#ff3b3b' : '#3b82f6';
    ctx.beginPath();
    ctx.arc(0, 8, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawParticles(dt: number, viewR: number): void {
    const ctx = this.ctx;
    ctx.globalCompositeOperation = 'lighter';
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      if (Math.abs(p.x - this.cam.x) > viewR || Math.abs(p.y - this.cam.y) > viewR) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.96;
      p.vy *= 0.96;
      const a = clamp(p.life / p.max, 0, 1);
      if (p.kind === 'ring') {
        ctx.strokeStyle = hexA(p.color, a * 0.8);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size + (1 - a) * 26, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === 'smoke') {
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = `rgba(150,160,180,${a * 0.16})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1 + (1 - a) * 1.6), 0, Math.PI * 2);
        ctx.fill();
        ctx.globalCompositeOperation = 'lighter';
      } else {
        ctx.fillStyle = hexA(p.color, a);
        ctx.fillRect(p.x, p.y, p.size, p.size);
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  private drawScreenFx(world: World, radioText: string | null): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const p = world.player;

    // rain (screen space)
    if (world.rain > 0.01) {
      const count = this.quality === 'high' ? 150 : 70;
      ctx.strokeStyle = `rgba(170,200,235,${0.16 * world.rain})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const x = ((i * 137 + Math.sin(i) * 40 + this.time * 300 * (0.4 + (i % 5) / 5)) % w + w) % w;
        const y = (i * 91 + this.time * 900 * (0.6 + (i % 3) / 4)) % h;
        ctx.moveTo(x, y);
        ctx.lineTo(x - 7, y + 26);
      }
      ctx.stroke();
      ctx.fillStyle = `rgba(30,60,110,${0.12 * world.rain})`;
      ctx.fillRect(0, 0, w, h);
    }

    // speed streaks
    const sp = this.reducedMotion ? 0 : clamp((p.speed - 330) / 300, 0, 1);
    if (sp > 0.02) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const r0 = Math.min(w, h) * 0.36;
        const len = 60 + sp * 160;
        const x0 = w / 2 + Math.cos(a) * r0;
        const y0 = h / 2 + Math.sin(a) * r0 * 0.7;
        const x1 = w / 2 + Math.cos(a) * (r0 + len);
        const y1 = h / 2 + Math.sin(a) * (r0 + len) * 0.7;
        const g = ctx.createLinearGradient(x0, y0, x1, y1);
        g.addColorStop(0, `rgba(150,220,255,${0.05 * sp})`);
        g.addColorStop(1, 'rgba(150,220,255,0)');
        ctx.strokeStyle = g;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
      ctx.restore();
    }

    // damage vignette
    const dmg = 1 - clamp(p.health / p.maxHealth, 0, 1);
    if (dmg > 0.25) {
      const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.72);
      g.addColorStop(0, 'rgba(120,0,0,0)');
      g.addColorStop(1, `rgba(120,0,0,${(dmg - 0.25) * 0.55})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }

    // objective compass
    this.drawCompass(world);

    // radio caption
    if (radioText) {
      ctx.save();
      const maxW = Math.min(620, w - 48);
      ctx.font = '500 15px ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
      const text = radioText;
      const metrics = ctx.measureText(text);
      const tw = Math.min(maxW, metrics.width + 28);
      const x = w / 2 - tw / 2;
      const y = h - 118;
      ctx.fillStyle = 'rgba(6,10,18,0.72)';
      roundRect(ctx, x, y, tw, 34, 8);
      ctx.fill();
      ctx.strokeStyle = 'rgba(56,189,248,0.25)';
      ctx.lineWidth = 1;
      roundRect(ctx, x + 0.5, y + 0.5, tw - 1, 33, 8);
      ctx.stroke();
      ctx.fillStyle = 'rgba(226,240,255,0.92)';
      let clipped = text;
      let width = metrics.width;
      while (width > tw - 24 && clipped.length > 4) {
        clipped = clipped.slice(0, -4) + '…';
        width = ctx.measureText(clipped).width;
      }
      ctx.fillText(clipped, x + 14, y + 22);
      ctx.restore();
    }
  }

  private drawCompass(world: World): void {
    const m = world.activeMission;
    if (!m || !m.target) return;
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const cam = this.cam;
    const theta = cam.mode === 'chase' ? -Math.PI / 2 - cam.angle : 0;
    const dx = m.target.x - cam.x;
    const dy = m.target.y - cam.y;
    const sx = Math.cos(theta) * dx - Math.sin(theta) * dy;
    const sy = Math.sin(theta) * dx + Math.cos(theta) * dy;
    const zoom = cam.zoom;
    const px = w / 2 + sx * zoom;
    const py = h / 2 + sy * zoom;
    const margin = 46;
    const off = px < margin || px > w - margin || py < margin || py > h - margin;
    if (!off) return;
    const ang = Math.atan2(sy, sx);
    const rx = Math.min(w / 2 - margin, h / 2 - margin) * 0.94;
    const ax = w / 2 + Math.cos(ang) * rx * 1.15;
    const ay = h / 2 + Math.sin(ang) * rx * 0.82;
    ctx.save();
    ctx.translate(clamp(ax, margin, w - margin), clamp(ay, margin + 10, h - margin - 10));
    ctx.rotate(ang);
    ctx.fillStyle = 'rgba(56,189,248,0.9)';
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(-8, 8);
    ctx.lineTo(-3, 0);
    ctx.lineTo(-8, -8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    const d = dist({ x: m.target.x, y: m.target.y }, world.player.pos);
    ctx.fillStyle = 'rgba(220,235,255,0.8)';
    ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.round(d)} m`, clamp(ax, margin, w - margin), clamp(ay, margin, h - margin) + 26);
    ctx.textAlign = 'left';
    void lerp;
    void shade;
  }
}
