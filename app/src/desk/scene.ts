/**
 * The event log -> the desk as it looks now (DOC-201). Pure: same project, same outlines, same scene. Nothing is remembered
 * between calls except caches that cannot change an answer.
 */
import type { ID, Layer, Project } from '../model/types';
import { clearZoneMm } from '../render/workSurface';
import { describePiece, isPaperPiece, type BuiltOutline, type PieceDesc } from './piece';
import { halfTurn, placeBeside, placeScrap } from './place';
import { cutScraps, discardScraps, dotScraps, filmScraps, linerScraps, sheetOf, specksScraps, tapeScraps, type CardBounds } from './shapes';
import { deskSkills, type DeskSkills } from './skill';
import { isTidied } from './log';
import { DESK_UNIT_MM, type DeskEvent, type DeskScene, type PlacedScrap, type ScrapShape } from './types';

/** The newest build of a layer; 'pending' while one is on its way (its scraps wait); undefined when none will come. */
export type SceneOutlines = (layer: Layer) => BuiltOutline | 'pending' | undefined;

export interface SceneOptions {
  /** Overrides the card's own skill (previews, tests). */
  skills?: DeskSkills;
}

/** The share of loose glitter Tidy up leaves behind. */
export const GLITTER_LEFT = 0.3;

const described = new WeakMap<object, { key: string; desc: PieceDesc | null }>();
/** describePiece, once per build and size (simplifying a photo's outline is the dear part). */
function describe(project: Project, layer: Extract<Layer, { kind: 'image' | 'text' | 'shape' }>, built: BuiltOutline | undefined): PieceDesc | null {
  if (!built) return describePiece(project, layer);
  const t = layer.transform;
  const key = JSON.stringify([layer.cutScale ?? t.scale, t.aspect ?? 1, project.canvas.dpi, layer.grainAngle ?? 0, layer.kind === 'image' ? [layer.crop, layer.sourceScale] : layer.kind === 'shape' ? layer.fill : [layer.palette, layer.letterColors, layer.colorMode, layer.backingColor]]);
  const hit = described.get(built);
  if (hit && hit.key === key) return hit.desc;
  const desc = describePiece(project, layer, built);
  described.set(built, { key, desc });
  return desc;
}

const shaped = new WeakMap<DeskEvent, { key: unknown[]; shapes: ScrapShape[] }>();
function once(e: DeskEvent, key: unknown[], make: () => ScrapShape[]): ScrapShape[] {
  const hit = shaped.get(e);
  if (hit && hit.key.length === key.length && hit.key.every((k, i) => k === key[i])) return hit.shapes;
  const shapes = make();
  shaped.set(e, { key, shapes });
  return shapes;
}

export function cardBounds(project: Pick<Project, 'canvas' | 'desk'>): CardBounds {
  const mm = 25.4 / Math.max(1, project.canvas.dpi);
  const w = project.canvas.widthPx * mm, h = project.canvas.heightPx * mm;
  return { w, h, clearMm: clearZoneMm(w, h), hand: project.desk?.left ? 'left' : 'right' };
}

/** The scraps of one event, before they are put anywhere. */
export function shapesOf(project: Project, e: DeskEvent, outlines: SceneOutlines, skills: DeskSkills, card: CardBounds, layers?: ReadonlyMap<ID, Layer>): ScrapShape[] {
  const live = (of: ID): { layer: Extract<Layer, { kind: 'image' | 'text' | 'shape' }>; desc: PieceDesc } | null => {
    const layer = layers ? layers.get(of) : project.layers.find((l) => l.id === of);
    if (!isPaperPiece(layer)) return null;
    const built = outlines(layer);
    const desc = built === 'pending' ? null : describe(project, layer, built);
    return desc && { layer, desc };
  };
  switch (e.k) {
    case 'cut': {
      if (e.was) return once(e, [skills.cutting], () => cutScraps(e, { ...e.was!, sheet: sheetOf(e.was!.paper) }, skills));
      const l = live(e.of);
      return l ? once(e, [skills.cutting, l.desc], () => cutScraps(e, l.desc, skills)) : [];
    }
    case 'discard':
      return once(e, [], () => discardScraps(e));
    case 'dot':
      return once(e, [], () => dotScraps(e));
    case 'tape':
      return once(e, [skills.tidiness], () => tapeScraps(e, skills));
    case 'film':
      return once(e, [skills.tidiness, card.w, card.h, card.hand], () => filmScraps(e, skills, card));
    case 'specks':
      return once(e, [card.w, card.h], () => specksScraps(e, card));
    case 'liner': {
      if (e.was) return once(e, [], () => linerScraps(e, { clear: !!e.was!.clear, out: e.was!.out }, !!e.kiss));
      const l = live(e.of);
      // (put back on its backing sheet, or no sticker any more: nothing was peeled off)
      if (!l || !l.layer.sticker || l.layer.sticker.liner) return [];
      const clear = l.layer.sticker.backing === 'clear';
      return once(e, [l.desc, clear], () => linerScraps(e, { clear, out: l.desc.out }, !!e.kiss));
    }
  }
}

