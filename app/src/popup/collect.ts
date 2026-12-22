/**
 * From the person's card to the pop-up: the cut outlines of the page it is made from (the inside of a folded card), the
 * pieces as printed, the card's face without what stands, what on it must not be crossed, and the outside. The card
 * itself is not changed.
 */
import { layerMatrix, type Engine } from '../engine/Engine';
import { blankCard } from '../export/bare';
import { cardSizeMm, defaultOptions, exportProject } from '../export/choices';
import { onEngine } from '../export/engineFor';
import { shoot } from '../export/shot';
import { MECH_NAMES, fixings } from '../mech/tag';
import { groupIndex } from '../model/groups';
import { openPage, pageContent, pageProject, type PageId } from '../model/pages';
import { styleDefaultOf } from '../model/pieceDefaults';
import type { BuiltPiece } from '../build/types';
import type { Project } from '../model/types';
import { mat3Apply, type Mat3 } from '../render/glkit';
import type { PopupArt, UnitArt } from './draw';
import { solve, stripKey, type Keep, type Solution } from './solver';
import { unitsOf, type Member, type Ring, type Unit } from './units';

/** Picture dots per millimetre of the pieces: 300 to the inch. */
const PPM = 12;

/** One cut piece: its outlines in card mm and how its picture lies there. */
interface Placed {
  rings: Ring[];
  image: OffscreenCanvas;
  /** Build px -> card mm (canvas transform order). */
  m: [number, number, number, number, number, number];
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CardParts {
  /** The card as printed: the page the pop-up is made from, under even light. */
  plain: Project;
  /** The same page with the card's own light, for the 3D picture. */
  view: Project;
  /** Which page of a folded card that is. */
  page?: PageId;
  /** The front and back pages of a folded card, when they have something of their own: they go on the outside. */
  cover?: { front?: Project; back?: Project };
  W: number;
  H: number;
  members: Member[];
  pieces: Map<string, Placed[]>;
  names: Map<string, string>;
  /** What is on the wall that strips should not cross; `layer`: which thing it belongs to. */
  keep: (Omit<Keep, 'owner'> & { layer: string })[];
  /** Things that are not cut paper and stay flat (tape, glitter, buttons, handwriting). */
  extras: boolean;
  /** 0 (very young) .. 1. */
  skill: number;
}

function picture(p: BuiltPiece): OffscreenCanvas {
  const c = new OffscreenCanvas(p.albedo.width, p.albedo.height);
  const data = new ImageData(new Uint8ClampedArray(p.albedo.data), p.albedo.width, p.albedo.height);
  // (alpha marks the subject, not the paper: the whole cut piece is printed)
  for (let i = 3; i < data.data.length; i += 4) data.data[i] = 255;
  c.getContext('2d')!.putImageData(data, 0, 0);
  return c;
}

type Read = Pick<CardParts, 'members' | 'pieces' | 'names' | 'extras' | 'keep'>;

async function read(engine: Engine, project: Project): Promise<Read> {
  await engine.whenIdle();
  const groups = groupIndex(project);
  const ppm = project.canvas.dpi / 25.4;
  const H = project.canvas.heightPx / ppm;
  const cardMm2 = (project.canvas.widthPx / ppm) * H;
  const members: Member[] = [];
  const pieces = new Map<string, Placed[]>();
  const names = new Map<string, string>();
  const keep: Read['keep'] = [];
  let extras = false;
  /** A box round what a layer shows, as the wall sees it. Words and faces are never crossed; very big pictures are scenery. */
  const mark = (layer: Project['layers'][number], points: [number, number][]) => {
    if (!points.length) return;
    const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const photo = layer.kind === 'image' && (x1 - x0) * (y1 - y0) < 0.4 * cardMm2;
    const strong = layer.kind === 'text' || photo || (layer.kind === 'craft' && layer.craft === 'eyes');
    keep.push({ layer: layer.id, x0, x1, v0: H - y1, v1: H - y0, strong, words: layer.kind === 'text' });
  };
  /** The corners of boxes in a layer's own build px, in card mm. */
  const corners = (m: Mat3, boxes: { x: number; y: number; w: number; h: number }[]): [number, number][] =>
    boxes.flatMap(({ x, y, w, h }) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]).map(([x, y]) => {
      const [a, b] = mat3Apply(m, x, y);
      return [a / ppm, b / ppm];
    });
  project.layers.forEach((layer, z) => {
    if (!groups.visible(layer)) return;
    const written = layer.kind === 'text' && !!layer.written;
    if (written || (layer.kind !== 'image' && layer.kind !== 'text' && layer.kind !== 'shape')) {
      extras = true;
      const made = engine.builder.latest(layer.id);
      if (made?.craft) mark(layer, corners(layerMatrix(layer, made), [{ x: made.craft.x0, y: made.craft.y0, w: made.craft.w, h: made.craft.h }]));
      else if (made && written) mark(layer, corners(layerMatrix(layer, made), made.pieces.map((p) => ({ x: p.x, y: p.y, w: p.width, h: p.height }))));
      return;
    }
    const built = engine.builder.latest(layer.id);
    if (!built) throw new Error('A piece is still being cut. Try again in a moment.');
    const matrix = layerMatrix(layer, built);
    const to = (x: number, y: number): [number, number] => {
      const [a, b] = mat3Apply(matrix, x, y);
      return [a / ppm, b / ppm];
    };
    const o = to(0, 0), ex = to(1, 0), ey = to(0, 1);
    const placed = built.pieces.map((p): Placed => ({
      rings: p.rings.map((r) => r.map(([x, y]) => to(x, y))),
      image: picture(p),
      m: [ex[0] - o[0], ex[1] - o[1], ey[0] - o[0], ey[1] - o[1], o[0], o[1]],
      x: p.x, y: p.y, w: p.width, h: p.height,
    }));
    pieces.set(layer.id, placed);
    // (the lowest piece gives a thing its name: a jumping jack is not called "Left leg")
    names.set(layer.id, layer.moves && !layer.moves.on ? MECH_NAMES[layer.moves.kind] : layer.name);
    members.push({ layerId: layer.id, z, group: groups.ancestors(layer.id).at(-1), rings: placed.flatMap((p) => p.rings) });
    mark(layer, placed.flatMap((p) => p.rings).flat());
  });
  return { members, pieces, names, extras, keep };
}

