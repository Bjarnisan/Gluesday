/**
 * The round dots a hole punch leaves (DOC-NEW-2): they fall on the desk like other scraps. Written only by the punch in somebody's
 * hand (ui/viewport/holeTool.ts), never read off the holes of a card: a card saved before has no dots for the holes it had.
 * A pin, an awl or a pencil takes nothing out of the paper and leaves none.
 */
import { layerScaleXY } from '../engine/layerGeometry';
import { shapeIn, type FormShape } from '../holes/sheetOf';
import { framingOf, pictureRect } from '../model/cardFraming';
import type { Poke, Pokes } from '../model/pokes';
import type { ID, Layer, Project } from '../model/types';
import { hashSeed } from '../util/random';
import { isTidied, nextNo, settle, emptyDesk } from './log';
import { describePiece, isPaperPiece } from './piece';
import { pileFor } from './piles';
import { cardBounds } from './scene';
import { recording } from './session';
import { DESK_UNIT_MM, DOTS_MOST, type Desk, type DeskEvent, type DeskPaper, type DotEvent } from './types';

/** How far the loose pile of dots reaches, mm. */
const PILE_MM = 14;
/** A clumsy punch sometimes leaves the dot hanging in the hole: then there is none on the desk. */
export function hangs(q: Poke): boolean {
  const s = shapeIn(q, { angle: 0, strength: 0 });
  return s.flap !== null || ('form' in s && (s as FormShape).form.dot !== null);
}
const units = (mm: number): number => Math.round(mm / DESK_UNIT_MM) || 0;

type Sheets = { pokes?: Pokes; layers: readonly { id: ID; pokes?: Pokes }[] };
const numbers = (p: Sheets): Set<number> => new Set([p.pokes, ...p.layers.map((l) => l.pokes)].flatMap((s) => s?.list.map((q) => q.n) ?? []));

/** What a hole took out: whose paper, and where on that paper (mm from the middle of its print). */
interface Chip { q: Poke; paper: DeskPaper; off: [number, number]; flip: boolean }

function cardPaper(p: Project, q: Poke): { paper: DeskPaper; off: [number, number] } {
  const bg = p.background, mm = 25.4 / p.canvas.dpi, W = p.canvas.widthPx, H = p.canvas.heightPx;
  const asset = bg.imageAssetId ? p.assets[bg.imageAssetId] : undefined;
  if (!asset) return { paper: { t: bg.paper.type, c: bg.color, own: true }, off: [(q.x - W / 2) * mm, (q.y - H / 2) * mm] };
  const r = pictureRect(asset.width, asset.height, W, H, framingOf(bg));
  return {
    paper: { t: bg.paper.type, pic: { a: asset.id, crop: [0, 0, asset.width, asset.height], w: r.w * mm, h: r.h * mm } },
    off: [(q.x - r.x - r.w / 2) * mm, (q.y - r.y - r.h / 2) * mm],
  };
}

function piecePaper(p: Project, l: Layer, q: Poke): { paper: DeskPaper; off: [number, number] } | null {
  if (!isPaperPiece(l)) return null;
  const d = describePiece(p, { ...l, cutScale: undefined });
  if (!d) return null;
  const [sx, sy] = layerScaleXY(l.transform), mm = 25.4 / p.canvas.dpi;
  return { paper: d.paper, off: [q.x * sx * mm, q.y * sy * mm] };
}

/** The dots of the holes that `after` has and `before` had not: one for each, of the topmost paper the punch went through. */
function chips(before: Project, after: Project): Chip[] {
  const had = numbers(before), out = new Map<number, Chip>();
  const fresh = (s: Pokes | undefined): Poke[] => s?.list.filter((q) => q.t === 'punch' && !had.has(q.n) && !hangs(q)) ?? [];
  for (const q of fresh(after.pokes)) out.set(q.n, { q, ...cardPaper(after, q), flip: false });
  for (const l of after.layers)
    for (const q of fresh(l.pokes)) {
      const c = piecePaper(after, l, q);
      if (c) out.set(q.n, { q, ...c, flip: !!(l as { transform: { flipX?: boolean } }).transform.flipX });
    }
  return [...out.values()];
}

/** After the punch: `d` is the card being written, `before` and `after` as it was and is. One undo step with the holes. */
export function punched(d: Project, before: Project, after: Project): void {
  if (!recording()) return;
  const made = chips(before, after);
  if (!made.length) return;
  const card = cardBounds(before), mm = 25.4 / before.canvas.dpi;
  let desk: Desk = before.desk ?? emptyDesk();
  for (const c of made) {
    const paper = JSON.stringify(c.paper), flip = c.flip ? { flip: true as const } : {};
    const dot = [c.q.n, units(c.q.d), units(c.off[0]), units(c.off[1])];
    const last = desk.events[desk.events.length - 1];
    // (dots of one paper after each other are one entry: a row of thirty holes must not push older scraps off the desk)
    if (last?.k === 'dot' && !isTidied(desk, last) && last.dots.length < 4 * DOTS_MOST && !!last.flip === c.flip && JSON.stringify(last.paper) === paper) {
      desk = { ...desk, events: [...desk.events.slice(0, -1), { ...last, dots: [...last.dots, ...dot] }] };
      continue;
    }
    const n = nextNo(desk);
    const x = c.q.x * mm, y = c.q.y * mm;
    const pile = pileFor(desk.events, 'dots', [card.hand === 'left' ? card.w - x : x, y], PILE_MM, card, hashSeed(before.id, 'dots'));
    const e: DotEvent = { id: `s${n}`, sd: hashSeed(before.id, n, 'dot'), pile, k: 'dot', paper: c.paper, dots: dot, ...flip };
    desk = { ...desk, events: [...desk.events, e] };
  }
  const kept = settle(desk);
  if (kept) d.desk = kept;
}

/** Holes taken away again (the paper is whole there): their dots are not lying about either. */
export function mended(d: Project, before: Project, after: Project): void {
  const desk = before.desk;
  if (!desk) return;
  const left = numbers(after), gone = new Set([...numbers(before)].filter((n) => !left.has(n)));
  let any = false;
  const events = desk.events.flatMap((e): DeskEvent[] => {
    if (e.k !== 'dot') return [e];
    const dots = e.dots.filter((_, i) => !gone.has(e.dots[i - (i % 4)]));
    if (dots.length === e.dots.length) return [e];
    any = true;
    return dots.length ? [{ ...e, dots }] : [];
  });
  if (!any) return;
  const kept = settle({ ...desk, events });
  if (kept) d.desk = kept;
  else delete d.desk;
}
