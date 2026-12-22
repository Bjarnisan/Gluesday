/**
 * Who is on the card and what part each would play. Pure: card millimetres. What is stuck onto a figure (eyes, buttons, a
 * sticker, a hat, tape) travels with it, a group plays as one, and the rest is suggested from the names; the person's own
 * choice (model/show.ts) wins.
 */
import type { CastRole, ShowChoice } from '../model/show';
import type { Role } from './play';

export type Ring = [number, number][];

/** One layer of the card as the theatre sees it. */
export interface Item {
  layerId: string;
  /** Outermost group, if any. */
  group?: string;
  groupName?: string;
  kind: 'image' | 'text' | 'shape' | 'tape' | 'craft' | 'glitter';
  craft?: string;
  /** Lettering written by hand (one banner, not cut letters). */
  written?: boolean;
  name: string;
  /** Stacking: higher lies on top. */
  z: number;
  rings: Ring[];
}

export interface Unit {
  id: string;
  layerIds: string[];
  kind: 'thing' | 'greeting';
  name: string;
  /** What sort of thing the name says it is. */
  sort: Role;
  box: { x0: number; y0: number; x1: number; y1: number };
}

const WORDS: [Role, RegExp][] = [
  ['figure', /snow ?man|dog|cat\b|santa|man\b|woman|person|portrait|people|rabbit|bunny|deer|elf|bear|penguin|child|kid|baby|granny|grandpa|corgi|puppy|angel|mouse|fox|owl/i],
  ['tree', /tree|fir\b|pine|spruce/i],
  ['house', /house|home\b|cabin|church|igloo|cottage|castle/i],
  ['sky', /star|moon|\bsun\b|cloud|snowflake|bird|balloon|bat\b|kite/i],
  ['prop', /bauble|ornament|ball|gift|present|bell|candy|stocking|heart|cake|egg|pumpkin|lantern|boat|flower|leaf|button/i],
];

export function sortFor(name: string, kind: Item['kind'], middle: number): Role {
  if (kind === 'text') return 'letter';
  for (const [role, re] of WORDS) if (re.test(name)) return role;
  if (kind === 'image') return 'figure';
  return middle < 0.34 ? 'sky' : 'prop';
}

const boxOf = (rings: Ring[]): Unit['box'] => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rings)
    for (const [x, y] of r) {
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  return { x0, y0, x1, y1 };
};

/** The layer's outline on a 1 mm grid: the cells it covers. */
export function cells(rings: Ring[]): Set<number> {
  const out = new Set<number>();
  if (!rings.length) return out;
  const b = boxOf(rings);
  for (let y = Math.floor(b.y0); y < Math.ceil(b.y1); y++) {
    const xs: number[] = [];
    const at = y + 0.5;
    for (const r of rings)
      for (let i = 0; i < r.length; i++) {
        const [ax, ay] = r[i], [bx, by] = r[(i + 1) % r.length];
        if (ay > at !== by > at) xs.push(ax + ((bx - ax) * (at - ay)) / (by - ay));
      }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.round(xs[k]); x < Math.round(xs[k + 1]); x++) out.add((y + 2000) * 8000 + x + 2000);
  }
  return out;
}

const shared = (a: Set<number>, b: Set<number>): number => {
  let n = 0;
  for (const v of a) if (b.has(v)) n++;
  return n;
};

const middle = (b: Unit['box']): number => (Math.floor((b.y0 + b.y1) / 2) + 2000) * 8000 + Math.floor((b.x0 + b.x1) / 2) + 2000;

const bare = (name: string): string => name.replace(/^Group \d+\s*/, '').trim();

export interface Read {
  units: Unit[];
  /** Layers in no unit: they stay painted on the backdrop. */
  painted: string[];
}

