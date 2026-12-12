/** Shared types for the MIRAGE HEAT simulation. No DOM references allowed here. */

export interface Vec2 {
  x: number;
  y: number;
}

/** Drive input, normalised. throttle -1 (brake/reverse) .. +1 (full gas) */
export interface DriveInput {
  throttle: number;
  steer: number;
  handbrake: boolean;
  boost: boolean;
}

export const NO_INPUT: DriveInput = Object.freeze({
  throttle: 0,
  steer: 0,
  handbrake: false,
  boost: false,
});

export interface CarSpec {
  key: string;
  name: string;
  blurb: string;
  /** forward acceleration, world units / s^2 */
  accel: number;
  /** top speed, world units / s */
  vmax: number;
  reverseMax: number;
  brake: number;
  /** lateral grip (1/s). Higher = sticks to the road. */
  grip: number;
  /** grip while the handbrake is pulled */
  driftGrip: number;
  /** yaw rate at full steering lock, rad/s before speed scaling */
  steerRate: number;
  length: number;
  width: number;
  /** collision mass; heavier cars shove lighter ones */
  mass: number;
  hull: number;
  body: string;
  accent: string;
  neon: string;
}

export interface AABB {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type BlockKind = 'towers' | 'lowrise' | 'park' | 'lot' | 'plaza';

export interface Building {
  x: number;
  y: number;
  w: number;
  h: number;
  /** height in world units */
  height: number;
  hue: number;
  seed: number;
  /** neon sign colour, or -1 for none */
  signHue: number;
  /** index of the block it belongs to */
  block: number;
}

export interface Prop {
  kind: 'palm' | 'lamp' | 'tree' | 'bench' | 'pylon';
  x: number;
  y: number;
  seed: number;
}

export interface Block {
  i: number;
  j: number;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: BlockKind;
  buildings: Building[];
  props: Prop[];
}

export interface District {
  name: string;
  i0: number;
  j0: number;
  i1: number;
  j1: number;
}

export interface City {
  grid: number;
  spacing: number;
  roadWidth: number;
  half: number;
  worldSize: number;
  blocks: Block[];
  buildings: Building[];
  props: Prop[];
  districts: District[];
  /** east waterfront: buildings stop west of this x */
  shoreX: number;
}

export interface Node {
  i: number;
  j: number;
  x: number;
  y: number;
}

export type GameEventName =
  | 'crash'
  | 'nearMiss'
  | 'driftStart'
  | 'driftScore'
  | 'boost'
  | 'copSpawn'
  | 'copWrecked'
  | 'heatUp'
  | 'heatDown'
  | 'escaped'
  | 'missionStart'
  | 'missionComplete'
  | 'missionFail'
  | 'pickup'
  | 'deliver'
  | 'radio'
  | 'toast'
  | 'engine'
  | 'skid'
  | 'siren'
  | 'shot'
  | 'ui';

export interface GameEvent {
  name: GameEventName;
  /** 0..1 intensity where it makes sense */
  value?: number;
  text?: string;
  x?: number;
  y?: number;
}

export type MissionKind = 'reach' | 'courier' | 'survive' | 'checkpoints' | 'escape';

export interface MissionSpec {
  kind: MissionKind;
  title: string;
  brief: string;
  reward: number;
  timeLimit: number;
  heat: number;
  checkpoints?: number;
}
