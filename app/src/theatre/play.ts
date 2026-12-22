/**
 * The little play. Pure: from what is on the card (kinds, names, places) come the story, and from the skill level the
 * stagehand's mistakes. The same card gives the same story at every skill; only the stagehand changes. No AI, no I/O.
 *
 * Stage units are mm of the toy theatre: x right, y up from the stage floor, z toward the audience.
 */

export type Role = 'figure' | 'tree' | 'house' | 'sky' | 'prop' | 'letter';

export interface Thing {
  id: string;
  role: Role;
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
  /** Held by: a slide stick from the wings, threads from above, or standing by itself. */
  held: 'stick' | 'thread' | 'stand';
  /** Which wing the stick comes from. */
  side: 1 | -1;
  /** Seconds at which a thread gives way (one of the two). */
  breaks?: number;
}

export interface Play {
  seed: number;
  /** What happens, in words (for the programme and the tests). */
  lines: string[];
  trouble: string;
  duration: number;
  /** Curtain: 0 shut, 1 open. */
  curtain: { t: number; v: number }[];
  /** Daycare: one curtain half slips off its yarn at the end. */
  curtainDrops?: number;
  tracks: Track[];
  /** Times of bursts. */
  confettiAt: number;
  snow: boolean;
  blizzardAt?: number;
  /** 0 graceful .. 1 hopeless. */
  clumsy: number;
  mistakes: string[];
}

export const DURATION = 15.5;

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

/** What the story depends on: not the skill, and not the run. */
export function cardSeed(things: readonly Thing[]): number {
  return hashText(things.map((t) => `${t.role}:${t.name}:${Math.round(t.x / 8)}:${Math.round(t.y / 8)}:${Math.round(t.w / 8)}`).join('|'));
}

const nice = (n: string): string => n.toLowerCase().replace(/\s*\d+$/, '') || 'somebody';

