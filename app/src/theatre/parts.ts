/**
 * The person's card taken apart for the stage: what stands (with its picture and cut outline), what stays as the backdrop,
 * and the card's colours. Reuses the pop-up card's reading of the pieces; the card itself is not changed.
 */
import { cardParts, faces } from '../popup/collect';
import { groupIndex } from '../model/groups';
import type { Layer, Project } from '../model/types';
import type { Ring } from './geometry';
import { hashText, type Role, type Thing } from './play';

export interface Cut {
  thing: Thing;
  /** The picture, clear outside the outline. */
  image: HTMLCanvasElement;
  /** Outline in stage mm: x from the middle of the piece, y up from its bottom edge. */
  rings: Ring[];
}

export interface Parts {
  cuts: Cut[];
  backdrop: CanvasImageSource & { width: number; height: number };
  /** The card's own colour, and the strongest colour on it. */
  ground: string;
  accent: string;
  skill: number;
  /** What the play grows from: what was put on the card and roughly where. */
  seed: number;
}

const WORDS: [Role, RegExp][] = [
  ['figure', /snow ?man|dog|cat\b|santa|man\b|woman|person|portrait|people|rabbit|bunny|deer|elf|bear|penguin|child|kid|baby|granny|grandpa|corgi|puppy|angel|mouse|fox|owl/i],
  ['tree', /tree|fir\b|pine|spruce/i],
  ['house', /house|home\b|cabin|church|igloo|cottage|castle/i],
  ['sky', /star|moon|\bsun\b|cloud|snowflake|bird|balloon|bat\b|kite/i],
  ['prop', /bauble|ornament|ball|gift|present|bell|candy|stocking|heart|cake|egg|pumpkin|lantern|boat|flower|leaf/i],
];

export function roleFor(name: string, kind: Layer['kind'], middleY: number): Role {
  if (kind === 'text') return 'letter';
  for (const [role, re] of WORDS) if (re.test(name)) return role;
  if (kind === 'image') return 'figure';
  return middleY < 0.34 ? 'sky' : 'prop';
}

/** Stage height (mm) a thing of each sort may have. */
const SIZE: Record<Role, [number, number]> = { figure: [72, 128], tree: [95, 172], house: [72, 140], sky: [30, 58], prop: [42, 78], letter: [14, 40] };
const PPM = 14;

const canvas = (w: number, h: number): HTMLCanvasElement => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};

