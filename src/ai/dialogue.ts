import { Rng } from '../core/rng';
import { clamp } from '../core/math';

/**
 * Persona engine.
 *
 * A small generative system, not a canned list: each line is composed from a
 * setup + an observation filled with live telemetry + an optional kicker, and
 * four personas are chosen by context and mood. It remembers what it just said
 * so it doesn't repeat itself, and it is seeded, so a replay says the same
 * things. When a BYOK model is configured (see llm.ts) the radio can hand the
 * same context to it instead, and fall back here when the call fails.
 */

export type Speaker = 'MOTH' | 'VOLT' | 'DISPATCH' | 'MARISOL' | 'TITO';
export type LineKind =
  | 'runStart'
  | 'missionStart'
  | 'missionComplete'
  | 'missionFail'
  | 'crash'
  | 'drift'
  | 'nearMiss'
  | 'wantedUp'
  | 'wantedDown'
  | 'escaped'
  | 'pickup'
  | 'lowTime'
  | 'idle'
  | 'heatHigh'
  | 'wrecked'
  | 'callIn'
  | 'radioBumper';

export interface LineContext {
  kind: LineKind;
  street: string;
  district: string;
  speed: number;
  cash: number;
  heat: number;
  carName: string;
  missionTitle?: string;
  value?: number;
}

export interface Line {
  speaker: Speaker;
  text: string;
}

const SLOTS = /\{(\w+)\}/g;

function fmt(ctx: LineContext, key: string): string {
  switch (key) {
    case 'street':
      return ctx.street;
    case 'district':
      return ctx.district;
    case 'speed':
      return `${Math.round(ctx.speed * 0.36)} KM/H`;
    case 'cash':
      return `$${Math.round(ctx.cash).toLocaleString('en-US')}`;
    case 'car':
      return ctx.carName;
    case 'heat':
      return `${ctx.heat} STAR${ctx.heat === 1 ? '' : 'S'}`;
    case 'mission':
      return ctx.missionTitle ?? 'the job';
    case 'value':
      return ctx.value !== undefined ? Math.round(ctx.value).toLocaleString('en-US') : '0';
    default:
      return '';
  }
}

function fill(text: string, ctx: LineContext): string {
  return text.replace(SLOTS, (_m, key: string) => fmt(ctx, key));
}

type Beat = string[];

const MOTH: Record<string, Beat[]> = {
  runStart: [
    ['Engine is warm, {car}. {district} is yours for one night.', 'Do not make me regret the keys.'],
    ['One night, four jobs, one car. It is a {car}.', 'Try to bring it back with the paint on.'],
    ['You want to be somebody in this city?', 'Then drive like the city owes you.'],
  ],
  missionStart: [
    ['Job is live: {mission}.', 'Clock is running, {street}.'],
    ['{mission}. The buyer is already nervous.', 'Move.'],
    ['Listen. {mission}.', 'No heroics, no headlines. Just the drop.'],
  ],
  missionComplete: [
    ['Clean. {cash} is yours.', 'Do not spend it in one club.'],
    ['That is how it is done.', 'Next one is bigger. Try to stay alive for it.'],
    ['Paid. {street} is still talking about it.', 'Let them talk.'],
  ],
  missionFail: [
    ['You had it.', 'And then you did not.'],
    ['That was not the plan.', 'The plan is now: survive the conversation with me.'],
  ],
  crash: [
    ['That was a {value} dollar panel.', 'You are paying for it out of your cut.'],
    ['The wall did not move, {car}.', '{speed} is not a personality.'],
    ['I heard that from three blocks away.', 'On {street}. Everyone heard it.'],
    ['Beautiful.', 'You just turned a car into a rumour.'],
  ],
  drift: [
    ['Sideways on {street} at {speed}.', 'Show-off.'],
    ['That is a lot of angle for a courier.', 'Keep it.'],
    ['The tyres are screaming louder than the radio.', 'I like it.'],
  ],
  nearMiss: [
    ['You missed that pedestrian.', 'They will remember it longer than you will.'],
    ['Close. Too close.', 'This city has enough ghosts.'],
  ],
  wantedUp: [
    ['{heat} now.', 'You are officially interesting to the police.'],
    ['They called it in on {street}.', 'Lose them before the chopper comes.'],
  ],
  wantedDown: [
    ['They lost the plate.', 'Stay boring for a minute.'],
  ],
  escaped: [
    ['You lost them.', 'I did not think you had that in you.'],
    ['Clean tail. Clean night.', 'Do not get comfortable.'],
  ],
  pickup: [
    ['Package secured.', 'Do not open it. Do not weigh it. Just drive.'],
  ],
  lowTime: [
    ['Clock is bleeding, {car}.', '{mission}. Move.'],
  ],
  heatHigh: [
    ['{heat}. Every unit in this city is awake.', 'You have maybe one corner left.'],
  ],
  wrecked: [
    ['That car is done.', 'So is the night, unless you can walk.'],
  ],
  idle: [
    ['You are parked on {street}.', 'This is not a sightseeing city.'],
    ['Engine is running. Your career is not.', 'Drive.'],
  ],
  radioBumper: [
    ['MOTH on the line.', 'Back to the night.'],
  ],
  callIn: [
    ['Caller says you drifted {street} like it was a religion.', 'I told them it was Tuesday.'],
    ['Somebody on {street} filmed you.', 'You are trending in {district}.'],
  ],
};