/** `seed`: from the card as it was made (parts.ts), so that nothing about how it was cut this time changes the story. */
export function writePlay(things: readonly Thing[], skill: number, seed = cardSeed(things)): Play {
  const rnd = random(seed);
  const clumsy = clamp(1 - skill, 0, 1);
  const daycare = clumsy > 0.8, young = clumsy > 0.6;
  const mistakes: string[] = [];
  const lines: string[] = [];

  const figures = things.filter((t) => t.role === 'figure').sort((a, b) => b.w * b.h - a.w * a.h);
  const props = things.filter((t) => t.role === 'prop').sort((a, b) => b.w * b.h - a.w * a.h);
  const trees = things.filter((t) => t.role === 'tree');
  const houses = things.filter((t) => t.role === 'house');
  const sky = things.filter((t) => t.role === 'sky');
  const letters = things.filter((t) => t.role === 'letter');
  // (a card with nobody on it: the biggest thing comes alive)
  const hero = figures[0] ?? props[0] ?? sky[0] ?? trees[0] ?? houses[0];
  const friend = [...figures.slice(1), ...props].find((t) => t !== hero);
  const snow = things.some((t) => /snow|christmas|xmas|yule|winter|santa/i.test(t.name));

  const tracks = new Map<string, Track>();
  const now = new Map<string, Pose>();
  const side: 1 | -1 = rnd() < 0.5 ? -1 : 1;
  const start = (t: Thing, pose: Partial<Pose>, held: Track['held'], s: 1 | -1 = side): void => {
    const p: Pose = { x: t.x, y: 0, z: 0, roll: 0, yaw: 0, pitch: 0, ...pose };
    now.set(t.id, p);
    tracks.set(t.id, { id: t.id, held, side: s, keys: [{ t: 0, ...p }] });
  };
  /** Holds still until t0, then moves to `to` by t1. */
  const move = (id: string, t0: number, t1: number, to: Partial<Pose>, flags: { walk?: boolean; snap?: boolean } = {}): void => {
    const tr = tracks.get(id);
    if (!tr) return;
    const from = now.get(id)!;
    const last = tr.keys[tr.keys.length - 1];
    if (t0 > last.t) tr.keys.push({ t: t0, ...from });
    const next = { ...from, ...to };
    tr.keys.push({ t: Math.max(t1, tr.keys[tr.keys.length - 1].t + 0.01), ...next, ...flags });
    now.set(id, next);
  };

  // --- where everything waits ---
  const jig = (n: number): number => (rnd() - 0.5) * n * (0.2 + clumsy);
  trees.forEach((t, i) => start(t, { x: clamp(t.x * 1.15, -122, 122), z: -112 + (i % 2) * 34, roll: jig(0.14) }, 'stand'));
  houses.forEach((t, i) => start(t, { x: clamp(t.x * 1.2, -112, 112), z: -135 + i * 22, roll: jig(0.1) }, 'stand'));
  sky.filter((t) => t !== hero).forEach((t, i) => start(t, { x: clamp(t.x, -125, 125), y: clamp(t.y, 105, Math.max(105, 176 - t.h)), z: -92 + (i % 3) * 22, roll: jig(0.4) }, 'thread'));
  const spare = [...figures.slice(1), ...props].filter((t) => t !== hero && t !== friend);
  spare.forEach((t, i) => start(t, { x: clamp(t.x, -105, 105), z: -72 - i * 9, roll: jig(0.12) }, 'stand'));

  const stageX = (v: number): number => clamp(v, -112, 112);
  const heroMark = stageX(hero ? (Math.abs(hero.x) > 30 ? hero.x * 0.8 : side * 38) : 0);
  const friendMark = stageX(heroMark > 0 ? heroMark - 108 : heroMark + 108);
  const wing = 250;
  const enterSide: 1 | -1 = heroMark >= 0 ? 1 : -1;
  if (hero) start(hero, { x: enterSide * wing, z: -34, roll: daycare ? PI : 0 }, 'stick', enterSide);
  if (friend) start(friend, { x: -enterSide * wing, z: -52 }, 'stick', -enterSide as 1 | -1);

  // --- curtain ---
  let late = 0;
  const curtain = [{ t: 0, v: 0 }, { t: 0.7, v: 0 }];
  if (daycare) {
    curtain.push({ t: 1.3, v: 0.34 }, { t: 1.55, v: 0.27 }, { t: 1.8, v: 0.36 }, { t: 2.05, v: 0.28 }, { t: 2.3, v: 0.38 }, { t: 2.55, v: 0.32 }, { t: 2.85, v: 1.06 }, { t: 3.15, v: 1 });
    late = 0.9;
    mistakes.push('curtain sticks');
    lines.push('The curtain sticks. Somebody tugs.');
  } else {
    curtain.push({ t: 2.1, v: 1 });
  }

  // --- the entrance ---
  if (hero) {
    const t0 = 1.5 + late;
    move(hero.id, t0, t0 + 1.9, { x: heroMark }, { walk: true });
    lines.push(`Enter the ${nice(hero.name)}.`);
    if (daycare) {
      mistakes.push('comes in upside down');
      move(hero.id, t0 + 2.1, t0 + 2.35, { y: 28, yaw: PI / 2 });
      move(hero.id, t0 + 2.35, t0 + 2.6, { y: 0, yaw: 0, roll: 0 });
      late += 0.5;
    } else if (young) {
      move(hero.id, t0 + 1.9, t0 + 2.1, { roll: enterSide * 0.35 });
      move(hero.id, t0 + 2.2, t0 + 2.45, { roll: 0 });
      mistakes.push('a stumble');
    }
  }
  // --- company ---
  let t = 3.6 + late;
  if (hero) {
    // a turn: the blank back of the paper, then the front again
    move(hero.id, t, t + 0.28, { yaw: PI });
    move(hero.id, t + 0.55, t + 0.83, { yaw: 2 * PI });
    move(hero.id, t + 0.83, t + 0.84, { yaw: 0 });
  }
  if (friend) {
    move(friend.id, t + 0.1, t + 1.6, { x: friendMark }, { walk: true });
    lines.push(`Then comes the ${nice(friend.name)}.`);
  }
  t = 5.4 + late;

  // --- what goes wrong: from what is on the card ---
  const skyT = sky.find((s) => s !== hero);
  const set = [...trees, ...houses].find((s) => s !== hero);
  const choices: string[] = [];
  if (skyT) choices.push('star', 'star');
  if (set) choices.push('wind', 'wind');
  if (friend) choices.push('bump');
  if (friend && props.includes(friend)) choices.push('runaway', 'runaway');
  if (snow) choices.push('blizzard');
  if (!choices.length) choices.push('jump');
  const trouble = hero ? choices[Math.floor(rnd() * choices.length)] : 'none';
  let blizzardAt: number | undefined;
  if (hero && trouble === 'star') {
    const s = now.get(skyT!.id)!;
    const landX = stageX(s.x + (s.x > 0 ? -12 : 12));
    tracks.get(skyT!.id)!.breaks = t;
    move(skyT!.id, t, t + 0.45, { y: 2, z: -30, x: landX, roll: s.roll + 1.9 });
    move(skyT!.id, t + 0.45, t + 0.65, { y: 9, roll: s.roll + 2.4 });
    move(skyT!.id, t + 0.65, t + 0.85, { y: 0, roll: PI - 0.5 });
    lines.push(`The ${nice(skyT!.name)} falls down!`);
    const near = stageX(landX + (now.get(hero.id)!.x > landX ? hero.w * 0.42 : -hero.w * 0.42));
    move(hero.id, t + 1.0, t + 2.0, { x: near }, { walk: true });
    move(hero.id, t + 2.05, t + 2.35, { pitch: 0.75 });
    move(hero.id, t + 2.35, t + 2.6, { pitch: -0.12, y: 18 });
    move(hero.id, t + 2.6, t + 2.85, { pitch: 0, y: 0 });
    move(skyT!.id, t + 2.35, t + 3.5, { y: s.y, z: s.z, x: s.x, roll: young ? 0.5 : 0 });
    lines.push(`The ${nice(hero.name)} throws it back up.`);
  } else if (hero && trouble === 'wind') {
    const f = now.get(set!.id)!;
    move(set!.id, t, t + 0.55, { pitch: -1.48 }, { snap: true });
    lines.push(`A gust blows the ${nice(set!.name)} over!`);
    if (friend) move(friend.id, t + 0.1, t + 0.5, { roll: 0.5 * -enterSide });
    move(hero.id, t + 0.1, t + 0.45, { roll: 0.35 });
    move(hero.id, t + 0.5, t + 0.8, { roll: 0 });
    if (friend) move(friend.id, t + 0.6, t + 0.9, { roll: 0 });
    const near = stageX(f.x + (now.get(hero.id)!.x > f.x ? 34 : -34));
    move(hero.id, t + 1.0, t + 2.1, { x: near, z: Math.min(-40, f.z + 40) }, { walk: true });
    move(hero.id, t + 2.15, t + 2.5, { pitch: 0.55 });
    move(set!.id, t + 2.4, t + 3.2, { pitch: young ? 0.12 : 0 });
    move(hero.id, t + 2.6, t + 3.1, { pitch: 0, z: -34 });
    if (young) move(set!.id, t + 3.2, t + 3.45, { pitch: 0 });
    lines.push(`The ${nice(hero.name)} stands it up again.`);
  } else if (hero && trouble === 'bump') {
    const hx = now.get(hero.id)!.x, fx = now.get(friend!.id)!.x, mid = (hx + fx) / 2;
    const dir = hx > fx ? 1 : -1;
    const gap = (hero.w + friend!.w) * 0.32;
    move(hero.id, t, t + 0.9, { x: stageX(mid + dir * gap), z: -40 }, { walk: true });
    move(friend!.id, t, t + 0.9, { x: stageX(mid - dir * gap), z: -46 }, { walk: true });
    move(hero.id, t + 0.9, t + 1.35, { pitch: -1.4, x: stageX(mid + dir * (gap + 16)) });
    move(friend!.id, t + 0.9, t + 1.35, { pitch: -1.4, x: stageX(mid - dir * (gap + 16)) });
    lines.push('They walk straight into each other.');
    move(friend!.id, t + 1.9, t + 2.4, { pitch: 0 });
    move(hero.id, t + 2.3, t + 2.8, { pitch: 0 });
    move(hero.id, t + 3.0, t + 3.5, { x: heroMark, z: -34 }, { walk: true });
  } else if (hero && trouble === 'runaway') {
    const fx = now.get(friend!.id)!.x, far = fx > 0 ? -95 : 95;
    move(friend!.id, t, t + 1.5, { x: far, roll: (far < fx ? 1 : -1) * 4 * PI, z: -20 }, {});
    lines.push(`The ${nice(friend!.name)} rolls away!`);
    move(hero.id, t + 0.5, t + 2.1, { x: stageX(far + (far > 0 ? -54 : 54)), z: -30 }, { walk: true });
    move(friend!.id, t + 2.1, t + 3.1, { x: stageX(friendMark * 0.9), roll: 0, z: -52 });
    move(hero.id, t + 2.4, t + 3.4, { x: heroMark, z: -34 }, { walk: true });
    lines.push(`The ${nice(hero.name)} fetches it back.`);
  } else if (hero && trouble === 'blizzard') {
    blizzardAt = t;
    lines.push('It begins to snow. A lot.');
    move(hero.id, t + 1.1, t + 1.6, { pitch: 0.5, y: 0 });
    move(hero.id, t + 2.0, t + 2.15, { pitch: 0, yaw: 0.7, y: 14 });
    move(hero.id, t + 2.15, t + 2.3, { yaw: -0.7 });
    move(hero.id, t + 2.3, t + 2.45, { yaw: 0.7 });
    move(hero.id, t + 2.45, t + 2.65, { yaw: 0, y: 0 });
    if (friend) {
      move(friend.id, t + 2.7, t + 2.9, { y: 22 });
      move(friend.id, t + 2.9, t + 3.1, { y: 0 });
    }
    lines.push(`The ${nice(hero.name)} shakes it off.`);
  } else if (hero) {
    for (let i = 0; i < 3; i++) {
      move(hero.id, t + i, t + i + 0.35, { y: 24 + i * 24, roll: (i - 1) * 0.15 });
      move(hero.id, t + i + 0.35, t + i + 0.65, { y: 0, roll: 0 });
    }
    lines.push(`The ${nice(hero.name)} practises jumping.`);
  }
  t = 9.1 + late;

  // --- the stagehand's own accident: a tree goes over in the middle of the greeting ---
  const clumsyTree = trees.find((x) => x !== hero);
  if (daycare && clumsyTree) {
    move(clumsyTree.id, t + 1.2, t + 1.75, { pitch: -1.5 }, { snap: true });
    move(clumsyTree.id, t + 2.6, t + 3.4, { pitch: -0.25 });
    move(clumsyTree.id, t + 3.6, t + 3.9, { pitch: -1.5 }, { snap: true });
    mistakes.push('a tree falls over');
  }

  // --- the greeting comes down ---
  const order = [...letters].sort((a, b) => b.y - a.y || a.x - b.x);
  const crooked = young && order.length ? order[Math.floor(rnd() * order.length)] : undefined;
  order.forEach((l, i) => {
    start(l, { x: l.x, y: 250 + rnd() * 30, z: -16, roll: jig(0.5) }, 'thread');
    const t0 = t + i * Math.min(0.13, 1.1 / Math.max(1, order.length));
    move(l.id, t0, t0 + 0.9, { y: l.y - 7, roll: jig(0.2) });
    move(l.id, t0 + 0.9, t0 + 1.15, { y: l.y + 3 + jig(8) });
    move(l.id, t0 + 1.15, t0 + 1.4, { y: l.y + jig(10) });
    if (l === crooked) {
      const at = t + 2.0;
      tracks.get(l.id)!.breaks = at;
      move(l.id, at, at + 0.22, { y: l.y - 16, roll: 1.55 });
      move(l.id, at + 0.22, at + 0.5, { roll: 0.85 });
      move(l.id, at + 0.5, at + 0.75, { roll: 1.2 });
      move(l.id, at + 0.75, at + 1.0, { roll: 1.08 });
      mistakes.push('a thread snaps');
    }
  });
  if (order.length) lines.push('The greeting comes down on threads.');

  // --- the bow ---
  t = 11.8 + late * 0.7;
  const bowers = [hero, friend].filter(Boolean) as Thing[];
  bowers.forEach((b, i) => {
    const x = bowers.length > 1 ? (i === 0 ? enterSide : -enterSide) * 70 : 0;
    move(b.id, t - 1.0 + i * 0.1, t - 0.1, { x, z: -8 - i * 6, yaw: 0, roll: 0, pitch: 0 }, { walk: true });
    move(b.id, t + i * 0.08, t + 0.4 + i * 0.08, { pitch: daycare && i === 0 ? 1.5 : 0.85 });
    move(b.id, t + 0.95 + i * 0.08, t + 1.35 + i * 0.08, { pitch: 0 });
    if (!daycare) {
      move(b.id, t + 1.6 + i * 0.08, t + 1.95 + i * 0.08, { pitch: 0.85 });
      move(b.id, t + 2.3 + i * 0.08, t + 2.65 + i * 0.08, { pitch: 0 });
    }
  });
  if (daycare && hero) mistakes.push('bows flat on its face');
  if (bowers.length) lines.push('A bow. Applause.');

  return {
    seed, lines, trouble, duration: DURATION, curtain,
    curtainDrops: daycare ? 14.1 : undefined,
    tracks: [...tracks.values()], confettiAt: t + 0.3, snow, blizzardAt, clumsy, mistakes,
  };
}

