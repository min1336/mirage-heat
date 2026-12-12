import { World } from './game/world';
import { Renderer } from './render/renderer';
import { SoundEngine, STATIONS } from './audio/audio';
import { CAR_SPECS, topSpeedOf } from './game/vehicle';
import { DEFAULT_LLM, llmLine, type LlmConfig } from './ai/llm';
import { loadSave, writeSave, DEFAULT_SAVE, type SaveData } from './game/progress';
import { districtAt } from './world/city';
import { clamp, clamp01 } from './core/math';
import type { DriveInput, GameEvent } from './types';

type Screen = 'title' | 'garage' | 'settings' | 'help' | 'pause' | 'result' | 'playing';
type Mode = 'run' | 'free';

const $ = <T extends HTMLElement>(sel: string): T => {
  const el = document.querySelector(sel);
  if (!el) throw new Error(`missing ${sel}`);
  return el as T;
};

const LLM_KEY = 'mirage-heat-llm-v1';

function loadLlm(): LlmConfig {
  try {
    const raw = localStorage.getItem(LLM_KEY);
    if (!raw) return { ...DEFAULT_LLM };
    return { ...DEFAULT_LLM, ...(JSON.parse(raw) as Partial<LlmConfig>) };
  } catch {
    return { ...DEFAULT_LLM };
  }
}

function saveLlm(cfg: LlmConfig): void {
  try {
    localStorage.setItem(LLM_KEY, JSON.stringify(cfg));
  } catch {
    /* ignore */
  }
}

class App {
  save: SaveData = loadSave();
  llm: LlmConfig = loadLlm();
  world: World | null = null;
  worldKey = 0;
  renderer: Renderer;
  sound = new SoundEngine();
  screen: Screen = 'title';
  mode: Mode = 'run';
  paused = false;
  private keys = new Set<string>();
  private touch = { steer: 0, gas: false, brake: false, drift: false, boost: false };
  private lastHud = 0;
  private lastFrame = performance.now();
  private acc = 0;
  private radioUntil = 0;
  private radioText: string | null = null;
  private llmPending = false;
  private ended = false;
  private toastUntil = 0;
  private autopilot: ((dt: number) => DriveInput) | null = null;
  private pausedLoop = false;
  private padDrift = false;
  private padBoost = false;
  private backTo: Screen = 'title';

  private qualityPinned = false;