const VOLT: Record<string, Beat[]> = {
  runStart: [
    ['Good evening, Mirage.', 'The city is wet, the lanes are optional, and the night is long.'],
  ],
  missionStart: [
    ['We have a driver on the move.', '{mission}, live on Neon FM.'],
  ],
  missionComplete: [
    ['Paid in full, baby.', '{cash} and a story for the grandkids.'],
  ],
  drift: [
    ['Angle! Angle! Angle!', 'That is {speed} of pure disrespect on {street}.'],
    ['Tyres on fire, heart on ice.', 'Neon FM, where the road rules are suggestions.'],
    ['Somebody get that driver a record deal.', 'No, get them brakes.'],
  ],
  crash: [
    ['Ouch. That is going to leave a mark on the insurance and the soul.', 'On {street}, folks.'],
  ],
  nearMiss: [
    ['Did you see that?', 'That pedestrian is still doing the math on their life.'],
  ],
  wantedUp: [
    ['{heat}, and the sky is getting louder.', 'Mirage, we have a chase.'],
  ],
  escaped: [
    ['And the night goes quiet.', 'They lost them at {street}.'],
  ],
  heatHigh: [
    ['{heat}! The whole department is listening to this station right now.', 'No pressure.'],
  ],
  callIn: [
    ['Line one, you are on Neon FM.', 'They want to know if that was you on {street}. It was.'],
    ['This one is from {district}: "who taught that driver to park like that?"', 'Nobody. That is the point.'],
  ],
  idle: [
    ['Still parked on {street}, folks.', 'Even the palm trees are getting impatient.'],
  ],
  radioBumper: [
    ['You are on Neon FM, 98.6, the only station that admits the city is fictional.', 'More after this.'],
  ],
};

const DISPATCH: Record<string, Beat[]> = {
  wantedUp: [
    ['All units, all units.', 'Suspect in a {car} heading through {street}. {heat}.'],
    ['We have a failure to yield on {street}.', 'Suspect is driving a {car}.'],
  ],
  heatHigh: [
    ['Air one, keep the light on them.', 'Ground units, box them at the next intersection.'],
    ['Suspect is at {speed}.', 'Do not engage alone.'],
  ],
  escaped: [
    ['...Dispatch, I lost visual.', 'Repeat, I lost them near {street}.'],
  ],
  missionFail: [
    ['Suspect is down, {street}.', 'Send a tow.'],
  ],
  wantedDown: [
    ['Suspect is cold. Hold positions.', 'We will pick them up another night.'],
  ],
};

const MARISOL: Record<string, Beat[]> = {
  callIn: [
    ['Hi, is this the station?', 'I just saw a car go past my window sideways on {street}. It was beautiful and I am angry about it.'],
    ['I want to report a crime.', 'It was not a crime. It was art. On {street}.'],
  ],
  idle: [
    ['My cousin says you can get anything on {street}.', 'I said, honey, not a clean getaway.'],
  ],
};

const TITO: Record<string, Beat[]> = {
  callIn: [
    ['Yo, put the driver on.', 'I bet they cannot do that again on {street}.'],
    ['Neon FM, my brother drives a cab and he says the driver is crazy.', 'I say the driver is the only honest person in {district}.'],
  ],
  drift: [
    ['That is not driving, that is dancing.', 'Somebody put {street} on the map.'],
  ],
};

