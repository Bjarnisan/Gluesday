/**
 * From the person's card to the pop-up: the cut outlines of the page being looked at, the pieces as printed, and the
 * card's face without what stands. The card itself is not changed.
 */
import { layerMatrix, type Engine } from '../engine/Engine';
import { blankCard } from '../export/bare';
import { cardSizeMm, defaultOptions, exportProject } from '../export/choices';
import { onEngine } from '../export/engineFor';
import { shoot } from '../export/shot';
import { groupIndex } from '../model/groups';
import { styleDefaultOf } from '../model/pieceDefaults';
import type { BuiltPiece } from '../build/types';
import type { Project } from '../model/types';
import { mat3Apply } from '../render/glkit';
import type { PopupArt, UnitArt } from './preview';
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
  /** The card as printed: the page being looked at, under even light. */
  plain: Project;
  W: number;
  H: number;
  members: Member[];
  pieces: Map<string, Placed[]>;
  names: Map<string, string>;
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

async function read(engine: Engine, project: Project): Promise<Omit<CardParts, 'plain' | 'W' | 'H' | 'skill'>> {
  await engine.whenIdle();
  const groups = groupIndex(project);
  const ppm = project.canvas.dpi / 25.4;
  const members: Member[] = [];
  const pieces = new Map<string, Placed[]>();
  const names = new Map<string, string>();
  let extras = false;
  project.layers.forEach((layer, z) => {
    if (!groups.visible(layer)) return;
    if (layer.kind !== 'image' && layer.kind !== 'text' && layer.kind !== 'shape') return void (extras = true);
    if (layer.kind === 'text' && layer.written) return void (extras = true);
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
    names.set(layer.id, layer.name);
    members.push({ layerId: layer.id, z, group: groups.ancestors(layer.id).at(-1), rings: placed.flatMap((p) => p.rings) });
  });
  return { members, pieces, names, extras };
}

export async function cardParts(project: Project): Promise<CardParts> {
  await document.fonts?.ready;
  // (the page being looked at, as an ordinary single card)
  const single = { ...project };
  delete single.opening;
  const plain = exportProject(single, 'home', { ...defaultOptions('home', single), table: false, look: 'plain' });
  const [W, H] = cardSizeMm(plain.canvas);
  const skill = project.pieceDefaults?.skill ?? styleDefaultOf(project.styleId, 'skill');
  return { ...(await onEngine(plain, (e) => read(e, plain))), plain, W, H, skill };
}

export const unitsFor = (parts: CardParts, want: Readonly<Record<string, boolean>>): Unit[] => unitsOf(parts.members, parts.W * parts.H, want);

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

/** The wall (the card without what stands) and the floor (the plain card). */
export async function faces(parts: CardParts, standing: ReadonlySet<string>): Promise<Pick<PopupArt, 'wall' | 'floor'>> {
  const seen = groupIndex(parts.plain);
  const rest: Project = { ...parts.plain, layers: parts.plain.layers.filter((l) => seen.visible(l) && !standing.has(l.id)) };
  delete rest.groups;
  delete rest.peels;
  const shot = async (p: Project) => createImageBitmap(await shoot(p, 1, true));
  const wall = await shot(rest);
  return { wall, floor: await shot(blankCard(parts.plain)) };
}
