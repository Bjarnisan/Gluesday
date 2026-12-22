/**
 * The little play. Pure: from what is on the card (kinds, names, places, the person's cast) come the story, and from the
 * skill level the stagehand's mishaps. The same card gives the same show; no AI, no I/O.
 *
 * Stage units are mm of the toy theatre: x right, y up from the stage floor, z toward the audience.
 */

export type Role = 'figure' | 'tree' | 'house' | 'sky' | 'prop' | 'letter';

export interface Thing {
  id: string;
  role: Role;
  /** The hero the person (or the program) picked. */
  lead?: boolean;
  /** What it is called on the card ("Christmas tree", "Bauble"). */
  name: string;
  /** Size on stage. */
  w: number;
  h: number;
  /** Where the card has it: x on stage, height of its bottom edge above the floor. */
  x: number;
  y: number;
}

export interface Pose {
  x: number;
  y: number;
  z: number;
  /** Turned in the picture plane (about the middle of the piece). */
  roll: number;
  /** Turned about the upright: PI shows the blank back. */
  yaw: number;
  /** Tipped about the bottom edge: -PI/2 lies flat backwards, + bows to the audience. */
  pitch: number;
}
export type Key = Pose & { t: number; walk?: boolean; snap?: boolean };

export interface Track {
  id: string;
  keys: Key[];
  /** Held by: a slide in the floor (a figure), threads from above, standing by itself, or nothing (a glove). */
  held: 'slide' | 'thread' | 'stand' | 'glove';
  /** Seconds between which it is not on the stage at all. */
  from?: number;
  until?: number;
  /** Seconds at which a thread gives way. */
  breaks?: number;
  /** A broken thread is tied on again this long after. */
  mended?: number;
}

/** Things the play brings along that are not on the card. */
export interface Extra {
  id: string;
  kind: 'cloud' | 'parcel' | 'zed' | 'glove' | 'match' | 'hook';
  w: number;
  h: number;
}

export interface Effect {
  kind: 'snow' | 'rain' | 'burst';
  t: number;
  dur: number;
  x: number;
  y: number;
  z: number;
}

export interface Play {
  seed: number;
  /** What happens, in words (the programme and the tests). */
  lines: string[];
  trouble: Trouble | 'none';
  mishaps: Mishap[];
  duration: number;
  /** Curtain: 0 shut, 1 open. */
  curtain: { t: number; v: number }[];
  /** One curtain half slips off its yarn. */
  curtainDrops?: number;
  tracks: Track[];
  extras: Extra[];
  effects: Effect[];
  confettiAt: number;
  snow: boolean;
  /** A footlight that goes out and is lit again. */
  dark?: { i: number; t0: number; t1: number };
  /** 0 graceful .. 1 hopeless. */
  clumsy: number;
  /** When the trouble and each mishap begin (seconds). */
  marks: Partial<Record<Trouble | Mishap, number>>;
}

export const TROUBLES = ['star', 'wind', 'bump', 'runaway', 'blizzard', 'jump', 'sneeze', 'hide', 'sleepy', 'rain', 'parcel', 'lifted', 'tickle', 'chase'] as const;
export type Trouble = (typeof TROUBLES)[number];
export const MISHAPS = ['sticks', 'upside', 'treeFalls', 'snap', 'faceplant', 'slips', 'flipped', 'wander', 'overshoot', 'candle', 'dangle', 'back', 'tips', 'swapped', 'caught'] as const;
export type Mishap = (typeof MISHAPS)[number];