/** The page of a folded card the pieces come from: the inside one being looked at, else the fuller inside page. */
export function source(project: Project): PageId | undefined {
  if (!project.opening) return;
  const count = (p: PageId) => pageContent(project, p).layers.length;
  const open = openPage(project);
  const inside: PageId[] = ['inside-right', 'inside-left'];
  if (inside.includes(open) && count(open)) return open;
  const best = [...inside].sort((a, b) => count(b) - count(a))[0];
  return count(best) ? best : open;
}

/** A card page as an ordinary single card. */
export function single(project: Project, page: PageId | undefined): Project {
  const out = { ...(page ? pageProject(project, page) : project) };
  delete out.opening;
  // (where a piece was pulled off and moved is not printed, so it is not shown either)
  delete out.peels;
  // (a dab of glue shows where a piece was stuck; lifted to stand, the piece is not stuck there)
  out.layers = out.layers.filter((l) => l.kind !== 'glue');
  return out;
}

export const plainly = (p: Project): Project => exportProject(p, 'home', { ...defaultOptions('home', p), table: false, look: 'plain' });

export async function cardParts(project: Project): Promise<CardParts> {
  await document.fonts?.ready;
  const page = source(project);
  const view = single(project, page);
  const plain = plainly(view);
  const [W, H] = cardSizeMm(plain.canvas);
  const skill = project.pieceDefaults?.skill ?? styleDefaultOf(project.styleId, 'skill');
  let cover: CardParts['cover'];
  if (page === 'inside-left' || page === 'inside-right') {
    const outer = (p: PageId) => (pageContent(project, p).layers.length ? plainly(single(project, p)) : undefined);
    const front = outer('front');
    if (front) cover = { front, back: outer('back') };
  }
  return { ...(await onEngine(plain, (e) => read(e, plain))), plain, view, page, cover, W, H, skill };
}

export const unitsFor = (parts: CardParts, want: Readonly<Record<string, boolean>>): Unit[] => unitsOf(parts.members, parts.W * parts.H, want);

/** The pieces, and where they stand. */
export function solveCard(parts: CardParts, want: Readonly<Record<string, boolean>>): { units: Unit[]; solution: Solution } {
  const units = unitsFor(parts, want);
  const owner = new Map(units.flatMap((u) => u.members.map((m) => [m, u.id] as const)));
  const keep = parts.keep.map((k) => ({ ...k, owner: owner.get(k.layer) ?? k.layer }));
  return { units, solution: solve(units.map((u) => u.piece), parts.W, parts.H, keep) };
}