/** `W`, `H`: the card in mm. */
export function readCast(items: readonly Item[], W: number, H: number): Read {
  const card = W * H;
  const list = [...items].sort((a, b) => a.z - b.z).map((it) => ({ it, cells: cells(it.rings), box: boxOf(it.rings) })).filter((q) => q.cells.size > 0);
  const painted: string[] = items.filter((it) => !list.some((q) => q.it === it)).map((it) => it.layerId);
  const full = (q: (typeof list)[number]): boolean => !q.it.group && q.it.kind !== 'text' && (q.box.x1 - q.box.x0) * (q.box.y1 - q.box.y0) > 0.6 * card;

  // what is glued onto what: to the topmost thing under it that it mostly lies on
  const onto = new Map<number, number>();
  list.forEach((b, i) => {
    if (b.it.group) return;
    const sort = sortFor(b.it.name, b.it.kind, 0.5);
    for (let k = i - 1; k >= 0; k--) {
      const a = list[k];
      if (full(a) || a.it.kind === 'text' || a.it.kind === 'tape' || a.it.kind === 'glitter') continue;
      const share = shared(a.cells, b.cells) / b.cells.size;
      const small = b.cells.size < 0.75 * a.cells.size;
      let stuck = false;
      if (b.it.kind === 'tape') stuck = share >= 0.25;
      else if (b.it.kind === 'glitter') stuck = share >= 0.5;
      // (eyes glued on askew still belong to the face they are on)
      else if (b.it.kind === 'craft') stuck = b.it.craft !== 'yarn' && (share >= 0.3 || (b.it.craft === 'eyes' && a.cells.has(middle(b.box))));
      else if (b.it.kind === 'text') stuck = !!b.it.written && share >= 0.85 && small;
      // (somebody standing in front of a house is not glued to it)
      else stuck = share >= 0.75 && b.cells.size < 0.5 * a.cells.size && !WORDS[0][1].test(b.it.name) && !(sort === 'sky' && a.it.kind !== 'craft');
      if (stuck) {
        onto.set(i, k);
        break;
      }
    }
  });
  const root = (i: number): number => (onto.has(i) ? root(onto.get(i)!) : i);

  const sets = new Map<string, number[]>();
  list.forEach((q, i) => {
    const r = root(i);
    const key = list[r].it.group ?? list[r].it.layerId;
    sets.set(key, [...(sets.get(key) ?? []), i]);
  });

  const units: Unit[] = [];
  for (const [id, set] of sets) {
    const members = set.map((i) => list[i]);
    const low = members[0].it;
    const single = members.length === 1;
    // tape, glitter, yarn and craft-box things on their own, and a picture that fills the card, are part of the backdrop
    if ((single && (low.kind === 'tape' || low.kind === 'glitter' || (low.kind === 'craft' && low.craft !== 'button'))) || (single && full(members[0]))) {
      painted.push(low.layerId);
      continue;
    }
    const box = boxOf(members.flatMap((q) => q.it.rings));
    const group = members.find((q) => q.it.group)?.it;
    const greeting = members.every((q) => q.it.kind === 'text' || q.it.kind === 'tape' || q.it.kind === 'glitter' || q.it.kind === 'craft') && members.some((q) => q.it.kind === 'text');
    const named = bare(group?.groupName ?? '') || (members.find((q) => q.it.kind === 'image' || q.it.kind === 'shape') ?? members[0]).it.name;
    const sortName = `${group?.groupName ?? ''} ${members.map((q) => q.it.name).join(' ')}`;
    const main = members.find((q) => q.it.kind === 'image') ?? members[0];
    units.push({ id, layerIds: members.map((q) => q.it.layerId), kind: greeting ? 'greeting' : 'thing', name: named, sort: greeting ? 'letter' : sortFor(sortName, main.it.kind, (box.y0 + box.y1) / 2 / H), box });
  }
  return { units, painted };
}

const area = (u: Unit): number => (u.box.x1 - u.box.x0) * (u.box.y1 - u.box.y0);

/** The part each unit plays: the person's choice where there is one, else the program's suggestion. */
export function suggest(units: readonly Unit[], choice?: ShowChoice): Record<string, CastRole> {
  const out: Record<string, CastRole> = {};
  const picked = choice?.cast ?? {};
  const things = units.filter((u) => u.kind === 'thing');
  for (const u of units) out[u.id] = u.kind === 'greeting' ? (picked[u.id] === 'out' ? 'out' : 'scenery') : (picked[u.id] ?? (u.sort === 'figure' || u.sort === 'prop' ? 'actor' : 'scenery'));
  // one hero: the chosen one, else the biggest figure, else the biggest actor
  if (!things.some((u) => out[u.id] === 'hero')) {
    const free = things.filter((u) => !picked[u.id] && out[u.id] === 'actor').sort((a, b) => Number(b.sort === 'figure') - Number(a.sort === 'figure') || area(b) - area(a));
    if (free[0]) out[free[0].id] = 'hero';
  }
  // too many to stage: the biggest stay, the rest stand aside (only where the program chose)
  const limit: Partial<Record<CastRole, number>> = { actor: 4, scenery: 12 };
  const count: Partial<Record<CastRole, number>> = {};
  for (const u of [...things].sort((a, b) => area(b) - area(a))) {
    const r = out[u.id];
    if ((count[r] = (count[r] ?? 0) + 1) > (limit[r] ?? 99) && !picked[u.id]) out[u.id] = 'out';
  }
  return out;
}

/** Choosing a part: only one can be the hero. */
export function choose(cast: Record<string, CastRole>, id: string, role: CastRole): Record<string, CastRole> {
  const out = { ...cast };
  if (role === 'hero') for (const k of Object.keys(out)) if (out[k] === 'hero') out[k] = 'actor';
  out[id] = role;
  return out;
}