export function deskScene(project: Project, outlines: SceneOutlines = () => undefined, opts: SceneOptions = {}): DeskScene {
  const card = cardBounds(project);
  const desk = project.desk;
  const scraps: PlacedScrap[] = [];
  if (desk && desk.events.length) {
    const skills = opts.skills ?? deskSkills(project);
    const layers = new Map(project.layers.map((l) => [l.id, l] as const));
    let z = 0;
    for (const e of desk.events) {
      const tidied = isTidied(desk, e);
      for (const s of shapesOf(project, e, outlines, skills, card, layers)) {
        if (s.discs) {
          // glue films stay where they dried; some glitter always stays
          const keep = tidied && s.kind === 'specks' ? s.discs.slice(0, Math.ceil(s.discs.length * GLITTER_LEFT)) : s.discs;
          scraps.push({ ...s, discs: keep, x: 0, y: 0, rot: 0, faceDown: false, z: z++, tidied });
        } else {
          const piled = e.pile ? { ...s, pile: { x: e.pile.x * DESK_UNIT_MM, y: e.pile.y * DESK_UNIT_MM } } : s;
          const at = placeScrap(piled, skills.tidiness, card, tidied);
          const first = scraps[scraps.length - 1];
          // the halves of one piece: side by side, not on each other
          const pair = !tidied && s.kind === 'half' && first?.kind === 'half' && first.event === s.event;
          if (pair) scraps.push({ ...piled, ...placeBeside(first, piled, at, card), z: z++, tidied });
          else scraps.push({ ...piled, ...(s.kind === 'half' && !tidied ? { ...at, rot: halfTurn(s.seed, -1) } : at), z: z++, tidied });
        }
      }
    }
  }
  return { card: { w: card.w, h: card.h }, clearMm: card.clearMm, hand: card.hand, scraps: scraps.filter((s) => !s.gone) };
}

/** The box around the card and every scrap, card mm ('Show the whole desk', DOC-204). */
export function sceneBox(scene: DeskScene): { x0: number; y0: number; x1: number; y1: number } {
  let x0 = 0, y0 = 0, x1 = scene.card.w, y1 = scene.card.h;
  const take = (ax: number, ay: number, bx: number, by: number): void => {
    x0 = Math.min(x0, ax);
    y0 = Math.min(y0, ay);
    x1 = Math.max(x1, bx);
    y1 = Math.max(y1, by);
  };
  for (const s of scene.scraps) {
    for (const [x, y, r] of s.discs ?? []) take(x - r, y - r, x + r, y + r);
    for (const [x, y] of placedRings(s)[0] ?? []) take(x, y, x, y);
  }
  return { x0, y0, x1, y1 };
}

/** The outline of a scrap where it lies, card mm. */
export function placedRings(s: PlacedScrap): [number, number][][] {
  const c = Math.cos(s.rot), n = Math.sin(s.rot), m = !!s.faceDown !== !!s.flip ? -1 : 1;
  return s.rings.map((r) => r.map(([x, y]) => [s.x + m * x * c - y * n, s.y + m * x * n + y * c]));
}