/** One thing as it is cut out: every outline first, the pictures over them, so only the outer line is left to cut along. */
export function unitArt(parts: CardParts, unit: Unit): UnitArt {
  const { x0, y0, x1, y1 } = unit.box;
  const img = new OffscreenCanvas(Math.round((x1 - x0) * PPM), Math.round((y1 - y0) * PPM));
  const g = img.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  const list = parts.members.filter((m) => unit.members.includes(m.layerId)).sort((a, b) => a.z - b.z).flatMap((m) => parts.pieces.get(m.layerId)!);
  const card = () => g.setTransform(PPM, 0, 0, PPM, -x0 * PPM, -y0 * PPM);
  const outline = (p: Placed) => {
    g.beginPath();
    for (const r of p.rings) {
      r.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.closePath();
    }
  };
  card();
  // (the line to cut along)
  g.strokeStyle = '#333333';
  g.lineWidth = 0.6;
  g.lineJoin = 'round';
  for (const p of list) {
    outline(p);
    g.stroke();
  }
  for (const p of list) {
    g.save();
    card();
    outline(p);
    g.clip('evenodd');
    g.transform(...p.m);
    g.drawImage(p.image, p.x, p.y, p.w, p.h);
    g.restore();
  }
  const dark = new OffscreenCanvas(img.width, img.height);
  const d = dark.getContext('2d')!;
  d.drawImage(img, 0, 0);
  d.globalCompositeOperation = 'source-in';
  d.fillStyle = '#4a3a28';
  d.fillRect(0, 0, dark.width, dark.height);
  return { img, dark };
}

const shot = async (p: Project) => createImageBitmap(await shoot(p, 1, true));

/** How far each layer of words goes down the card (mm) to lie on the floor. */
export function movedLayers(units: readonly Unit[], s: Solution): Map<string, number> {
  return new Map(s.moved.flatMap((m) => (units.find((u) => u.id === m.id)?.members ?? [m.id]).map((id) => [id, m.dy] as const)));
}

/** The wall (the card without what stands and without the words that moved) and the floor (plain card, with those words). */
export async function faces(parts: CardParts, standing: ReadonlySet<string>, moved: ReadonlyMap<string, number>): Promise<Pick<PopupArt, 'wall' | 'floor'>> {
  const seen = groupIndex(parts.plain);
  // (the pins, eyes and string of a jumping jack that stands are not left behind on the wall)
  const pins = fixings(parts.plain.layers, standing);
  const rest: Project = { ...parts.plain, layers: parts.plain.layers.filter((l) => seen.visible(l) && !standing.has(l.id) && !pins.has(l.id) && !moved.has(l.id)) };
  delete rest.groups;
  delete rest.peels;
  const wall = await shot(rest);
  const ppm = parts.plain.canvas.dpi / 25.4;
  const words = parts.plain.layers.filter((l) => seen.visible(l) && moved.has(l.id)).map((l) => ({ ...l, transform: { ...l.transform, y: l.transform.y + moved.get(l.id)! * ppm } }));
  const blank = blankCard(parts.plain);
  return { wall, floor: await shot({ ...blank, layers: [...blank.layers, ...words] }) };
}

/** The front and back pages as printed. */
export async function covers(parts: CardParts): Promise<PopupArt['cover']> {
  const { cover } = parts;
  if (!cover) return;
  return { front: cover.front && (await shot(cover.front)), back: cover.back && (await shot(cover.back)) };
}

/** Each strip takes the colour of what is behind it (the wall, or the piece it is glued onto), so that it is hardly seen. */
export function stripColors(wall: CanvasImageSource & { width: number; height: number }, s: Solution, units: ReadonlyMap<string, UnitArt>): Map<string, [number, number, number]> {
  const out = new Map<string, [number, number, number]>();
  const g = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!;
  const k = wall.width / s.W;
  for (const l of s.layers)
    l.struts.forEach((t, i) => {
      // the wall behind it, as the eye sees it: from its height down
      const h = Math.min(t.b, Math.max(8, 0.6 * (l.a - t.pBack)));
      const on = t.back ? s.layers.find((q) => q.piece.id === t.back)!.piece : null;
      g.clearRect(0, 0, 1, 1);
      if (on) {
        const img = units.get(on.id)!.img;
        const px = img.width / on.w, py = img.height / on.h;
        g.drawImage(img, (t.x0 - on.cx + on.w / 2) * px, (on.h - t.b) * py, (t.x1 - t.x0) * px, h * py, 0, 0, 1, 1);
      } else g.drawImage(wall, t.x0 * k, (s.D - t.b) * k, (t.x1 - t.x0) * k, h * k, 0, 0, 1, 1);
      const [r, gr, b] = g.getImageData(0, 0, 1, 1).data;
      out.set(stripKey(l.piece.id, i), [r, gr, b]);
    });
  return out;
}