const POOLS: Record<Speaker, Record<string, Beat[]>> = {
  MOTH,
  VOLT,
  DISPATCH,
  MARISOL,
  TITO,
};

const SPEAKER_BY_KIND: Record<LineKind, Speaker[]> = {
  runStart: ['MOTH', 'VOLT'],
  missionStart: ['MOTH', 'VOLT'],
  missionComplete: ['MOTH', 'VOLT'],
  missionFail: ['MOTH', 'DISPATCH'],
  crash: ['MOTH', 'VOLT'],
  drift: ['VOLT', 'MOTH', 'TITO'],
  nearMiss: ['MOTH', 'VOLT'],
  wantedUp: ['DISPATCH', 'VOLT'],
  wantedDown: ['DISPATCH', 'MOTH'],
  escaped: ['MOTH', 'VOLT', 'DISPATCH'],
  pickup: ['MOTH'],
  lowTime: ['MOTH'],
  idle: ['MOTH', 'VOLT', 'MARISOL'],
  heatHigh: ['DISPATCH', 'VOLT', 'MOTH'],
  wrecked: ['MOTH'],
  callIn: ['MARISOL', 'TITO', 'VOLT'],
  radioBumper: ['VOLT', 'MOTH'],
};

export class PersonaEngine {
  private rng: Rng;
  private recent: string[] = [];
  mood = 0;

  constructor(seed = 7) {
    this.rng = new Rng(seed);
  }

  /** React to what the player just did; the mood colours later lines. */
  observe(kind: LineKind): void {
    const boost: Partial<Record<LineKind, number>> = {
      drift: 0.12,
      nearMiss: 0.06,
      missionComplete: 0.3,
      missionFail: -0.35,
      crash: -0.22,
      wrecked: -0.5,
      escaped: 0.25,
    };
    this.mood = clamp(this.mood + (boost[kind] ?? 0), -1, 1);
  }

  line(ctx: LineContext): Line {
    const speakers = SPEAKER_BY_KIND[ctx.kind] ?? ['MOTH'];
    // angry fixer is more likely to talk after a crash; happy one after a drift
    let speaker = this.rng.pick(speakers);
    if (ctx.kind === 'drift' && this.mood > 0.3 && this.rng.chance(0.5)) speaker = 'VOLT';
    if (ctx.kind === 'crash' && this.mood < -0.3) speaker = 'MOTH';

    const pool = POOLS[speaker][ctx.kind] ?? POOLS.MOTH[ctx.kind] ?? POOLS.MOTH.idle;
    const beats = this.rng.pick(pool);
    const chosen: string[] = [];
    for (const beat of beats) {
      if (this.rng.chance(0.92) || chosen.length === 0) chosen.push(fill(beat, ctx));
    }
    let text = chosen.join(' ');

    // avoid exact repeats within the last dozen lines
    let attempts = 0;
    while (this.recent.includes(text) && attempts++ < 6) {
      const other = this.rng.pick(pool);
      text = other.map((b) => fill(b, ctx)).join(' ');
    }
    this.recent.push(text);
    if (this.recent.length > 12) this.recent.shift();
    return { speaker, text };
  }

  /** Build the compact state brief handed to a BYOK model. */
  brief(ctx: LineContext): string {
    return [
      `kind=${ctx.kind}`,
      `speaker_pool=${SPEAKER_BY_KIND[ctx.kind]?.join(',') ?? 'MOTH'}`,
      `street=${ctx.street}`,
      `district=${ctx.district}`,
      `speed_kmh=${Math.round(ctx.speed * 0.36)}`,
      `cash=${Math.round(ctx.cash)}`,
      `wanted_stars=${ctx.heat}`,
      `car=${ctx.carName}`,
      ctx.missionTitle ? `mission=${ctx.missionTitle}` : '',
      `mood=${this.mood.toFixed(2)}`,
    ]
      .filter(Boolean)
      .join(' ');
  }

  moodLabel(): string {
    if (this.mood > 0.45) return 'impressed';
    if (this.mood > 0.1) return 'warm';
    if (this.mood < -0.45) return 'furious';
    if (this.mood < -0.1) return 'cold';
    return 'neutral';
  }
}