const smooth = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** Where a piece is at time t: between its keys, bobbing when it walks, shivering a little in a clumsy hand. */
export function poseAt(tr: Track, t: number, clumsy: number): Pose & { walking: boolean } {
  const k = tr.keys;
  let i = 0;
  while (i + 1 < k.length && k[i + 1].t <= t) i++;
  const a = k[i], b = k[i + 1];
  if (!b) return { x: a.x, y: a.y, z: a.z, roll: a.roll, yaw: a.yaw, pitch: a.pitch, walking: false };
  const u = (t - a.t) / (b.t - a.t);
  const s = b.snap ? u * u : smooth(u) * (1 - 0.35 * clumsy) + u * 0.35 * clumsy;
  const mix = (p: number, q: number): number => p + (q - p) * s;
  const out = { x: mix(a.x, b.x), y: mix(a.y, b.y), z: mix(a.z, b.z), roll: mix(a.roll, b.roll), yaw: mix(a.yaw, b.yaw), pitch: mix(a.pitch, b.pitch), walking: !!b.walk };
  if (b.walk) {
    const dist = Math.abs(b.x - a.x);
    const steps = Math.max(2, Math.round(dist / (26 + 8 * (1 - clumsy))));
    const env = Math.min(1, Math.sin(Math.PI * u) * 3);
    out.y += Math.abs(Math.sin(Math.PI * steps * s)) * (6 + 12 * clumsy) * env;
    out.roll += Math.sin(Math.PI * steps * s) * (0.05 + 0.14 * clumsy) * env;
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
