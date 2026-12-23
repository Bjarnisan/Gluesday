/**
 * The person's card taken apart for the stage, with the real renderer off screen (the card on screen is not touched):
 * every player as it looks on the card, with whatever is stuck onto it, cut along its outline; the greeting letter by
 * letter; and the card without them, which becomes the backdrop.
 */
import { craftRings } from '../craftbox/model';
import { PAPER } from '../model/paperColours';
import { layerMatrix } from '../engine/Engine';
import { createOffscreenEngine } from '../engine/offscreen';
import { marchingSquares } from '../geometry/contour';
import { plainly, single, source } from '../popup/collect';
import { groupIndex } from '../model/groups';
import { styleDefaultOf } from '../model/pieceDefaults';
import type { CastRole, ShowChoice } from '../model/show';
import type { Layer, Project } from '../model/types';
import { mat3Apply } from '../render/glkit';
import { cells, readCast, suggest, type Item, type Ring, type Unit } from './cast';
import { hashText, type Role, type Thing } from './play';

export interface Picture {
  /** Clear outside the outline. */
  image: HTMLCanvasElement;
  /** Outline in card mm. */
  rings: Ring[];
  box: Unit['box'];
}

export interface Player extends Picture {
  unit: Unit;
  /** The colour of the paper's back where the piece is cut from coloured paper; printed things have a pale one. */
  dyed?: string;
}

export interface Card {
  W: number;
  H: number;
  units: Unit[];
  /** Things that can be cast. */
  players: Player[];
  /** The greeting's pieces (one a letter; a hand-written line is one banner), by the unit they come from. */
  letters: (Picture & { unit: string })[];
  /** A picture of each greeting, for the cast list. */
  greetings: Player[];
  wall: HTMLCanvasElement;
  ground: string;
  accent: string;
  skill: number;
  seed: number;
}

export interface Cut {
  thing: Thing;
  image: HTMLCanvasElement;
  /** Outline in stage mm: x from the middle of the piece, y up from its bottom edge. */
  rings: Ring[];
  dyed?: string;
}

export interface Parts {
  cuts: Cut[];
  backdrop: HTMLCanvasElement;
  ground: string;
  accent: string;
  skill: number;
  seed: number;
}