const hsv = (hex: string): { s: number; v: number } => {
  const n = parseInt(hex.slice(1, 7), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((x) => x / 255);
  const v = Math.max(...c);
  return { s: v ? (v - Math.min(...c)) / v : 0, v };
};

export async function readParts(project: Project): Promise<Parts> {
  const card = await cardParts(project);
  const { W, H, plain } = card;
  const groups = groupIndex(plain);
  const layers = new Map(plain.layers.map((l) => [l.id, l] as const));

  // the units: a group moves as one; lettering comes apart into its letters
  const units = new Map<string, string[]>();
  for (const m of card.members) {
    const l = layers.get(m.layerId)!;
    const key = l.kind === 'text' ? m.layerId : (groups.ancestors(l.id).at(-1) ?? l.id);
    units.set(key, [...(units.get(key) ?? []), m.layerId]);
  }

  interface Raw {
    id: string;
    name: string;
    role: Role;
    z: number;
    placed: { rings: Ring[]; image: CanvasImageSource; m: [number, number, number, number, number, number]; x: number; y: number; w: number; h: number }[];
    box: { x0: number; y0: number; x1: number; y1: number };
  }
  const boxOf = (rings: Ring[]): Raw['box'] => {
    const xs = rings.flat().map((p) => p[0]), ys = rings.flat().map((p) => p[1]);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  };
  const raws: Raw[] = [];
  const standing = new Set<string>();
  for (const [key, ids] of units) {
    const list = ids.flatMap((id) => card.pieces.get(id) ?? []);
    if (!list.length) continue;
    const first = layers.get(ids[0])!;
    const name = (plain.groups?.list.find((g) => g.id === key)?.name ?? '') + ' ' + ids.map((id) => card.names.get(id) ?? '').join(' ');
    const z = Math.max(...ids.map((id) => plain.layers.findIndex((l) => l.id === id)));
    if (first.kind === 'text') {
      list.forEach((p, i) => {
        if (p.rings.length) raws.push({ id: `${key}:${i}`, name: 'letter', role: 'letter', z, placed: [p], box: boxOf(p.rings) });
      });
      ids.forEach((id) => standing.add(id));
      continue;
    }
    const box = boxOf(list.flatMap((p) => p.rings));
    // (a picture that fills the card is the scenery painted behind everything)
    if ((box.x1 - box.x0) * (box.y1 - box.y0) > 0.6 * W * H) continue;
    const given = name.trim().replace(/^Group \d+\s*/, '');
    raws.push({ id: key, name: given || first.kind, role: roleFor(given, first.kind, (box.y0 + box.y1) / 2 / H), z, placed: list, box });
    ids.forEach((id) => standing.add(id));
  }
  // too many to stage: the biggest of each sort stay, the rest stay painted on the backdrop
  const LIMIT: Record<Role, number> = { figure: 4, tree: 4, house: 2, sky: 7, prop: 3, letter: 48 };
  const counts: Partial<Record<Role, number>> = {};
  const area = (r: Raw): number => (r.box.x1 - r.box.x0) * (r.box.y1 - r.box.y0);
  const kept = [...raws].sort((a, b) => (a.role === 'letter' ? 0 : area(b) - area(a))).filter((r) => (counts[r.role] = (counts[r.role] ?? 0) + 1) <= LIMIT[r.role]);
  for (const r of raws) if (!kept.includes(r) && r.role !== 'letter') standing.delete(r.id);

  // the greeting keeps its own layout, as one block that fits the opening
  const letters = kept.filter((r) => r.role === 'letter');
  const block = letters.length ? boxOf(letters.flatMap((r) => r.placed.flatMap((p) => p.rings))) : { x0: 0, x1: 1, y0: 0, y1: 1 };
  const S = 215 / H;
  const letterScale = Math.min(S * 1.3, 262 / (block.x1 - block.x0), 75 / (block.y1 - block.y0));

  const cuts: Cut[] = kept.map((r): Cut => {
    const bw = r.box.x1 - r.box.x0, bh = r.box.y1 - r.box.y0;
    let s = letterScale;
    if (r.role !== 'letter') {
      const [lo, hi] = SIZE[r.role];
      s = Math.min(Math.max(bh * S, lo), hi) / bh;
      s = Math.min(s, 165 / bw);
    }
    const k = Math.min(PPM, 1400 / Math.max(bw, bh));
    const image = canvas(bw * k + 2, bh * k + 2);
    const g = image.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    const outline = (rings: Ring[]): void => {
      g.beginPath();
      for (const ring of rings) {
        ring.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.closePath();
      }
    };
    for (const p of r.placed) {
      g.save();
      g.setTransform(image.width / bw, 0, 0, image.height / bh, -r.box.x0 * (image.width / bw), -r.box.y0 * (image.height / bh));
      outline(p.rings);
      g.clip('evenodd');
      g.transform(...p.m);
      g.drawImage(p.image, p.x, p.y, p.w, p.h);
      g.restore();
    }
    const rings = r.placed.flatMap((p) => p.rings).map((ring) => ring.map(([x, y]): [number, number] => [(x - (r.box.x0 + r.box.x1) / 2) * s, (r.box.y1 - y) * s]));
    const thing: Thing = { id: r.id, role: r.role, name: r.name, w: bw * s, h: bh * s, x: 0, y: 0 };
    if (r.role === 'letter') {
      thing.x = ((r.box.x0 + r.box.x1) / 2 - (block.x0 + block.x1) / 2) * s;
      thing.y = 172 - (block.y1 - block.y0) * s + (block.y1 - r.box.y1) * s;
    } else {
      thing.x = ((r.box.x0 + r.box.x1) / 2 / W - 0.5) * 280;
      thing.y = Math.max(0, (1 - r.box.y1 / H) * 200);
    }
    return { thing, image, rings };
  });

  // (with nobody drawn as a figure, the biggest prop is the star of the show)
  if (!cuts.some((c) => c.thing.role === 'figure')) {
    const hero = cuts.filter((c) => c.thing.role === 'prop').sort((a, b) => b.thing.w * b.thing.h - a.thing.w * a.thing.h)[0];
    if (hero) {
      const up = Math.max(1, 90 / hero.thing.h);
      hero.rings = hero.rings.map((ring) => ring.map(([x, y]): [number, number] => [x * up, y * up]));
      hero.thing.w *= up;
      hero.thing.h *= up;
    }
  }
  // (tape that held a piece which now stands is not left behind on the wall)
  const ppm = plain.canvas.dpi / 25.4;
  for (const l of plain.layers)
    if (l.kind === 'tape' && kept.some((r) => r.role !== 'letter' && l.transform.x / ppm > r.box.x0 - 5 && l.transform.x / ppm < r.box.x1 + 5 && l.transform.y / ppm > r.box.y0 - 12 && l.transform.y / ppm < r.box.y1 + 12)) standing.add(l.id);

  const wall = (await faces(card, standing, new Map())).wall;
  const colours = plain.layers.flatMap((l) => (l.kind === 'shape' && l.fill.kind === 'color' ? [l.fill.color] : l.kind === 'text' ? l.palette : []));
  const accent = [...colours].filter((c) => /^#[0-9a-f]{6}$/i.test(c) && hsv(c).v > 0.25).sort((a, b) => hsv(b).s * hsv(b).v - hsv(a).s * hsv(a).v)[0] ?? '#c02a2a';
  const made = project.layers.map((l) => [l.kind, l.name, l.kind === 'text' ? l.text : l.kind === 'shape' ? l.shape : '', Math.round(l.transform.x / 100), Math.round(l.transform.y / 100), Math.round(l.transform.scale * 5)].join(':'));
  return { seed: hashText(made.join('|')), cuts, backdrop: wall, ground: plain.background.color, accent, skill: card.skill };
}