export function hashText(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const PI = Math.PI;
/** Where a figure waits: hidden behind the proscenium's column. */
export const WING = 215;

export function cardSeed(things: readonly Thing[]): number {
  return hashText(things.map((t) => `${t.role}:${t.name}:${Math.round(t.x / 8)}:${Math.round(t.y / 8)}:${Math.round(t.w / 8)}`).join('|'));
}

const nice = (n: string): string => n.toLowerCase().replace(/\s*\d+$/, '').replace(/\.\w{3,4}$/, '').trim() || 'somebody';

/** How many mishaps a show has: two or three at Daycare, none from Master up. */
export function mishapCount(skill: number, r: number): number {
  const clumsy = 1 - skill;
  if (clumsy >= 0.9) return r < 0.5 ? 2 : 3;
  if (clumsy >= 0.7) return r < 0.5 ? 1 : 2;
  if (clumsy >= 0.4) return r < 0.5 ? 0 : 1;
  return 0;
}

export interface Force {
  trouble?: Trouble;
  mishaps?: Mishap[];
}

/** `seed`: from the card as it was made (parts.ts), so that nothing about how it was cut this time changes the story. */
export function writePlay(things: readonly Thing[], skill: number, seed = cardSeed(things), force: Force = {}): Play {
  const rnd = random(seed);
  const clumsy = clamp(1 - skill, 0, 1);
  const lines: string[] = [];
  const bySize = (a: Thing, b: Thing): number => b.w * b.h - a.w * a.h;

  const movers = things.filter((t) => t.role === 'figure' || t.role === 'prop').sort(bySize);
  const hero = things.find((t) => t.lead && t.role !== 'letter') ?? movers.find((t) => t.role === 'figure') ?? movers[0];
  const friend = movers.find((t) => t !== hero);
  const trees = things.filter((t) => t.role === 'tree' && t !== hero);
  const houses = things.filter((t) => t.role === 'house' && t !== hero);
  const scenery = [...trees, ...houses];
  const sky = things.filter((t) => t.role === 'sky' && t !== hero);
  const letters = things.filter((t) => t.role === 'letter');
  const snow = things.some((t) => /snow|christmas|xmas|yule|winter|santa/i.test(t.name));

  const tracks = new Map<string, Track>();
  const extras: Extra[] = [];
  const effects: Effect[] = [];
  const now = new Map<string, Pose>();
  const side: 1 | -1 = rnd() < 0.5 ? -1 : 1;
  const start = (id: string, x: number, pose: Partial<Pose>, held: Track['held']): Track => {
    const p: Pose = { x, y: 0, z: 0, roll: 0, yaw: 0, pitch: 0, ...pose };
    now.set(id, p);
    const tr: Track = { id, held, keys: [{ t: 0, ...p }] };
    tracks.set(id, tr);
    return tr;
  };
  /** Holds still until t0, then moves to `to` by t1. */
  const move = (id: string, t0: number, t1: number, to: Partial<Pose>, flags: { walk?: boolean; snap?: boolean } = {}): void => {
    const tr = tracks.get(id);
    if (!tr) return;
    const from = now.get(id)!;
    const last = tr.keys[tr.keys.length - 1];
    // (a move asked for while the last one still runs waits its turn and keeps its own length: never squeezed into a jerk)
    const begin = Math.max(t0, last.t);
    if (begin > last.t) tr.keys.push({ t: begin, ...from });
    const next = { ...from, ...to };
    tr.keys.push({ t: begin + Math.max(t1 - t0, 0.05), ...next, ...flags });
    now.set(id, next);
  };
  const at = (id: string): Pose => now.get(id)!;
  const extra = (kind: Extra['kind'], w: number, h: number, x: number, pose: Partial<Pose>, held: Track['held'], from: number, until?: number): string => {
    const key = `x:${kind}${extras.length}`;
    extras.push({ id: key, kind, w, h });
    const tr = start(key, x, pose, held);
    tr.from = from;
    tr.until = until;
    return key;
  };

  // --- where everything waits ---
  const jig = (n: number): number => (rnd() - 0.5) * n * (0.2 + clumsy);
  trees.forEach((t, i) => start(t.id, clamp(t.x * 1.15, -122, 122), { z: -112 + (i % 2) * 34, roll: jig(0.14) }, 'stand'));
  houses.forEach((t, i) => start(t.id, clamp(t.x * 1.2, -112, 112), { z: -135 + i * 22, roll: jig(0.1) }, 'stand'));
  sky.forEach((t, i) => start(t.id, clamp(t.x, -125, 125), { y: clamp(t.y, 105, Math.max(105, 180 - t.h)), z: -92 + (i % 3) * 22, roll: jig(0.4) }, 'thread'));
  movers.filter((t) => t !== hero && t !== friend).forEach((t, i) => start(t.id, clamp(t.x, -105, 105), { z: -80 - i * 9, roll: jig(0.12) }, 'stand'));

  const stageX = (v: number): number => clamp(v, -112, 112);
  const heroMark = stageX(hero ? (Math.abs(hero.x) > 30 ? hero.x * 0.8 : side * 38) : 0);
  const friendMark = stageX(heroMark > 0 ? heroMark - 106 : heroMark + 106);
  const enter: 1 | -1 = heroMark >= 0 ? 1 : -1;
  if (hero) start(hero.id, enter * WING, { z: -40 }, 'slide');
  if (friend) start(friend.id, -enter * WING, { z: -58 }, 'slide');

  // --- which trouble, which mishaps ---
  const can: Record<Trouble, boolean> = {
    star: !!sky.length, wind: !!scenery.length, bump: !!friend, runaway: !!friend, blizzard: snow, jump: true, sneeze: true,
    hide: !!friend && !!scenery.length, sleepy: true, rain: true, parcel: true, lifted: true, tickle: !!sky.length, chase: !!friend,
  };
  const open = TROUBLES.filter((k) => can[k]);
  // (what the card itself offers is likelier than what any card could do)
  const own = open.filter((k) => !['jump', 'sneeze', 'sleepy', 'rain', 'parcel', 'lifted'].includes(k));
  const pool = [...open, ...own, ...own];
  const picked = pool[Math.floor(rnd() * pool.length)];
  // (one piece alone: a short show, a hop and a bow)
  const solo = things.filter((t) => t.role !== 'letter').length <= 1;
  const trouble: Trouble | 'none' = hero && !(solo && !force.trouble) ? (force.trouble && can[force.trouble] ? force.trouble : picked) : 'none';

  const needs: Record<Mishap, boolean> = {
    sticks: true, upside: !!hero, treeFalls: !!scenery.length && trouble !== 'wind', snap: letters.length > 1, faceplant: !!hero, slips: true,
    flipped: !!letters.length, wander: !!scenery.length || !!sky.length, overshoot: !!hero, candle: true,
    dangle: !!sky.length && trouble !== 'star' && trouble !== 'tickle', back: !!hero, tips: !!hero, swapped: letters.length > 3, caught: !!hero,
  };
  const chance = random(seed ^ 0x51ab);
  const deck = MISHAPS.filter((m) => needs[m]).map((m) => ({ m, k: chance() })).sort((a, b) => a.k - b.k).map((q) => q.m);
  const clash: [Mishap, Mishap][] = [['upside', 'overshoot'], ['faceplant', 'caught'], ['flipped', 'swapped'], ['slips', 'caught'], ['wander', 'treeFalls']];
  const mishaps: Mishap[] = [];
  if (force.mishaps) mishaps.push(...force.mishaps.filter((m) => needs[m]));
  else {
    const n = mishapCount(skill, chance());
    for (const m of deck) {
      if (mishaps.length >= n) break;
      if (!mishaps.some((q) => clash.some(([a, b]) => (a === q && b === m) || (a === m && b === q)))) mishaps.push(m);
    }
  }
  const has = (m: Mishap): boolean => mishaps.includes(m);
  const young = clumsy > 0.6;
  let dark: Play['dark'];
  const marks: Play['marks'] = {};
  /** A paper glove reaches down from above to (x, y), does something, and goes back up. Its sleeve leans to `side`. */
  const glove = (side: 1 | -1, x: number, y: number, z: number, t0: number, t1: number): void => {
    const roll = side > 0 ? 1.15 : PI - 1.15;
    const id = extra('glove', 92, 40, x + side * 70, { y: 330, z, roll }, 'glove', t0, t1 + 0.55);
    move(id, t0, t0 + 0.55, { x, y });
    move(id, t1, t1 + 0.55, { x: x + side * 70, y: 330 });
  };

  // --- the curtain goes up ---
  let late = 0;
  const curtain = [{ t: 0, v: 0 }, { t: 0.6, v: 0 }];
  if (has('sticks')) {
    curtain.push({ t: 1.2, v: 0.34 }, { t: 1.45, v: 0.27 }, { t: 1.7, v: 0.36 }, { t: 1.95, v: 0.28 }, { t: 2.2, v: 0.38 }, { t: 2.45, v: 0.32 }, { t: 2.75, v: 1.04 }, { t: 3.05, v: 1 });
    late = 0.9;
    marks.sticks = 1.2;
    lines.push('The curtain sticks. Somebody tugs.');
  } else curtain.push({ t: 2, v: 1 });

  // --- the entrance ---
  if (hero) {
    const t0 = 1.4 + late;
    if (has('upside')) marks.upside = t0;
    if (has('overshoot')) marks.overshoot = t0 + 1.2;
    if (has('upside')) {
      tracks.get(hero.id)!.keys[0].roll = PI;
      at(hero.id).roll = PI;
      move(hero.id, t0, t0 + 1.8, { x: heroMark }, { walk: true });
      move(hero.id, t0 + 2.0, t0 + 2.3, { y: 30, yaw: PI / 2, roll: PI / 2 });
      move(hero.id, t0 + 2.3, t0 + 2.6, { y: 0, yaw: 0, roll: 0 });
      late += 0.6;
      lines.push(`Enter the ${nice(hero.name)}, the wrong way up.`);
    } else if (has('overshoot')) {
      move(hero.id, t0, t0 + 1.9, { x: stageX(-enter * 118) }, { walk: true });
      move(hero.id, t0 + 2.0, t0 + 2.3, { roll: enter * 0.3 });
      move(hero.id, t0 + 2.3, t0 + 3.0, { x: heroMark, roll: 0 });
      late += 0.8;
      lines.push(`The ${nice(hero.name)} slides right past, and back.`);
    } else {
      move(hero.id, t0, t0 + 1.9, { x: heroMark }, { walk: true });
      if (young) {
        move(hero.id, t0 + 1.95, t0 + 2.15, { roll: enter * 0.28 });
        move(hero.id, t0 + 2.2, t0 + 2.45, { roll: 0 });
        late += 0.5;
      }
      lines.push(`Enter the ${nice(hero.name)}.`);
    }
  }

  // --- company ---
  let t = 3.4 + late;
  if (hero) {
    // (a turn: the blank back of the paper, then the front again)
    move(hero.id, t, t + 0.3, { yaw: PI });
    move(hero.id, t + 0.55, t + 0.85, { yaw: 0 });
  }
  if (friend) {
    move(friend.id, t + 0.1, t + 1.6, { x: friendMark }, { walk: true });
    lines.push(`Then comes the ${nice(friend.name)}.`);
    t += 1.8;
  } else t += hero ? 1.1 : 0.2;

  if (hero && has('back')) {
    const who = friend ?? hero;
    marks.back = t;
    move(who.id, t - 0.1, t + 0.2, { yaw: PI });
    move(who.id, t + 0.9, t + 1.05, { y: 14 });
    move(who.id, t + 1.05, t + 1.35, { y: 0, yaw: 0 });
    lines.push(`The ${nice(who.name)} faces the wrong way for a while.`);
    t += 1.45;
  }

  // --- the trouble ---
  const H = hero!;
  const nearTo = (x: number, gap: number): number => stageX(x + (at(H.id).x > x ? gap : -gap));
  if (trouble !== 'none') marks[trouble] = t;
  const hop = (id: string, when: number, high = 22): void => {
    move(id, when, when + 0.17, { y: high });
    move(id, when + 0.17, when + 0.38, { y: 0 });
  };
  if (trouble === 'star') {
    const s = sky[Math.floor(rnd() * sky.length)];
    const p = { ...at(s.id) };
    const land = stageX(p.x + (p.x > 0 ? -12 : 12));
    Object.assign(tracks.get(s.id)!, { breaks: t, mended: 2.35 });
    move(s.id, t, t + 0.55, { y: 2, z: -30, x: land, roll: p.roll + 1.9 }, { snap: true });
    move(s.id, t + 0.55, t + 0.75, { y: 9, roll: p.roll + 2.4 });
    move(s.id, t + 0.75, t + 0.95, { y: 0, roll: PI - 0.5 });
    lines.push(`The ${nice(s.name)} falls down!`);
    move(H.id, t + 1.0, t + 2.0, { x: nearTo(land, H.w * 0.42 + 6) }, { walk: true });
    move(H.id, t + 2.05, t + 2.35, { pitch: 0.75 });
    move(H.id, t + 2.35, t + 2.6, { pitch: -0.12, y: 18 });
    move(H.id, t + 2.6, t + 2.85, { pitch: 0, y: 0 });
    move(s.id, t + 2.35, t + 3.5, { y: p.y, z: p.z, x: p.x, roll: young ? 0.5 : 0 });
    lines.push(`The ${nice(H.name)} throws it back up.`);
    t += 3.7;
  } else if (trouble === 'wind') {
    const s = scenery[Math.floor(rnd() * scenery.length)];
    const f = { ...at(s.id) };
    move(s.id, t, t + 0.6, { pitch: -1.48 }, { snap: true });
    lines.push(`A gust blows the ${nice(s.name)} over!`);
    if (friend) move(friend.id, t + 0.1, t + 0.5, { roll: 0.5 * -enter });
    move(H.id, t + 0.1, t + 0.45, { roll: 0.35 });
    move(H.id, t + 0.5, t + 0.8, { roll: 0 });
    if (friend) move(friend.id, t + 0.6, t + 0.9, { roll: 0 });
    move(H.id, t + 1.0, t + 2.1, { x: nearTo(f.x, 36), z: Math.min(-40, f.z + 40) }, { walk: true });
    move(H.id, t + 2.15, t + 2.5, { pitch: 0.55 });
    move(s.id, t + 2.4, t + 3.2, { pitch: young ? 0.12 : 0 });
    move(H.id, t + 2.6, t + 3.1, { pitch: 0, z: -40 });
    if (young) move(s.id, t + 3.2, t + 3.45, { pitch: 0 });
    lines.push(`The ${nice(H.name)} stands it up again.`);
    t += 3.6;
  } else if (trouble === 'bump') {
    const hx = at(H.id).x, fx = at(friend!.id).x, mid = stageX((hx + fx) / 2) * 0.6;
    const dir = hx > fx ? 1 : -1;
    const gap = (H.w + friend!.w) * 0.3;
    move(H.id, t, t + 0.9, { x: stageX(mid + dir * gap) }, { walk: true });
    move(friend!.id, t, t + 0.9, { x: stageX(mid - dir * gap), z: -46 }, { walk: true });
    move(H.id, t + 0.95, t + 1.4, { pitch: -1.4, x: stageX(mid + dir * (gap + 16)) });
    move(friend!.id, t + 0.95, t + 1.4, { pitch: -1.4, x: stageX(mid - dir * (gap + 16)) });
    lines.push('They walk straight into each other.');
    move(friend!.id, t + 1.9, t + 2.45, { pitch: 0 });
    move(H.id, t + 2.3, t + 2.85, { pitch: 0 });
    move(H.id, t + 3.0, t + 3.6, { x: heroMark }, { walk: true });
    t += 3.7;
  } else if (trouble === 'runaway') {
    const f = friend!, fx = at(f.id).x, far = fx > 0 ? -95 : 95;
    const turns = (far < fx ? 1 : -1) * 2 * PI;
    move(f.id, t, t + 1.6, { x: far, roll: turns, z: -22 });
    lines.push(`The ${nice(f.name)} rolls away!`);
    move(H.id, t + 0.5, t + 2.1, { x: stageX(far + (far > 0 ? -54 : 54)), z: -30 }, { walk: true });
    move(f.id, t + 2.1, t + 3.2, { x: stageX(friendMark * 0.9), roll: 0, z: -58 });
    move(H.id, t + 2.4, t + 3.5, { x: heroMark, z: -40 }, { walk: true });
    lines.push(`The ${nice(H.name)} fetches it back.`);
    t += 3.6;
  } else if (trouble === 'blizzard') {
    effects.push({ kind: 'snow', t, dur: 3.4, x: at(H.id).x, y: H.h, z: at(H.id).z });
    lines.push('It begins to snow. A lot.');
    move(H.id, t + 1.1, t + 1.6, { pitch: 0.5 });
    move(H.id, t + 2.0, t + 2.2, { pitch: 0, yaw: 0.7, y: 14 });
    move(H.id, t + 2.2, t + 2.38, { yaw: -0.7 });
    move(H.id, t + 2.38, t + 2.56, { yaw: 0.7 });
    move(H.id, t + 2.56, t + 2.8, { yaw: 0, y: 0 });
    if (friend) hop(friend.id, t + 2.9);
    lines.push(`The ${nice(H.name)} shakes it off.`);
    t += 3.5;
  } else if (trouble === 'jump') {
    for (let i = 0; i < 3; i++) {
      move(H.id, t + i * 0.9, t + i * 0.9 + 0.38, { y: 24 + i * 22, roll: (i - 1) * 0.15 });
      move(H.id, t + i * 0.9 + 0.38, t + i * 0.9 + 0.76, { y: 0, roll: 0 });
    }
    if (friend) hop(friend.id, t + 2.6, 30);
    lines.push(`The ${nice(H.name)} practises jumping.`);
    t += 3.2;
  } else if (trouble === 'sneeze') {
    move(H.id, t, t + 0.7, { pitch: -0.35, y: 6 });
    move(H.id, t + 0.95, t + 1.15, { pitch: 0.7, y: 0 });
    effects.push({ kind: 'burst', t: t + 1.05, dur: 1.4, x: at(H.id).x, y: H.h * 0.7, z: at(H.id).z + 6 });
    for (const s of scenery) {
      move(s.id, t + 1.1, t + 1.4, { pitch: -0.55 });
      move(s.id, t + 1.4, t + 1.95, { pitch: 0 });
    }
    for (const s of sky) {
      const r0 = at(s.id).roll;
      move(s.id, t + 1.1, t + 1.4, { roll: r0 + 0.8 });
      move(s.id, t + 1.4, t + 2.2, { roll: r0 });
    }
    if (friend) {
      move(friend.id, t + 1.12, t + 1.55, { pitch: -1.25 });
      move(friend.id, t + 2.2, t + 2.7, { pitch: 0 });
    }
    move(H.id, t + 1.5, t + 1.9, { pitch: 0 });
    lines.push(`The ${nice(H.name)} sneezes!`);
    t += 3.0;
  } else if (trouble === 'hide') {
    const s = scenery.find((q) => Math.abs(at(q.id).x - at(friend!.id).x) < 140) ?? scenery[0];
    const p = at(s.id);
    move(friend!.id, t, t + 1.0, { x: stageX(p.x), z: p.z - 9 }, { walk: true });
    lines.push(`The ${nice(friend!.name)} hides behind the ${nice(s.name)}.`);
    move(H.id, t + 0.9, t + 1.7, { x: stageX(heroMark - enter * 46) }, { walk: true });
    move(H.id, t + 1.75, t + 2.0, { yaw: PI });
    move(H.id, t + 2.3, t + 2.55, { yaw: 0 });
    move(friend!.id, t + 1.9, t + 2.35, { x: stageX(p.x + (p.x > 0 ? -40 : 40)), roll: p.x > 0 ? 0.3 : -0.3 });
    hop(H.id, t + 2.6, 30);
    move(friend!.id, t + 2.7, t + 3.5, { x: friendMark, z: -58, roll: 0 }, { walk: true });
    t += 3.6;
  } else if (trouble === 'sleepy') {
    move(H.id, t, t + 1.1, { roll: enter * 0.45, pitch: 0.12 });
    for (let i = 0; i < 3; i++) {
      const s = 14 + i * 5;
      const z = extra('zed', s, s, at(H.id).x - enter * 20, { y: H.h * 0.8, z: -20 }, 'thread', t + 0.6 + i * 0.45, t + 2.6);
      move(z, t + 0.6 + i * 0.45, t + 1.9 + i * 0.3, { y: H.h * 0.8 + 24 + i * 14, x: at(z).x - enter * (10 + i * 9), roll: (i - 1) * 0.3 });
    }
    lines.push(`The ${nice(H.name)} nods off.`);
    if (friend) {
      move(friend.id, t + 1.6, t + 2.4, { x: nearTo(at(H.id).x, -(H.w * 0.45 + friend.w * 0.3)) }, { walk: true });
      hop(friend.id, t + 2.45, 24);
    }
    move(H.id, t + 2.7, t + 2.9, { roll: 0, pitch: 0, y: 30 });
    move(H.id, t + 2.9, t + 3.15, { y: 0 });
    if (friend) move(friend.id, t + 3.0, t + 3.6, { x: friendMark }, { walk: true });
    lines.push('Wake up!');
    t += 3.6;
  } else if (trouble === 'rain') {
    const hx = at(H.id).x;
    const c = extra('cloud', 82, 40, -enter * WING, { y: 138, z: -30 }, 'thread', t);
    move(c, t, t + 1.2, { x: hx });
    effects.push({ kind: 'rain', t: t + 1.0, dur: 1.8, x: hx, y: 140, z: -30 });
    lines.push('A cloud comes to see.');
    move(H.id, t + 1.3, t + 1.8, { pitch: 0.35, roll: 0.12 });
    const under = stageX(trees.length ? at(trees[0].id).x : hx - enter * 90);
    move(H.id, t + 1.9, t + 2.6, { x: under, pitch: 0, roll: 0 }, { walk: true });
    move(c, t + 2.2, t + 3.0, { x: under });
    effects.push({ kind: 'rain', t: t + 2.9, dur: 0.6, x: under, y: 140, z: -30 });
    move(c, t + 3.3, t + 4.3, { x: enter * WING, y: 190 });
    move(H.id, t + 3.4, t + 4.1, { x: heroMark }, { walk: true });
    t += 4.2;
  } else if (trouble === 'parcel') {
    const hx = at(H.id).x;
    const box = extra('parcel', 46, 42, hx, { y: 260, z: -34 }, 'thread', t, t + 2.75);
    move(box, t, t + 1.4, { y: Math.min(H.h + 18, 134) });
    lines.push('A parcel comes down.');
    move(box, t + 1.55, t + 1.85, { y: H.h - 6 }, { snap: true });
    move(H.id, t + 1.85, t + 2.05, { roll: 0.2 });
    move(H.id, t + 2.05, t + 2.25, { roll: -0.2 });
    move(H.id, t + 2.25, t + 2.45, { roll: 0 });
    move(box, t + 2.2, t + 2.7, { y: Math.min(H.h + 30, 140), roll: 0.5 });
    effects.push({ kind: 'burst', t: t + 2.72, dur: 2, x: hx, y: Math.min(H.h + 46, 156), z: -30 });
    lines.push('Surprise!');
    hop(H.id, t + 2.85, 26);
    if (friend) hop(friend.id, t + 3.05, 26);
    t += 3.6;
  } else if (trouble === 'lifted') {
    const hx = at(H.id).x;
    const hook = extra('hook', 14, 18, hx, { y: 260, z: -38 }, 'thread', t, t + 3.5);
    move(hook, t, t + 0.9, { y: H.h - 8 });
    lines.push('Something hooks on.');
    const up = clamp(172 - H.h, 24, 70);
    move(hook, t + 1.0, t + 1.8, { y: H.h - 8 + up });
    move(H.id, t + 1.0, t + 1.8, { y: up });
    move(H.id, t + 1.8, t + 2.2, { x: stageX(hx - enter * 40), roll: 0.45 });
    move(H.id, t + 2.2, t + 2.7, { x: stageX(hx + enter * 14), roll: -0.4 });
    move(hook, t + 1.8, t + 2.2, { x: stageX(hx - enter * 40) });
    move(hook, t + 2.2, t + 2.7, { x: stageX(hx + enter * 14) });
    move(H.id, t + 2.7, t + 3.05, { y: 0, roll: 0, x: heroMark }, { snap: true });
    move(H.id, t + 3.05, t + 3.2, { y: 12 });
    move(H.id, t + 3.2, t + 3.35, { y: 0 });
    move(hook, t + 2.7, t + 3.5, { y: 260 });
    lines.push('Down again.');
    t += 3.7;
  } else if (trouble === 'tickle') {
    const s = sky[Math.floor(rnd() * sky.length)];
    const p = { ...at(s.id) };
    const hx = at(H.id).x;
    move(s.id, t, t + 1.0, { x: stageX(hx + H.w * 0.4), y: H.h * 0.55, z: -30 });
    for (let i = 0; i < 4; i++) {
      const u = t + 1.05 + i * 0.34;
      move(s.id, u, u + 0.17, { x: stageX(hx + H.w * 0.24), roll: p.roll + 0.5 });
      move(s.id, u + 0.17, u + 0.34, { x: stageX(hx + H.w * 0.45), roll: p.roll - 0.3 });
      move(H.id, u + 0.05, u + 0.21, { roll: -0.2, y: 7 });
      move(H.id, u + 0.21, u + 0.38, { roll: 0.16, y: 0 });
    }
    move(H.id, t + 2.45, t + 2.7, { roll: 0 });
    move(s.id, t + 2.5, t + 3.5, { x: p.x, y: p.y, z: p.z, roll: p.roll });
    lines.push(`The ${nice(s.name)} comes down to tickle.`);
    t += 3.6;
  } else if (trouble === 'chase') {
    const f = friend!;
    const far = -enter * 100;
    move(H.id, t, t + 1.1, { x: far }, { walk: true });
    move(f.id, t + 0.25, t + 1.35, { x: stageX(far + enter * 60) }, { walk: true });
    move(H.id, t + 1.45, t + 2.55, { x: enter * 100, z: -34 }, { walk: true });
    move(f.id, t + 1.7, t + 2.8, { x: enter * 40, z: -34 }, { walk: true });
    move(H.id, t + 2.6, t + 2.85, { yaw: PI });
    hop(f.id, t + 2.9, 24);
    move(H.id, t + 3.1, t + 3.35, { yaw: 0 });
    move(H.id, t + 3.4, t + 4.1, { x: heroMark, z: -40 }, { walk: true });
    move(f.id, t + 3.4, t + 4.1, { x: friendMark, z: -58 }, { walk: true });
    lines.push(`The ${nice(f.name)} gives chase.`);
    t += 4.2;
  } else if (hero) {
    hop(H.id, t, 34);
    hop(H.id, t + 0.5, 20);
    lines.push(`The ${nice(H.name)} is pleased to be here.`);
    t += 1.1;
  } else {
    // nobody to act: the scenery has its own small dance
    for (const [i, s] of scenery.entries()) for (let k = 0; k < 4; k++) move(s.id, t + i * 0.15 + k * 0.45, t + 0.45 + i * 0.15 + k * 0.45, { roll: k === 3 ? 0 : (k % 2 ? -1 : 1) * 0.14 });
    for (const [i, s] of sky.entries()) {
      const p = { ...at(s.id) };
      move(s.id, t + i * 0.2, t + 1 + i * 0.2, { y: p.y - 22, roll: p.roll + 0.5 });
      move(s.id, t + 1.1 + i * 0.2, t + 1.9 + i * 0.2, { y: p.y, roll: p.roll });
    }
    lines.push(scenery.length || sky.length ? 'The scenery has a little dance.' : 'A quiet night.');
    t += scenery.length || sky.length ? 2.4 : 0.4;
  }

  // --- the stagehand ---
  if (has('tips') && hero) {
    marks.tips = t;
    move(H.id, t, t + 0.55, { roll: enter * 1.45 }, { snap: true });
    // (toppled that way, its head lies on the other side from where it came)
    const head = (-enter) as 1 | -1;
    glove(head, clamp(at(H.id).x + head * H.h * 0.3, -135, 135), H.h * 0.5, -26, t + 0.45, t + 1.45);
    move(H.id, t + 1.1, t + 1.65, { roll: 0 });
    lines.push(`The ${nice(H.name)} topples. A glove helps.`);
    t += 2.1;
  }
  if (has('treeFalls')) {
    marks.treeFalls = t;
    const s = scenery[Math.floor(chance() * scenery.length)];
    move(s.id, t, t + 0.65, { pitch: -1.5 }, { snap: true });
    move(s.id, t + 1.1, t + 1.8, { pitch: -0.25 });
    move(s.id, t + 2.0, t + 2.5, { pitch: -1.5 }, { snap: true });
    if (friend) hop(friend.id, t + 0.6, 16);
    lines.push(`The ${nice(s.name)} falls over, and again.`);
    t += 2.5;
  }
  if (has('wander')) {
    marks.wander = t;
    const s = [...scenery, ...sky][Math.floor(chance() * (scenery.length + sky.length))];
    const p = at(s.id);
    const from: 1 | -1 = p.x >= 0 ? 1 : -1;
    glove(from, clamp(p.x, -135, 135), p.y + s.h * 0.8, p.z + 14, t, t + 1.3);
    move(s.id, t + 0.5, t + 1.2, { roll: p.roll + from * 0.55 });
    if (hero) {
      move(H.id, t + 0.6, t + 0.9, { yaw: PI });
      move(H.id, t + 1.6, t + 1.9, { yaw: 0 });
    }
    lines.push('The stagehand straightens something. Sort of.');
    t += 2.0;
  }
  if (has('dangle')) {
    marks.dangle = t;
    const s = sky[Math.floor(chance() * sky.length)];
    const p = { ...at(s.id) };
    move(s.id, t, t + 0.45, { y: p.y - 70, roll: p.roll + 1.3 }, { snap: true });
    for (let k = 0; k < 4; k++) move(s.id, t + 0.45 + k * 0.4, t + 0.85 + k * 0.4, { x: stageX(p.x + (k % 2 ? -1 : 1) * (20 - k * 5)) });
    if (hero) hop(H.id, t + 0.8, 26);
    lines.push(`The ${nice(s.name)} drops and dangles.`);
    t += 2.1;
  }
  if (has('candle')) {
    marks.candle = t;
    const i = enter > 0 ? 3 : 1;
    dark = { i, t0: t, t1: t + 1.8 };
    const x = [-118, -59, 0, 59, 118][i];
    const match = extra('match', 5, 40, x + 60, { y: -28, z: 30, roll: 0.9 }, 'glove', t + 0.6, t + 2.3);
    move(match, t + 0.7, t + 1.3, { x: x + 14, y: -12 });
    move(match, t + 1.85, t + 2.3, { x: x + 110, y: -28 });
    const g = extra('glove', 92, 40, x + 300, { y: -10, z: 34, roll: 0.06 }, 'glove', t + 0.5, t + 2.4);
    move(g, t + 0.6, t + 1.3, { x: x + 36, y: -6 });
    move(g, t + 1.85, t + 2.4, { x: x + 300, y: -10 });
    if (hero) {
      move(H.id, t + 0.2, t + 0.5, { pitch: 0.4 });
      move(H.id, t + 1.8, t + 2.15, { pitch: 0 });
    }
    lines.push('A footlight goes out. A match, please.');
    t += 2.3;
  }

  // --- the bow ---
  const bowers = [hero, friend].filter(Boolean) as Thing[];
  if (bowers.length) {
    bowers.forEach((b, i) => {
      const x = bowers.length > 1 ? (i === 0 ? enter : -enter) * 68 : 0;
      move(b.id, t + i * 0.1, t + 0.95, { x, z: -36 - i * 4, y: 0, yaw: 0, roll: 0, pitch: 0 }, { walk: true });
      const flat = has('faceplant') && i === 0;
      if (flat) marks.faceplant = t + 0.9;
      move(b.id, t + 1.05 + i * 0.08, t + 1.5 + i * 0.08, { pitch: flat ? 1.5 : 0.85 }, { snap: flat });
      move(b.id, t + 2.0 + i * 0.08, t + 2.45 + i * 0.08, { pitch: 0 });
    });
    lines.push(has('faceplant') ? `A bow. The ${nice(H.name)} lands flat.` : 'A bow.');
    t += 2.55;
  } else t += 0.3;

  // --- the curtain comes down ---
  curtain.push({ t, v: 1 });
  let curtainDrops: number | undefined;
  if (has('caught') && hero) {
    // the hero steps forward as the curtain closes, is caught outside it and hurries back in
    marks.caught = t;
    move(H.id, t - 0.1, t + 0.6, { x: 0, z: 0 }, { walk: true });
    curtain.push({ t: t + 1.1, v: 0 }, { t: t + 1.7, v: 0 }, { t: t + 2.05, v: 0.32 }, { t: t + 2.6, v: 0 });
    hop(H.id, t + 1.3, 24);
    move(H.id, t + 1.95, t + 2.35, { z: -36 });
    lines.push(`The curtain catches the ${nice(H.name)} outside.`);
    t += 2.65;
  } else {
    curtain.push({ t: t + 1.1, v: 0 });
    t += 1.15;
  }
  if (has('slips')) {
    curtainDrops = t + 0.1;
    marks.slips = t;
    lines.push('Half the curtain slips off its string.');
    t += 0.6;
  }

  // --- the greeting, in front of the closed curtain: the last thing seen ---
  const order = [...letters].sort((a, b) => b.y - a.y || a.x - b.x);
  const victim = order.length ? order[Math.floor(chance() * order.length)] : undefined;
  const other = order.length > 1 ? order[(order.indexOf(victim!) + Math.ceil(order.length / 2)) % order.length] : undefined;
  const each = Math.min(0.12, 1.0 / Math.max(1, order.length));
  order.forEach((l, i) => {
    let x = l.x, y = l.y;
    if (has('swapped') && other && (l === victim || l === other)) {
      const o = l === victim ? other : victim!;
      (x = o.x), (y = o.y);
    }
    start(l.id, x, { y: 300 + rnd() * 30, z: 10, roll: jig(0.5) }, 'thread');
    const t0 = t + i * each;
    move(l.id, t0, t0 + 1.0, { y: y - 6, roll: has('flipped') && l === victim ? PI : jig(0.2) });
    move(l.id, t0 + 1.0, t0 + 1.25, { y: y + 3 + jig(8) });
    move(l.id, t0 + 1.25, t0 + 1.5, { y: y + jig(9) });
  });
  if (order.length) {
    lines.push('The greeting comes down.');
    let fix = t + order.length * each + 1.6;
    if (has('swapped')) marks.swapped = fix - 1;
    if (has('flipped')) marks.flipped = fix - 1;
    if (has('snap')) marks.snap = fix - 0.5;
    if (has('swapped') && victim && other) {
      move(victim.id, fix, fix + 0.7, { x: victim.x, y: victim.y + 26, z: 16 });
      move(other.id, fix, fix + 0.7, { x: other.x, y: other.y - 26 });
      move(victim.id, fix + 0.7, fix + 1.0, { y: victim.y, z: 10 });
      move(other.id, fix + 0.7, fix + 1.0, { y: other.y });
      lines.push('Two letters change places.');
      fix += 1.0;
    }
    if (has('flipped') && victim) {
      move(victim.id, fix, fix + 0.6, { roll: 0, y: victim.y });
      lines.push('One letter turns the right way up.');
      fix += 0.5;
    }
    if (has('snap') && victim) {
      tracks.get(victim.id)!.breaks = fix;
      move(victim.id, fix, fix + 0.3, { y: victim.y - 17, roll: 1.55 });
      move(victim.id, fix + 0.3, fix + 0.6, { roll: 0.85 });
      move(victim.id, fix + 0.6, fix + 0.85, { roll: 1.2 });
      move(victim.id, fix + 0.85, fix + 1.1, { roll: 1.08 });
      lines.push('A thread snaps.');
      fix += 0.8;
    }
    t = Math.max(t + 1.8, fix);
  }
  const confettiAt = t - 0.3;
  lines.push('Applause.');
  const duration = Math.round((t + 2.0) * 4) / 4;

  return { seed, lines, trouble, mishaps, duration, curtain, curtainDrops, tracks: [...tracks.values()], extras, effects, confettiAt, snow, dark, clumsy, marks };
}

const smooth = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** Steps a walk of `dist` mm takes. */
export const stepsOf = (dist: number, clumsy: number): number => Math.max(2, Math.round(dist / (26 + 8 * (1 - clumsy))));

/** Where a piece is at time t: between its keys, bobbing when it walks. */
export function poseAt(tr: Track, t: number, clumsy: number): Pose {
  const k = tr.keys;
  let i = 0;
  while (i + 1 < k.length && k[i + 1].t <= t) i++;
  const a = k[i], b = k[i + 1];
  if (!b) return { x: a.x, y: a.y, z: a.z, roll: a.roll, yaw: a.yaw, pitch: a.pitch };
  const u = Math.max(0, (t - a.t) / (b.t - a.t));
  // (a fall gathers speed and lands; a clumsy hand starts and stops less softly)
  const s = b.snap ? u * u : smooth(u) * (1 - 0.3 * clumsy) + u * 0.3 * clumsy;
  const mix = (p: number, q: number): number => p + (q - p) * s;
  const out = { x: mix(a.x, b.x), y: mix(a.y, b.y), z: mix(a.z, b.z), roll: mix(a.roll, b.roll), yaw: mix(a.yaw, b.yaw), pitch: mix(a.pitch, b.pitch) };
  if (b.walk) {
    const steps = stepsOf(Math.abs(b.x - a.x), clumsy);
    const env = Math.min(1, Math.sin(Math.PI * u) * 2.5);
    out.y += Math.abs(Math.sin(Math.PI * steps * s)) * (5 + 9 * clumsy) * env;
    out.roll += Math.sin(Math.PI * steps * s) * (0.04 + 0.11 * clumsy) * env;
  }
  return out;
}

export function curtainAt(play: Play, t: number): number {
  const k = play.curtain;
  let i = 0;
  while (i + 1 < k.length && k[i + 1].t <= t) i++;
  const a = k[i], b = k[i + 1];
  return b ? a.v + (b.v - a.v) * smooth((t - a.t) / (b.t - a.t)) : a.v;
}
