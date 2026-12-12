/** Persistent progress. Nothing here leaves the browser. */
export interface Settings {
  music: boolean;
  sfx: boolean;
  voice: boolean;
  quality: 'high' | 'low';
  touch: boolean;
}

export interface SaveData {
  bestScore: number;
  bestCash: number;
  bestRank: string;
  runs: number;
  wins: number;
  totalDrift: number;
  totalDistance: number;
  totalNearMiss: number;
  selectedCar: string;
  unlocked: string[];
  seenIntro: boolean;
  settings: Settings;
}

const KEY = 'mirage-heat-save-v1';

export const DEFAULT_SAVE: SaveData = {
  bestScore: 0,
  bestCash: 0,
  bestRank: '-',
  runs: 0,
  wins: 0,
  totalDrift: 0,
  totalDistance: 0,
  totalNearMiss: 0,
  selectedCar: 'stallion',
  unlocked: ['stallion'],
  seenIntro: false,
  settings: { music: true, sfx: true, voice: true, quality: 'high', touch: false },
};

function storage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

export function loadSave(): SaveData {
  const s = storage();
  if (!s) return { ...DEFAULT_SAVE, settings: { ...DEFAULT_SAVE.settings } };
  try {
    const raw = s.getItem(KEY);
    if (!raw) return { ...DEFAULT_SAVE, settings: { ...DEFAULT_SAVE.settings } };
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      ...DEFAULT_SAVE,
      ...parsed,
      settings: { ...DEFAULT_SAVE.settings, ...(parsed.settings ?? {}) },
      unlocked: parsed.unlocked?.length ? parsed.unlocked : ['stallion'],
    };
  } catch {
    return { ...DEFAULT_SAVE, settings: { ...DEFAULT_SAVE.settings } };
  }
}

export function writeSave(data: SaveData): void {
  const s = storage();
  if (!s) return;
  try {
    s.setItem(KEY, JSON.stringify(data));
  } catch {
    /* private mode / quota: progress is simply not kept */
  }
}

export function rankFor(score: number, cash: number): string {
  const v = score + cash * 0.5;
  if (v >= 42000) return 'S';
  if (v >= 28000) return 'A';
  if (v >= 16000) return 'B';
  if (v >= 7000) return 'C';
  return 'D';
}