  constructor() {
    const pinned = new URLSearchParams(location.search).get('quality');
    if (pinned === 'high' || pinned === 'low') {
      this.save.settings.quality = pinned;
      this.qualityPinned = true;
    }
    const canvas = $<HTMLCanvasElement>('#game');
    const mini = $<HTMLCanvasElement>('#minimap');
    this.renderer = new Renderer(canvas, mini);
    this.renderer.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.bindScreens();
    this.bindInput();
    this.applySettings();
    this.renderGarage();
    this.refreshBest();
    window.addEventListener('resize', () => this.resize());
    this.resize();
    requestAnimationFrame((t) => this.frame(t));
    setTimeout(() => $('#loading').classList.add('hidden'), 420);
    window.addEventListener('blur', () => {
      if (this.screen === 'playing' && !this.paused) this.pause();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.screen === 'playing' && !this.paused) this.pause();
    });
  }

  // -----------------------------------------------------------------------
  // screens
  // -----------------------------------------------------------------------

  private show(name: Screen | null): void {
    for (const id of ['title', 'garage', 'settings', 'help', 'pause', 'result']) {
      const el = document.getElementById(id);
      if (el) el.classList.toggle('on', id === name);
    }
    const hud = $('#hud');
    hud.classList.toggle('on', this.screen === 'playing' || name === 'pause');
    $('#touch').classList.toggle('on', this.canvasTouchActive() && (name === null || name === 'pause'));
  }

  private bindScreens(): void {
    $('#btn-run').addEventListener('click', () => this.start('run'));
    $('#btn-run-2').addEventListener('click', () => this.start('run'));
    $('#btn-free').addEventListener('click', () => this.start('free'));
    $('#btn-garage').addEventListener('click', () => {
      this.renderGarage();
      this.screen = 'garage';
      this.show('garage');
    });
    $('#btn-settings').addEventListener('click', () => {
      this.backTo = 'title';
      this.screen = 'settings';
      this.show('settings');
    });
    $('#btn-help').addEventListener('click', () => {
      this.screen = 'help';
      this.show('help');
    });
    document.querySelectorAll('[data-back]').forEach((b) =>
      b.addEventListener('click', () => {
        if (this.backTo === 'pause' && this.world) {
          this.backTo = 'title';
          this.screen = 'pause';
          this.show('pause');
          return;
        }
        this.screen = 'title';
        this.show('title');
        this.refreshBest();
      })
    );
    $('#btn-resume').addEventListener('click', () => this.resume());
    $('#btn-restart').addEventListener('click', () => {
      this.paused = false;
      this.start(this.mode);
    });
    $('#btn-pause-settings').addEventListener('click', () => {
      this.backTo = 'pause';
      this.screen = 'settings';
      this.show('settings');
    });
    $('#btn-quit').addEventListener('click', () => {
      this.paused = false;
      this.world = null;
      this.screen = 'title';
      this.show('title');
      this.refreshBest();
      this.sound.setStation(0);
    });
    $('#btn-retry').addEventListener('click', () => this.start('run'));
    $('#btn-result-free').addEventListener('click', () => this.start('free'));
    $('#btn-result-menu').addEventListener('click', () => {
      this.world = null;
      this.screen = 'title';
      this.show('title');
      this.refreshBest();
    });
    $('#btn-reset').addEventListener('click', () => {
      this.save = { ...DEFAULT_SAVE, settings: { ...DEFAULT_SAVE.settings } };
      writeSave(this.save);
      this.applySettings();
      this.renderGarage();
      this.refreshBest();
      this.toast('PROGRESS RESET');
    });

    // settings switches
    document.querySelectorAll<HTMLElement>('[data-toggle]').forEach((el) => {
      el.addEventListener('click', () => {
        const key = el.dataset.toggle!;
        const on = !el.classList.contains('on');
        el.classList.toggle('on', on);
        if (key === 'music') this.save.settings.music = on;
        if (key === 'sfx') this.save.settings.sfx = on;
        if (key === 'voice') this.save.settings.voice = on;
        if (key === 'quality') this.save.settings.quality = on ? 'high' : 'low';
        if (key === 'touch') this.save.settings.touch = on;
        if (key === 'camera') this.renderer.cam.mode = on ? 'chase' : 'top';
        if (key === 'llm') {
          this.llm.enabled = on;
          saveLlm(this.llm);
          $('#llm-status').textContent = on
            ? 'BYOK active — the local engine is the fallback.'
            : 'Offline persona engine is active.';
        }
        writeSave(this.save);
        this.applySettings();
      });
    });
    const keyField = $<HTMLInputElement>('#llm-key');
    const MASK = '••••••••';
    keyField.addEventListener('focus', () => {
      if (keyField.value === MASK) keyField.value = '';
    });
    const applyLlm = () => {
      const typed = keyField.value.trim();
      const cfg: LlmConfig = {
        ...this.llm,
        endpoint: $<HTMLInputElement>('#llm-endpoint').value.trim() || DEFAULT_LLM.endpoint,
        model: $<HTMLInputElement>('#llm-model').value.trim() || DEFAULT_LLM.model,
        apiKey: typed && typed !== MASK ? typed : this.llm.apiKey,
      };
      this.llm = cfg;
      saveLlm(cfg);
      keyField.value = cfg.apiKey ? MASK : '';
    };
    for (const id of ['#llm-endpoint', '#llm-model', '#llm-key']) {
      $(id).addEventListener('change', applyLlm);
    }
  }

  private canvasTouchActive(): boolean {
    return this.save.settings.touch || matchMedia('(pointer: coarse)').matches;
  }

  private applySettings(): void {
    this.sound.musicOn = this.save.settings.music;
    this.sound.sfxOn = this.save.settings.sfx;
    this.sound.voiceOn = this.save.settings.voice;
    if (this.sound.running) {
      this.sound.setMusic(this.save.settings.music);
      this.sound.setSfx(this.save.settings.sfx);
    }
    this.renderer.cam.mode = this.save.settings.quality === 'low' ? this.renderer.cam.mode : this.renderer.cam.mode;
    const set = (key: string, on: boolean) => {
      const el = document.querySelector<HTMLElement>(`[data-toggle="${key}"]`);
      if (el) el.classList.toggle('on', on);
    };
    set('music', this.save.settings.music);
    set('sfx', this.save.settings.sfx);
    set('voice', this.save.settings.voice);
    set('quality', this.save.settings.quality === 'high');
    set('touch', this.save.settings.touch);
    set('camera', this.renderer.cam.mode === 'chase');
    set('llm', this.llm.enabled);
    ($<HTMLInputElement>('#llm-endpoint')).value = this.llm.endpoint;
    ($<HTMLInputElement>('#llm-model')).value = this.llm.model;
    ($<HTMLInputElement>('#llm-key')).value = this.llm.apiKey ? '••••••••' : '';
    this.resize();
  }

  private resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.resize(w, h, window.devicePixelRatio || 1, this.save.settings.quality);
  }

  private refreshBest(): void {
    const s = this.save;
    const el = $('#best-line');
    if (s.runs === 0) {
      el.textContent = 'BEST — · NO RUNS YET';
    } else {
      el.textContent = `BEST ${s.bestRank} · ${s.bestScore.toLocaleString('en-US')} PTS · ${s.wins} WIN${s.wins === 1 ? '' : 'S'} · ${s.runs} RUN${s.runs === 1 ? '' : 'S'}`;
    }
  }

  private renderGarage(): void {
    const wrap = $('#cars');
    wrap.innerHTML = '';
    for (const car of CAR_SPECS) {
      const unlocked = this.save.unlocked.includes(car.key);
      const card = document.createElement('button');
      card.className = `car-card${this.save.selectedCar === car.key ? ' sel' : ''}${unlocked ? '' : ' locked'}`;
      card.disabled = !unlocked;
      card.innerHTML = `
        <h3 style="color:${car.body}">${car.name}</h3>
        <div class="blurb">${car.blurb}</div>
        <div class="stats">
          <span>TOP SPEED ${Math.round(topSpeedOf(car) * 0.36)} KM/H</span><i><b style="width:${clamp01((topSpeedOf(car) - 300) / 200) * 100}%"></b></i>
          <span>ACCEL ${Math.round(car.accel)}</span><i><b style="width:${clamp01((car.accel - 90) / 100) * 100}%"></b></i>
          <span>GRIP ${car.grip.toFixed(1)}</span><i><b style="width:${clamp01((car.grip - 5) / 5) * 100}%"></b></i>
        </div>
        ${unlocked ? '' : `<div class="lock">LOCKED · ${car.key === 'bruiser' ? 'FINISH A RUN (RANK C+)' : 'REACH RANK A'}</div>`}
      `;
      card.addEventListener('click', () => {
        if (!unlocked) return;
        this.save.selectedCar = car.key;
        writeSave(this.save);
        this.renderGarage();
        this.sound.blip(760, 0.08);
      });
      wrap.appendChild(card);
    }
  }

  // -----------------------------------------------------------------------
  // input
  // -----------------------------------------------------------------------

  private bindInput(): void {
    window.addEventListener('keydown', (e) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (this.keys.has(k)) return;
      this.keys.add(k);
      if (k === 'escape') {
        if (this.screen === 'playing' && !this.paused) this.pause();
        else if (this.screen === 'pause') this.resume();
        else if (this.screen === 'settings' || this.screen === 'help' || this.screen === 'garage') {
          this.screen = 'title';
          this.show('title');
        }
      }
      if (k === 'm') this.toggleMute();
      if (k === 'f3') {
        e.preventDefault();
        $('#debug').classList.toggle('on');
      }
      if (k === 'c' && this.world) {
        this.renderer.cam.mode = this.renderer.cam.mode === 'chase' ? 'top' : 'chase';
        this.save.settings.quality === 'low'; // no-op keeps the shape of settings
        this.toast(this.renderer.cam.mode === 'chase' ? 'CAMERA · ROTATE' : 'CAMERA · NORTH-UP');
      }
      if ((k === 'q' || k === 'e') && this.sound.running) {
        const name = this.sound.cycleStation(k === 'e' ? 1 : -1);
        $('#station').textContent = name;
        $('#gear').textContent = `D · ${name}`;
        this.toast(`RADIO · ${name}`);
      }
      if (k === 'enter' && (this.screen === 'title' || this.screen === 'result')) this.start('run');
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));

    // touch stick
    const stick = $('#stick');
    const knob = stick.querySelector('i') as HTMLElement;
    let stickId: number | null = null;
    const moveStick = (ev: PointerEvent) => {
      const r = stick.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const dx = clamp((ev.clientX - cx) / (r.width * 0.42), -1, 1);
      const dy = clamp((ev.clientY - cy) / (r.height * 0.42), -1, 1);
      this.touch.steer = Math.abs(dx) > 0.12 ? dx : 0;
      knob.style.transform = `translate(${dx * 26}px, ${dy * 26}px)`;
    };
    stick.addEventListener('pointerdown', (e) => {
      stickId = e.pointerId;
      stick.setPointerCapture(e.pointerId);
      moveStick(e);
    });
    stick.addEventListener('pointermove', (e) => {
      if (stickId === e.pointerId) moveStick(e);
    });
    const endStick = () => {
      stickId = null;
      this.touch.steer = 0;
      knob.style.transform = 'translate(0,0)';
    };
    stick.addEventListener('pointerup', endStick);
    stick.addEventListener('pointercancel', endStick);

    document.querySelectorAll<HTMLElement>('.pedal').forEach((p) => {
      const key = p.dataset.pedal!;
      const on = (e: PointerEvent) => {
        e.preventDefault();
        p.classList.add('active');
        if (key === 'gas') this.touch.gas = true;
        if (key === 'brake') this.touch.brake = true;
        if (key === 'drift') this.touch.drift = true;
        if (key === 'boost') this.touch.boost = true;
      };
      const off = () => {
        p.classList.remove('active');
        if (key === 'gas') this.touch.gas = false;
        if (key === 'brake') this.touch.brake = false;
        if (key === 'drift') this.touch.drift = false;
        if (key === 'boost') this.touch.boost = false;
      };
      p.addEventListener('pointerdown', on);
      p.addEventListener('pointerup', off);
      p.addEventListener('pointercancel', off);
      p.addEventListener('pointerleave', off);
    });
  }

  private toggleMute(): void {
    const on = !(this.save.settings.music || this.save.settings.sfx);
    this.save.settings.music = on;
    this.save.settings.sfx = on;
    writeSave(this.save);
    this.applySettings();
    this.toast(on ? 'SOUND ON' : 'MUTED');
  }

  private readInput(): DriveInput {
    if (this.autopilot) return this.autopilot(1 / 60);
    const k = this.keys;
    let throttle = 0;
    let steer = 0;
    if (k.has('w') || k.has('arrowup')) throttle += 1;
    if (k.has('s') || k.has('arrowdown')) throttle -= 1;
    if (k.has('d') || k.has('arrowright')) steer += 1;
    if (k.has('a') || k.has('arrowleft')) steer -= 1;
    if (this.touch.gas) throttle += 1;
    if (this.touch.brake) throttle -= 1;
    steer += this.touch.steer;

    // gamepad
    const pads = navigator.getGamepads?.() ?? [];
    for (const pad of pads) {
      if (!pad) continue;
      const ax = pad.axes[0] ?? 0;
      if (Math.abs(ax) > 0.15) steer += ax;
      const rt = pad.buttons[7]?.value ?? 0;
      const lt = pad.buttons[6]?.value ?? 0;
      if (rt > 0.05) throttle += rt;
      if (lt > 0.05) throttle -= lt;
      this.padDrift = pad.buttons[0]?.pressed ?? false;
      this.padBoost = pad.buttons[2]?.pressed ?? false;
    }

    return {
      throttle: clamp(throttle, -1, 1),
      steer: clamp(steer, -1, 1),
      handbrake: k.has(' ') || this.touch.drift || this.padDrift,
      boost: k.has('shift') || this.touch.boost || this.padBoost,
    };
  }

  // -----------------------------------------------------------------------
  // run lifecycle
  // -----------------------------------------------------------------------

  start(mode: Mode, seed?: number, car?: string): void {
    this.sound.start();
    const s = seed ?? ((Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0);
    this.worldKey++;
    this.world = new World(s, car ?? this.save.selectedCar, mode);
    this.mode = mode;
    this.renderer.reset(this.world.player.pos);
    this.paused = false;
    this.ended = false;
    this.acc = 0;
    this.radioText = null;
    this.radioUntil = 0;
    this.screen = 'playing';
    this.show(null);
    this.sound.setStation(mode === 'run' ? 0 : 1);
    $('#station').textContent = STATIONS[mode === 'run' ? 0 : 1].name;
    $('#gear').textContent = `D · ${STATIONS[mode === 'run' ? 0 : 1].name}`;
    const hud = $('#hud');
    hud.classList.add('on');
    $('#touch').classList.toggle('on', this.canvasTouchActive());
    this.toast(mode === 'run' ? 'NIGHT RUN' : 'FREE ROAM');
  }

  private pause(): void {
    if (!this.world) return;
    this.paused = true;
    this.screen = 'pause';
    this.show('pause');
    this.sound.suspend();
  }

  private resume(): void {
    this.paused = false;
    this.screen = 'playing';
    this.show(null);
    this.sound.resume();
    this.lastFrame = performance.now();
  }

  private finishRun(): void {
    const w = this.world;
    if (!w || !w.result || this.ended) return;
    this.ended = true;
    this.screen = 'result';
    const r = w.result;
    const s = this.save;
    s.runs += 1;
    if (r.reason === 'RUN COMPLETE') s.wins += 1;
    s.totalDrift += Math.round(r.drift);
    s.totalDistance += Math.round(r.distance);
    s.totalNearMiss += r.nearMisses;
    const newBest = r.score > s.bestScore;
    if (newBest) {
      s.bestScore = r.score;
      s.bestRank = r.rank;
    }
    let unlocked: string | null = null;
    if (!s.unlocked.includes('bruiser') && (r.missions >= 2 || r.rank !== 'D')) {
      s.unlocked.push('bruiser');
      unlocked = 'BRUISER V8';
    }
    if (!s.unlocked.includes('wraith') && (r.rank === 'S' || r.rank === 'A' || s.wins >= 2)) {
      s.unlocked.push('wraith');
      unlocked = 'WRAITH X';
    }
    writeSave(s);

    $('#result-reason').textContent = r.reason;
    $('#result-rank').textContent = r.rank;
    $('#result-title').textContent =
      r.reason === 'RUN COMPLETE' ? 'NIGHT SURVIVED' : r.reason === 'WRECKED' ? 'CAR IS DONE' : 'NIGHT OVER';
    $('#r-score').textContent = r.score.toLocaleString('en-US');
    $('#r-cash').textContent = `$${r.cash.toLocaleString('en-US')}`;
    $('#r-missions').textContent = `${r.missions}/4`;
    $('#r-drift').textContent = Math.round(r.drift).toLocaleString('en-US');
    $('#r-near').textContent = String(r.nearMisses);
    $('#r-crash').textContent = String(r.crashes);
    $('#result-best').textContent = newBest
      ? 'NEW PERSONAL BEST.'
      : `BEST ${this.save.bestRank} · ${this.save.bestScore.toLocaleString('en-US')} PTS`;
    if (unlocked) this.toast(`NEW CAR UNLOCKED · ${unlocked}`);
    this.show('result');
    this.refreshBest();
    this.sound.blip(r.rank === 'S' ? 880 : 520, 0.14);
  }

  private toast(text: string): void {
    const el = $('#toast');
    el.textContent = text;
    el.classList.add('on');
    this.toastUntil = performance.now() + 2600;
  }

  // -----------------------------------------------------------------------
  // loop
  // -----------------------------------------------------------------------

  private frame(now: number): void {
    const rawDt = Math.min(0.1, Math.max(0, (now - this.lastFrame) / 1000));
    this.lastFrame = now;
    this.lastFps = this.lastFps * 0.92 + (rawDt > 0 ? 1 / rawDt : 60) * 0.08;
    const w = this.world;
    if (w) {
      if (!this.paused && this.screen === 'playing' && !this.pausedLoop) {
        this.acc += rawDt;
        let steps = 0;
        while (this.acc >= 1 / 60 && steps < 6) {
          w.update(1 / 60, this.readInput());
          this.acc -= 1 / 60;
          steps++;
        }
        this.consumeEvents(w.drainEvents());
      }
      this.renderer.updateCamera(w, rawDt);
      this.renderer.draw(w, rawDt, this.radioText && now < this.radioUntil ? this.radioText : null);
      if (!this.paused && this.screen === 'playing') {
        this.updateHud(now, rawDt);
        this.checkPerf(rawDt);
        this.sound.update(
          {
            speed: w.player.speed,
            vmax: w.player.spec.vmax,
            throttle: w.player.forwardSpeed > 0 ? 1 : 0,
            drifting: w.player.drifting,
            nitro: w.player.boosting,
            copDistance: nearestCop(w),
            heat: w.heat,
            paused: false,
          },
          rawDt
        );
      }
      if (w.state !== 'playing' && !this.ended) this.finishRun();
    } else {
      // attract-mode render of an empty night, so the title has a live background
      this.attract(rawDt);
    }
    if (now > this.toastUntil) $('#toast').classList.remove('on');
    requestAnimationFrame((t) => this.frame(t));
  }

  private attractTime = 0;
  private attract(dt: number): void {
    // a slow cinematic pan over a live city behind the title
    if (!this.attractWorld) this.attractWorld = new World(20261212, 'stallion', 'free');
    const w = this.attractWorld;
    w.update(dt, { throttle: 0, steer: 0, handbrake: true, boost: false });
    this.attractTime += dt;
    const a = this.attractTime;
    const cam = this.renderer.cam;
    cam.x = w.city.spacing * 4.4 + Math.sin(a * 0.11) * 340;
    cam.y = w.city.spacing * 4.3 + Math.cos(a * 0.09) * 300;
    cam.angle = Math.sin(a * 0.045) * 0.55;
    cam.zoom = 0.52 + Math.sin(a * 0.06) * 0.06;
    this.renderer.draw(w, dt, null);

    if (Math.floor(a) % 7 === 0) {
      w.setHeat(0);
    }
  }

  private attractWorld: World | null = null;

  private consumeEvents(events: GameEvent[]): void {
    if (!events.length) return;
    this.renderer.handleEvents(this.world!, events);
    for (const e of events) {
      if (e.name === 'crash') this.sound.crash(clamp01((e.value ?? 100) / 400));
      if (e.name === 'nearMiss') this.sound.whoosh();
      if (e.name === 'boost') this.sound.boost();
      if (e.name === 'radio' && e.text) {
        const [speaker, ...rest] = e.text.split(': ');
        this.radioText = rest.join(': ');
        this.radioUntil = performance.now() + 7200;
        this.sound.say(this.radioText, speaker);
        this.tryLlm(speaker);
      }
      if (e.name === 'toast' && e.text) this.toast(e.text);
      if (e.name === 'missionComplete') this.sound.blip(720, 0.12);
      if (e.name === 'missionFail') this.sound.blip(180, 0.14);
      if (e.name === 'heatUp') this.sound.blip(300, 0.1);
    }
  }

  /** Ask the player's own model for a better line, in the background. */
  private tryLlm(speaker: string): void {
    const w = this.world;
    if (!w || !this.llm.enabled || !this.llm.apiKey || this.llmPending) return;
    const brief = w.lastBrief;
    if (!brief) return;
    this.llmPending = true;
    void llmLine(this.llm, brief)
      .then((text) => {
        this.llmPending = false;
        if (!text || !this.sound.running) return;
        this.world?.useLlmLine(text, speaker);
        this.radioText = text;
        this.radioUntil = performance.now() + 7200;
        this.sound.say(text, speaker);
      })
      .catch(() => {
        this.llmPending = false;
      });
  }

  private lastFps = 60;
  private perfTime = 0;
  private perfFrames = 0;

  /** if a device cannot hold 40 fps, quietly drop to the cheap renderer */
  private checkPerf(dt: number): void {
    if (this.qualityPinned || this.screen !== 'playing' || this.save.settings.quality !== 'high') return;
    this.perfTime += dt;
    this.perfFrames += 1;
    if (this.perfTime < 6) return;
    const fps = this.perfFrames / this.perfTime;
    this.perfTime = 0;
    this.perfFrames = 0;
    if (fps < 34) {
      this.save.settings.quality = 'low';
      writeSave(this.save);
      this.resize();
      this.toast('PERFORMANCE MODE · QUALITY LOW');
    }
  }

  private updateHud(now: number, dt: number): void {
    const w = this.world!;
    const p = w.player;
    $('#speed').textContent = String(Math.round(p.speed * 0.36));
    ($('#nitro').firstElementChild as HTMLElement).style.width = `${Math.round(p.nitro * 100)}%`;
    ($('#obj-bar')).style.width = `${Math.round(w.missions.progress() * 100)}%`;

    const combo = $('#combo');
    const active = p.drifting && p.speed > 120;
    combo.classList.toggle('on', active);
    if (active) {
      (combo.querySelector('b') as HTMLElement).textContent = `x${w.combo.toFixed(1)}`;
    }
    if (now - this.lastHud < 90) return;
    this.lastHud = now;

    $('#cash').innerHTML = `$${Math.round(w.cash).toLocaleString('en-US')}<small>CASH</small>`;
    $('#scoreline').textContent = `SCORE ${Math.round(w.score).toLocaleString('en-US')} · x${w.combo.toFixed(1)}`;
    const stars = $('#heat').children;
    for (let i = 0; i < stars.length; i++) stars[i].classList.toggle('on', i < w.heat);

    const m = w.activeMission;
    const tag = $('#obj-tag');
    const title = $('#obj-title');
    const sub = $('#obj-sub');
    if (w.mode === 'free') {
      tag.textContent = 'FREE ROAM · NO CLOCK';
      title.textContent = 'THE CITY IS YOURS';
      sub.textContent = 'Drive, drift, and get noticed. The director is still watching.';
      $('#objective').classList.remove('warn');
    } else if (w.intermission > 0) {
      tag.textContent = 'NIGHT RUN · JOB CLEAR';
      title.textContent = 'PAID. NEXT JOB IN A MOMENT';
      sub.textContent = `$${Math.round(w.cash).toLocaleString('en-US')} banked · stay off the clock`;
      $('#objective').classList.remove('warn');
    } else if (m) {
      tag.textContent = `NIGHT RUN · 0${Math.min(4, w.missionIndex + 1)} / 04`;
      title.textContent = w.objective;
      const t = Math.max(0, Math.ceil(m.timeLeft));
      sub.textContent =
        m.phase === 'survive'
          ? `${t}s left · stay alive`
          : `${m.spec.brief} · ${t}s`;
      $('#objective').classList.toggle('warn', m.timeLeft < 10);
    }
    $('#district').textContent = districtAt(w.city, p.pos).name;
    const dbg = $('#debug');
    if (dbg.classList.contains('on')) {
      const d = w.debugInfo();
      const fps = Math.round(this.lastFps);
      dbg.innerHTML =
        `<b>AI DIRECTOR</b> pressure ${d.pressure} · tension ${d.tension} · aggression ${d.aggression}<br>` +
        `rain ${d.rain} · traffic ${d.traffic} · cops ${d.cops} · heat ${d.heat} · skill ${d.skill}<br>` +
        `mission ${d.mission} · ${d.timeLeft}s · escape ${d.escape}s<br>` +
        `render ${fps} fps · ${this.save.settings.quality}`;
    }
    void dt;
  }

  /** Test + automation surface. Kept intentionally small. */
  api() {
    return {
      start: (mode: Mode, seed?: number, car?: string) => this.start(mode, seed, car),
      world: () => this.world,
      snapshot: () => this.world?.snapshot() ?? null,
      pauseLoop: (v: boolean) => {
        this.pausedLoop = v;
      },
      step: (frames: number, input?: Partial<DriveInput>) => {
        const w = this.world;
        if (!w) return null;
        const base = this.readInput();
        for (let i = 0; i < frames; i++) {
          w.update(1 / 60, { ...base, ...(input ?? {}) });
          this.consumeEvents(w.drainEvents());
        }
        return w.snapshot();
      },
      teleport: (x: number, y: number, heading = 0) => {
        this.world?.player.place({ x, y }, heading);
      },
      setHeat: (n: number) => this.world?.setHeat(n),
      autopilot: (fn: ((dt: number) => DriveInput) | null) => {
        this.autopilot = fn;
      },
      screen: () => this.screen,
      render: () => {
        if (this.world) {
          this.renderer.updateCamera(this.world, 1 / 60);
          this.renderer.draw(this.world, 1 / 60, null);
        }
      },
      finishRunNow: () => this.finishRun(),
      city: () => this.world?.city,
      camera: () => this.renderer.cam,
      quality: (q: 'high' | 'low') => {
        this.save.settings.quality = q;
        this.resize();
        this.renderer.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1, q);
      },
      bloom: (on: boolean) => {
        (this.renderer as unknown as { bloomEnabled: boolean }).bloomEnabled = on;
      },
    };
  }
}

function nearestCop(w: World): number {
  let best = Infinity;
  for (const c of w.cops) {
    if (c.v.wrecked) continue;
    const d = Math.hypot(c.v.pos.x - w.player.pos.x, c.v.pos.y - w.player.pos.y);
    if (d < best) best = d;
  }
  return best;
}

const app = new App();
(window as unknown as { __MIRAGE: unknown }).__MIRAGE = app.api();