const canvasOf = (w: number, h: number): HTMLCanvasElement => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};
const boxOf = (rings: Ring[]): Unit['box'] => {
  const xs = rings.flat().map((p) => p[0]), ys = rings.flat().map((p) => p[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
};
const trace = (g: CanvasRenderingContext2D, rings: Ring[]): void => {
  g.beginPath();
  for (const ring of rings) {
    ring.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
  }
};

/**
 * A greeting's letter on a slightly bigger piece of cream paper, so that it reads against the red curtain whatever colour
 * it was cut from.
 */
function letterOf(render: CanvasImageSource, k: number, ring: Ring[]): Picture | null {
  const b = boxOf(ring);
  const rim = Math.min(1.3, 0.14 * (b.y1 - b.y0));
  const grown = { x0: b.x0 - rim, y0: b.y0 - rim, x1: b.x1 + rim, y1: b.y1 + rim };
  const cut = cutOut(render, k, grown, (g) => {
    trace(g, ring);
    g.lineWidth = 2 * rim;
    g.lineJoin = 'round';
    g.stroke();
    g.fill('evenodd');
  });
  if (!cut) return null;
  const g = cut.image.getContext('2d')!;
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = '#f4efe2';
  g.fillRect(0, 0, cut.image.width, cut.image.height);
  g.globalCompositeOperation = 'source-over';
  g.setTransform(k, 0, 0, k, -cut.box.x0 * k, -cut.box.y0 * k);
  trace(g, ring);
  g.clip('evenodd');
  g.drawImage(render, 0, 0, (render as ImageBitmap).width / k, (render as ImageBitmap).height / k);
  return cut;
}

/** Cuts `render` along the mask drawn by `paint` (both in card mm over `box`); the outline is read back off the mask. */
function cutOut(render: CanvasImageSource, k: number, box: Unit['box'], paint: (g: CanvasRenderingContext2D, mask: HTMLCanvasElement) => void): Picture | null {
  const m = 1.5;
  const b = { x0: box.x0 - m, y0: box.y0 - m, x1: box.x1 + m, y1: box.y1 + m };
  const image = canvasOf((b.x1 - b.x0) * k, (b.y1 - b.y0) * k);
  const mask = canvasOf(image.width, image.height);
  const g = mask.getContext('2d', { willReadFrequently: true })!;
  g.setTransform(k, 0, 0, k, -b.x0 * k, -b.y0 * k);
  g.fillStyle = '#000';
  paint(g, mask);
  const out = image.getContext('2d')!;
  out.drawImage(render, -b.x0 * k, -b.y0 * k);
  out.globalCompositeOperation = 'destination-in';
  out.drawImage(mask, 0, 0);
  // the outline, from the mask at 4 dots a millimetre
  const s = Math.min(4, k);
  const small = canvasOf((b.x1 - b.x0) * s, (b.y1 - b.y0) * s);
  const sg = small.getContext('2d', { willReadFrequently: true })!;
  sg.drawImage(mask, 0, 0, small.width, small.height);
  const data = sg.getImageData(0, 0, small.width, small.height).data;
  const field = new Float32Array(small.width * small.height);
  for (let i = 0; i < field.length; i++) field[i] = data[4 * i + 3] / 255;
  const rings = marchingSquares(field, small.width, small.height, 0.5, { minVertices: 8 }).map((r) => r.map(([x, y]): [number, number] => [b.x0 + x / s, b.y0 + y / s]));
  if (!rings.length) return null;
  return { image, rings, box: b };
}

const hsv = (hex: string): { s: number; v: number } => {
  const n = parseInt(hex.slice(1, 7), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((x) => x / 255);
  const v = Math.max(...c);
  return { s: v ? (v - Math.min(...c)) / v : 0, v };
};

export async function readCard(project: Project, signal?: AbortSignal): Promise<Card> {
  await document.fonts?.ready;
  const page = source(project);
  const plain = plainly(single(project, page));
  const ppm = plain.canvas.dpi / 25.4;
  const W = plain.canvas.widthPx / ppm, H = plain.canvas.heightPx / ppm;
  const groups = groupIndex(plain);
  const layers = plain.layers.filter((l) => groups.visible(l) && l.kind !== 'glue');
  const off = createOffscreenEngine();
  const stop = (): void => {
    if (signal?.aborted) throw new DOMException('cancelled', 'AbortError');
  };
  try {
    // (about 9 dots a millimetre: a figure stands about twice as tall on the stage as on the card)
    const scale = Math.min(1, 9 / ppm, 2200 / Math.max(plain.canvas.widthPx, plain.canvas.heightPx));
    const render = async (list: Layer[]): Promise<ImageBitmap> => {
      stop();
      off.engine.setProject({ ...plain, layers: list, groups: undefined });
      await off.engine.whenIdle();
      return off.engine.exportBitmap(scale);
    };
    off.engine.setProject(plain);
    await off.engine.whenIdle();

    // every layer's outline
    const items: Item[] = [];
    const exact = new Set<string>();
    const pieceRings = new Map<string, Ring[][]>();
    layers.forEach((l, z) => {
      let rings: Ring[] = [];
      const built = l.kind === 'image' || l.kind === 'shape' || (l.kind === 'text' && !l.written) ? off.engine.builder.latest(l.id) : null;
      if (built?.pieces.length) {
        const m = layerMatrix(l, built);
        const each = built.pieces.map((p) => p.rings.map((r) => r.map(([x, y]): [number, number] => {
          const [a, b] = mat3Apply(m, x, y);
          return [a / ppm, b / ppm];
        })));
        pieceRings.set(l.id, each.filter((r) => r.length));
        rings = each.flat();
        exact.add(l.id);
      } else if (l.kind === 'craft') {
        const m = layerMatrix(l, null);
        rings = craftRings(plain, l, ppm).map((r) => r.map(([x, y]): [number, number] => {
          const [a, b] = mat3Apply(m, x, y);
          return [a / ppm, b / ppm];
        }));
        exact.add(l.id);
      } else {
        const b = off.engine.layerBounds(l.id);
        if (b) rings = [[[b.x0 / ppm, b.y0 / ppm], [b.x1 / ppm, b.y0 / ppm], [b.x1 / ppm, b.y1 / ppm], [b.x0 / ppm, b.y1 / ppm]]];
      }
      const group = groups.ancestors(l.id).at(-1);
      items.push({
        layerId: l.id,
        group,
        groupName: plain.groups?.list.find((g) => g.id === group)?.name,
        kind: l.kind as Item['kind'],
        craft: l.kind === 'craft' ? l.craft : undefined,
        written: l.kind === 'text' ? !!l.written : undefined,
        name: l.kind === 'text' ? l.text : l.name,
        z,
        rings,
      });
    });
    const read = readCast(items, W, H);

    const emptyBitmap = await render([]);
    const full = await render(layers);
    const covered = items.map((i) => cells(i.rings));
    /** Does anything else lie over (or in) the unit? If not, it can be cut out of the one picture of the whole card. */
    const hidden = (ids: string[]): boolean => {
      const mine = items.map((i, n) => (ids.includes(i.layerId) ? n : -1)).filter((n) => n >= 0);
      const low = Math.min(...mine);
      return items.some((i, n) => n > low && !ids.includes(i.layerId) && mine.some((m) => [...covered[n]].some((c) => covered[m].has(c))));
    };
    const k = emptyBitmap.width / W;
    const empty = canvasOf(emptyBitmap.width, emptyBitmap.height);
    const eg = empty.getContext('2d', { willReadFrequently: true })!;
    eg.drawImage(emptyBitmap, 0, 0);

    const players: Player[] = [], greetings: Player[] = [];
    const letters: Card['letters'] = [];
    const inUnit = new Set(read.units.flatMap((u) => u.layerIds));
    for (const unit of read.units) {
      const list = layers.filter((l) => unit.layerIds.includes(l.id));
      const shot = hidden(unit.layerIds) ? await render(list) : full;
      const rings = items.filter((i) => unit.layerIds.includes(i.layerId));
      const pic = cutOut(shot, k, unit.box, (g) => {
        for (const item of rings) {
          if (exact.has(item.layerId)) {
            for (const part of pieceRings.get(item.layerId) ?? item.rings.map((r) => [r])) (trace(g, part), g.fill('evenodd'));
            continue;
          }
          // (no outline of its own: whatever this layer changes on the empty card is it)
          const b = boxOf(item.rings);
          const x = Math.max(0, Math.floor(b.x0 * k)), y = Math.max(0, Math.floor(b.y0 * k));
          const w = Math.min(shot.width - x, Math.ceil((b.x1 - b.x0) * k) + 1), h = Math.min(shot.height - y, Math.ceil((b.y1 - b.y0) * k) + 1);
          if (w <= 0 || h <= 0) continue;
          const tmp = canvasOf(w, h);
          const tg = tmp.getContext('2d', { willReadFrequently: true })!;
          tg.drawImage(shot, -x, -y);
          const a = tg.getImageData(0, 0, w, h), was = eg.getImageData(x, y, w, h).data;
          for (let i = 0; i < a.data.length; i += 4) {
            const diff = Math.abs(a.data[i] - was[i]) + Math.abs(a.data[i + 1] - was[i + 1]) + Math.abs(a.data[i + 2] - was[i + 2]);
            a.data[i + 3] = diff > 24 ? 255 : 0;
          }
          tg.putImageData(a, 0, 0);
          g.drawImage(tmp, x / k, y / k, w / k, h / k);
        }
      });
      if (!pic) continue;
      if (unit.kind === 'thing') {
        const base = list.find((l) => l.kind === 'image' || l.kind === 'shape');
        players.push({ ...pic, unit, dyed: base?.kind === 'shape' && base.fill.kind === 'color' ? base.fill.color : undefined });
        continue;
      }
      greetings.push({ ...pic, unit });
      for (const l of list) {
        if (l.kind !== 'text') continue;
        const each = pieceRings.get(l.id);
        if (each && !l.written) {
          for (const piece of each) {
            const cut = letterOf(shot, k, piece);
            if (cut) letters.push({ ...cut, unit: unit.id });
          }
        } else {
          // hand-written: the words hang as one strip of the card they were written on, cut a little wavy
          const b = boxOf(items.find((i) => i.layerId === l.id)!.rings);
          const x0 = b.x0 - 4, x1 = b.x1 + 4, y0 = b.y0 - 3, y1 = b.y1 + 3;
          const ring: Ring = [];
          for (let i = 0; i <= 16; i++) ring.push([x0 + ((x1 - x0) * i) / 16, y0 + Math.sin(i * 2.3) * 0.5]);
          for (let i = 16; i >= 0; i--) ring.push([x0 + ((x1 - x0) * i) / 16, y1 + Math.sin(i * 1.7) * 0.5]);
          const cut = cutOut(shot, k, boxOf([ring]), (g) => (trace(g, [ring]), g.fill()));
          if (cut) letters.push({ ...cut, unit: unit.id });
        }
      }
    }

    const wallBitmap = inUnit.size ? await render(layers.filter((l) => !inUnit.has(l.id))) : full;
    const wall = canvasOf(wallBitmap.width, wallBitmap.height);
    wall.getContext('2d')!.drawImage(wallBitmap, 0, 0);

    const colours = plain.layers.flatMap((l) => (l.kind === 'shape' && l.fill.kind === 'color' ? [l.fill.color] : l.kind === 'text' ? l.palette : []));
    const accent = [...colours].filter((c) => /^#[0-9a-f]{6}$/i.test(c) && hsv(c).v > 0.25).sort((a, b) => hsv(b).s * hsv(b).v - hsv(a).s * hsv(a).v)[0] ?? PAPER.red;
    const made = project.layers.map((l) => [l.kind, l.name, l.kind === 'text' ? l.text : l.kind === 'shape' ? l.shape : '', Math.round(l.transform.x / 100), Math.round(l.transform.y / 100), Math.round(l.transform.scale * 5)].join(':'));
    const skill = project.pieceDefaults?.skill ?? styleDefaultOf(project.styleId, 'skill');
    return { W, H, units: read.units, players, letters, greetings, wall, ground: plain.background.color, accent, skill, seed: hashText(made.join('|')) };
  } finally {
    off.dispose();
  }
}

/** Stage height (mm) a thing of each sort may have. */
const SIZE: Record<Role, [number, number]> = { figure: [72, 128], tree: [95, 172], house: [72, 140], sky: [30, 58], prop: [42, 78], letter: [14, 40] };

/** A card with no words still ends on something: two cut-out words. */
function theEnd(colours: string[]): Cut[] {
  const out: Cut[] = [];
  const text = 'THE END';
  const step = 33;
  [...text].forEach((c, i) => {
    if (c === ' ') return;
    const s = 8;
    const image = canvasOf(34 * s, 44 * s);
    const g = image.getContext('2d', { willReadFrequently: true })!;
    g.font = `900 ${38 * s}px 'Arial Black', Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.strokeStyle = '#f4efe2';
    g.lineWidth = 6 * s;
    g.strokeText(c, image.width / 2, image.height / 2 + s);
    g.fillStyle = colours[i % colours.length];
    g.fillText(c, image.width / 2, image.height / 2 + s);
    const data = g.getImageData(0, 0, image.width, image.height).data;
    const field = new Float32Array(image.width * image.height);
    for (let p = 0; p < field.length; p++) field[p] = data[4 * p + 3] / 255;
    const rings = marchingSquares(field, image.width, image.height, 0.5, { minVertices: 20 }).map((r) => r.map(([x, y]): [number, number] => [x / s - 17, 44 - y / s]));
    out.push({ thing: { id: `end${i}`, role: 'letter', name: 'letter', w: 34, h: 44, x: (i - (text.length - 1) / 2) * step, y: 82 }, image, rings });
  });
  return out;
}

/** The players at their sizes and places on the stage, as cast. */
export function stageParts(card: Card, choice?: ShowChoice): Parts {
  const { W, H } = card;
  const cast = suggest(card.units, choice);
  const S = 215 / H;
  const cuts: Cut[] = [];
  const place = (p: Picture, s: number): Ring[] => p.rings.map((ring) => ring.map(([x, y]): [number, number] => [(x - (p.box.x0 + p.box.x1) / 2) * s, (p.box.y1 - y) * s]));
  for (const p of card.players) {
    const part: CastRole = cast[p.unit.id];
    if (part === 'out') continue;
    const bw = p.box.x1 - p.box.x0, bh = p.box.y1 - p.box.y0;
    const sort = p.unit.sort;
    const role: Role = part === 'scenery' ? (sort === 'tree' || sort === 'house' || sort === 'sky' ? sort : (p.box.y0 + p.box.y1) / 2 / H < 0.34 ? 'sky' : 'house') : sort === 'prop' ? 'prop' : 'figure';
    let [lo, hi] = SIZE[role];
    // (tall enough to be the hero, short enough to jump under the arch)
    if (part === 'hero') (lo = Math.max(lo, 96)), (hi = 116);
    const s = Math.min(Math.min(Math.max(bh * S, lo), hi) / bh, (part === 'hero' || part === 'actor' ? 130 : 170) / bw);
    cuts.push({
      thing: { id: p.unit.id, role, lead: part === 'hero', name: p.unit.name, w: bw * s, h: bh * s, x: ((p.box.x0 + p.box.x1) / 2 / W - 0.5) * 280, y: Math.max(0, (1 - p.box.y1 / H) * 200) },
      image: p.image,
      rings: place(p, s),
      dyed: p.dyed,
    });
  }
  // the greeting keeps its own layout, as one block in the middle of the shut curtain
  const letters = card.letters.filter((l) => cast[l.unit] !== 'out').slice(0, 60);
  if (letters.length) {
    const block = boxOf(letters.flatMap((l) => l.rings));
    const s = Math.min(262 / (block.x1 - block.x0), 118 / (block.y1 - block.y0), S * 1.7);
    letters.forEach((l, i) => {
      cuts.push({
        thing: { id: `letter${i}`, role: 'letter', name: 'letter', w: (l.box.x1 - l.box.x0) * s, h: (l.box.y1 - l.box.y0) * s, x: ((l.box.x0 + l.box.x1) / 2 - (block.x0 + block.x1) / 2) * s, y: 104 - ((block.y1 - block.y0) * s) / 2 + (block.y1 - l.box.y1) * s },
        image: l.image,
        rings: place(l, s),
      });
    });
  } else cuts.push(...theEnd([card.accent, '#2d6a2c', '#34578d']));
  return { cuts, backdrop: card.wall, ground: card.ground, accent: card.accent, skill: card.skill, seed: card.seed };
}
