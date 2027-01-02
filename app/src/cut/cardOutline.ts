/**
 * THE CARD'S OUTLINE: where the card ends, for everybody who has to know. The table and the card's shadow on it, the pieces trimmed at
 * the edge, glue, glitter, ink, creases and fire all ask here (as numbers, or through the picture of build/cardEdgeField.ts that the
 * shaders read, render/shaders/cardTear.ts).
 *
 * Null = the plain rectangle, cut with a tool that the shaders draw by themselves: such a card costs nothing here and looks as ever.
 * A torn rectangle is cut/cardTear.ts. A card with a shape (model/cardShapes.ts) is cut out by the same hands as every piece on it
 * (cutPiece: the tool of the card's edge, the maker's skill), then laid where the shape was drawn. A stamp edge is made with a punch.
 *
 * Coordinates: card px, (0, 0) = the upper left corner of the card's rectangle; an outline never leaves that.
 */
import type { PieceSource } from '../build/types';
import { bounds, pointInRing, signedArea, type Ring } from '../geometry/polygon';
import { drawnShape, leafOf, type CardShape } from '../model/cardShapes';
import type { CutToolId, PieceLook, Project } from '../model/types';
import { hashSeed, Rng } from '../util/random';
import { cardTear, cardTearKey, cardTearSpec, makerSkill, type CardTear } from './cardTear';
import { atHinge, overHinge, spanned, type Fold } from './hinge';
import { snippedRect } from './snippedRect';
import { cutPiece } from './index';

export interface CardOutline extends CardTear {
  /** Not a rectangle: the edge can be anywhere on the card, not only near its four sides. */
  shaped: boolean;
  /** `front` is there: the edge was torn. */
  torn: boolean;
}

type Card = Pick<Project, 'id' | 'styleId' | 'pieceDefaults' | 'canvas' | 'background' | 'opening' | 'burnedAs' | 'snippedAs' | 'crossedAs'>;

/** A plain rectangle whose edge was burnt, on a card made since fire eats unevenly: it has an outline of its own. */
const burnt = (p: Card): boolean => !p.background.shape && p.background.edge === 'burned' && !!p.burnedAs;

/** The tool that made the card's edge. (Punched holes have the clean walls of a blade.) */
export const cardEdgeTool = (p: Pick<Project, 'background'>): CutToolId | 'clean' => (p.background.shape?.kind === 'stamp' ? 'knife' : p.background.edge);

/** Pinking shears and deckle scissors. */
export const snipped = (tool: CutToolId | 'clean'): boolean => tool === 'pinking' || tool === 'deckle';

/** A rectangle that opens, cut with one of those, since its fold is a fold (Project.crossedAs 2): it has an outline of its own, straight there and the same on both leaves. */
export const snippedFold = (p: Card): boolean => p.crossedAs === 2 && !p.background.shape && snipped(p.background.edge) && !!leafOf(p);

/** Inside pages and backs are seen from the other side of the paper: the outline is turned over with it. */
function turned(p: Card): 'x' | 'y' | null {
  const leaf = leafOf(p);
  if (leaf?.page === 'back') return 'x';
  if (leaf?.page === 'inside-left') return leaf.fold === 'top' ? 'y' : 'x';
  return null;
}

const gaps = new WeakMap<CardOutline, { at: string; out: CardOutline }>();
/** The outline at which what is whole between the leaves ends on this page (model/cardShapes.ts asPage): the card's, with the gap beside the fold filled in. Cut, whatever the card's edge is. */
export function gapOutline(p: Card): CardOutline | null {
  const o = cardOutline(p), leaf = leafOf(p);
  if (!o || !leaf) return null;
  const at = `${leaf.fold}|${leaf.page}`;
  let g = gaps.get(o);
  if (g?.at !== at) gaps.set(o, (g = { at, out: { ...o, key: `${o.key}|gap`, torn: false, front: [], rings: spanned(o.rings as Ring[], leaf, o.widthPx, o.heightPx, o.pxPerMm) } }));
  return g.out;
}

/** What tells the outline of this card from another, without making it. Null = the plain rectangle. */
export function cardOutlineKey(p: Card): string | null {
  const s = p.background.shape, { widthPx: W, heightPx: H, dpi } = p.canvas;
  if (burnt(p)) return ['burnt', W, H, dpi, p.id, p.burnedAs, makerSkill(p), p.background.paper.type, turned(p) ?? '', leafOf(p)?.fold ?? ''].join('|');
  if (snippedFold(p)) return ['snipped', p.background.edge, W, H, dpi, turned(p) ?? '', leafOf(p)!.fold].join('|');
  if (!s) {
    const key = cardTearKey(p), turn = turned(p);
    return key && turn ? `${key}|${turn}` : key;
  }
  const torn = cardTearSpec(p);
  return ['shape', s.kind, s.kind === 'own' ? ownKey(s) : (s.hole ?? (s.foot ? 'foot' : '')), W, H, dpi, p.id, makerSkill(p), cardEdgeTool(p), p.burnedAs ?? '', ...(p.snippedAs && snipped(cardEdgeTool(p)) ? ['snips'] : []), torn ? `${torn.paper.type}|${torn.paper.printMode}` : p.background.paper.type, turned(p) ?? '', leafOf(p)?.fold ?? ''].join('|');
}
const ownKeys = new WeakMap<CardShape, number>();
let owns = 0;
const ownKey = (s: CardShape): string => {
  let k = ownKeys.get(s);
  if (k === undefined) ownKeys.set(s, (k = ++owns));
  return `${k}`;
};

/** Front and back of a card that opens, as it was and as it is now. */
const KEPT = 4;
const last: CardOutline[] = [];
/** The outline of this card (the last few are kept: views that take turns ask for the same). Null = the plain rectangle. */
export function cardOutline(p: Card): CardOutline | null {
  const key = cardOutlineKey(p);
  if (!key) return null;
  const had = last.findIndex((o) => o.key === key);
  if (had >= 0) return last[had];
  let made: CardOutline;
  if (p.background.shape) made = shaped(p, p.background.shape, key);
  else if (burnt(p)) made = burntRect(p, key);
  else if (snippedFold(p)) {
    const { widthPx: W, heightPx: H, dpi } = p.canvas, mm = dpi / 25.4, line = snippedRect(p.background.edge as 'deckle' | 'pinking', W / mm, H / mm, leafOf(p)!.fold).map(([x, y]): [number, number] => [x * mm, -y * mm]);
    made = { key, widthPx: W, heightPx: H, pxPerMm: mm, ...turnedOver({ rings: [line], front: [], thin: [] }, turned(p), W, H), inMm: Math.min(W, H) / 2 / mm, shaped: true, torn: false };
  }
  else {
    const t = cardTear(p)!;
    made = { ...t, ...turnedOver(t, turned(p), t.widthPx, t.heightPx), key, shaped: false, torn: true };
  }
  last.unshift(made);
  last.length = Math.min(last.length, KEPT);
  return made;
}

/** The outline of this name, if it is among the last few. */
export const outlineMade = (key: string): CardOutline | null => last.find((o) => o.key === key) ?? null;
/** One that was made elsewhere (build/cardEdgeSoon.ts). */
export function giveOutline(o: CardOutline): void {
  if (outlineMade(o.key)) return;
  last.unshift(o);
  last.length = Math.min(last.length, KEPT);
}

type Lines = Pick<CardTear, 'rings' | 'front' | 'thin' | 'behind'>;
/** The outline as the other side of the paper sees it. */
function turnedOver(o: Lines, turn: 'x' | 'y' | null, W: number, H: number): Lines {
  if (!turn) return { rings: o.rings, front: o.front, thin: o.thin };
  const over = (r: Ring): Ring => r.map(([x, y]) => (turn === 'x' ? [W - x, y] : [x, H - y]) as [number, number]);
  const thin = o.thin.map((v, i) => (turn === 'x' && i % 3 === 0 ? W - v : turn === 'y' && i % 3 === 1 ? H - v : v));
  return { rings: o.rings.map(over), front: o.front.map(over), thin, ...(o.front.length ? { behind: true } : {}) };
}

/** Torn paper keeps this far (mm) from the card's rectangle, for its fibres. */
const TORN_REST_MM = 0.8;


/** The whole card's own edge, lit all round (all but the fold). */
function burntRect(p: Card, key: string): CardOutline {
  const { widthPx: W, heightPx: H, dpi } = p.canvas, mm = dpi / 25.4, fold = leafOf(p)?.fold;
  // (at the fold the line runs on over the other panel, and is cut off there afterwards)
  const l = fold === 'side' ? -FOLDED_ON_MM * mm : 0, t = fold === 'top' ? -FOLDED_ON_MM * mm : 0;
  let { rings } = cutOut(p, [[[l, t], [W, t], [W, H], [l, H]]], 'burned', mm, makerSkill(p), hashSeed(p.id, 'card-burnt'), fold);
  if (fold) ({ rings } = atHinge({ rings, front: [], thin: [] }, fold));
  return { key, widthPx: W, heightPx: H, pxPerMm: mm, ...turnedOver({ rings, front: [], thin: [] }, turned(p), W, H), inMm: Math.min(W, H) / 2 / mm, shaped: true, torn: false };
}
const FOLDED_ON_MM = 12;

function shaped(p: Card, s: CardShape, key: string): CardOutline {
  const { widthPx: W, heightPx: H, dpi } = p.canvas, mm = dpi / 25.4, skill = makerSkill(p), seed = hashSeed(p.id, 'card-shape', s.kind);
  const tool = cardEdgeTool(p), fold = leafOf(p)?.fold, plain = drawnShape(s, W, H, mm), drawn = fold ? overHinge(s, plain, fold, W, H, mm) : plain;
  let rings: Ring[] = drawn.rings, front: Ring[] = [], thin: number[] = [];
  if (s.kind === 'stamp') rings = [stampEdge(W, H, mm, skill, new Rng(seed), fold, s.hole)];
  else if (tool !== 'clean') ({ rings, front, thin } = cutOut(p, drawn.rings, tool, mm, skill, seed, fold));
  if (fold && s.kind !== 'stamp') ({ rings, front, thin } = atHinge({ rings, front, thin }, fold));
  // the hole for the string: a punch makes it round for everybody, but not everybody hits the middle
  if (drawn.punched.length && rings.length) {
    const rng = new Rng(hashSeed(seed, 'hole')), off = (1 - skill) ** 1.5 * (tool === 'clean' ? 0 : 1);
    for (const h of drawn.punched) {
      const x = h.x + rng.range(-1, 1) * off * 0.45 * h.r, y = h.y + rng.range(-0.3, 1) * off * 0.6 * h.r;
      const hole: Ring = Array.from({ length: 64 }, (_, i) => [x + h.r * Math.cos((-i * Math.PI) / 32), y + h.r * Math.sin((-i * Math.PI) / 32)]);
      if (signedArea(rings[0]) < 0) hole.reverse();
      rings = [...rings, hole];
      if (front.length) front = [...front, hole.map((q) => [q[0], q[1]])];
    }
  }
  return { key, widthPx: W, heightPx: H, pxPerMm: mm, ...turnedOver({ rings, front, thin }, turned(p), W, H), inMm: Math.min(W, H) / 2 / mm, shaped: true, torn: front.length > 0 };
}

/** Cut out along the drawn line by a hand with a tool. What came off in bits is thrown away: the card is one piece. */
function cutOut(p: Card, line: Ring[], tool: CutToolId, mm: number, skill: number, seed: number, fold?: Fold): { rings: Ring[]; front: Ring[]; thin: number[] } {
  const { widthPx: W, heightPx: H } = p.canvas, paper = cardTearSpec(p)?.paper ?? p.background.paper;
  const look = {
    cut: { tool, skill, marginMm: 0, marginFill: 'source', fillHoles: true, roughness: 0.2, seed, ...(snipped(tool) && p.snippedAs ? { snipJoins: 2 } : {}), ...(tool === 'burned' && p.burnedAs ? { eaten: true, ...(p.burnedAs >= 3 ? { held: true } : {}) } : {}) },
    paper, glue: { type: 'none', amount: 0, mess: 0, lift: 0 },
  } as unknown as PieceLook;
  const src: PieceSource = {
    key: 'card', mask: { width: 0, height: 0, data: new Uint8Array(0) }, originX: 0, originY: 0, fill: { kind: 'color', color: '#ffffff' },
    outline: line, look, elevationMm: 0, seed, grainAngle: W >= H ? 0 : Math.PI / 2,
  };
  const cut = cutPiece(src, mm), usable = cut.rings.map((r, i) => ({ r, f: cut.front?.[i], a: Math.abs(signedArea(r)) }));
  const whole = usable.reduce<(typeof usable)[number] | null>((m, o) => (!m || o.a > m.a ? o : m), null);
  if (!whole) return { rings: line, front: [], thin: [] };
  const mine = [whole, ...usable.filter((o) => o !== whole && o.a > 1.5 * mm * mm && pointInRing(o.r[0][0], o.r[0][1], whole.r))];
  // the hand wanders in and out of the line; the card stays as large as it was meant, and on its paper: a stretch of a percent or so
  const b = bounds([whole.r]), d = bounds(line), rest = (tool === 'torn' ? TORN_REST_MM : 0.1) * mm;
  const fit = (lo: number, hi: number, a: number, z: number, most: number, beyond: boolean) => {
    // (at the fold the line runs on over the other panel)
    const from = beyond ? a : Math.max(rest, a), to = Math.min(most - rest, z), k = (to - from) / (hi - lo);
    return (v: number) => from + (v - lo) * k;
  };
  const fx = fit(b.minX, b.maxX, d.minX, d.maxX, W, fold === 'side'), fy = fit(b.minY, b.maxY, d.minY, d.maxY, H, fold === 'top');
  const place = (r: Ring): Ring => r.map(([x, y]) => [fx(x), fy(y)]);
  const thin: number[] = [];
  for (let i = 0; i + 2 < (cut.thin?.length ?? 0); i += 3) thin.push(fx(cut.thin![i]), fy(cut.thin![i + 1]), cut.thin![i + 2]);
  const torn = tool === 'torn' && mine.every((o) => o.f);
  return { rings: mine.map((o) => place(o.r)), front: torn ? mine.map((o) => place(o.f!)) : [], thin: torn ? thin : [] };
}

/** A real stamp has a hole every 1.4 mm; on a card that would be a rough edge, so the holes grow with it (mm from middle to middle). */
const stampPitchMm = (shortMm: number): number => Math.min(8, Math.max(3.2, shortMm / 20));
/** Radius of a hole, in parts of the distance. */
const STAMP_HOLE = 0.31;

/**
 * With a chosen hole size: a perforation as a stamp has it, about 14 teeth in 2 cm with round holes of 1 mm, so a hole is 0.72 of the
 * distance and the tooth between two holes narrower than a hole. All of it grown with the card: at the usual size 16 distances on
 * the short side, as on a small stamp. The slider grows holes and distances together.
 */
export const stampHoles = (shortMm: number, size?: number): { pitchMm: number; radius: number } =>
  size === undefined
    ? { pitchMm: stampPitchMm(shortMm), radius: STAMP_HOLE }
    : { pitchMm: Math.max(2.4, (shortMm / 16) * (0.55 + 0.9 * Math.min(1, Math.max(0, size)))), radius: 0.36 };

/**
 * The edge of a stamp: a row of half circles, one bite of the punch each. A God-like hand has them all alike, with a whole tooth at every
 * corner; a child starts somewhere and goes on by eye, so the distances drift, and some bites go deep and some hardly touch the paper.
 * `fold`: the side the card is folded at is not punched.
 */
export function stampEdge(W: number, H: number, mm: number, skill: number, rng: Rng, fold?: Fold, size?: number): Ring {
  const holes = stampHoles(Math.min(W, H) / mm, size), pitch = holes.pitchMm * mm, r = pitch * holes.radius, bad = Math.max(0, 1 - skill) ** 1.4;
  const side = (length: number): Vec2s => {
    const n = Math.max(2, Math.round(length / pitch)), step = length / n, at: { s: number; c: number }[] = [];
    let walk = step * (0.5 + 0.25 * bad * rng.range(-1, 1));
    for (let i = 0; i < n; i++) {
      const even = (i + 0.5) * step, s = even + (walk - even) * Math.min(1, 1.1 * bad) + rng.range(-1, 1) * 0.12 * bad * step;
      walk += step * (1 + 0.42 * bad * rng.range(-1, 1.15));
      // (never into the corner: the hole round the corner needs its paper)
      if (s < 1.55 * r || s > length - 1.55 * r) { if (bad > 0.02) continue; }
      at.push({ s: Math.min(length - 1.55 * r, Math.max(1.55 * r, s)), c: r * bad * rng.range(-0.75, 0.6) });
    }
    at.sort((a, b) => a.s - b.s);
    const pts: Vec2s = [];
    at.forEach(({ s, c }, i) => {
      const others = [at[i - 1], at[i + 1]].filter(Boolean);
      const from = Math.asin(Math.min(1, Math.max(-1, -c / r)));
      for (let k = 0; k <= 28; k++) {
        const a = Math.PI - from - ((Math.PI - 2 * from) * k) / 28, x = s + r * Math.cos(a), y = Math.max(0, c + r * Math.sin(a));
        if (others.some((o) => (x - o.s) ** 2 + (y - o.c) ** 2 < r * r * 0.999)) continue;
        pts.push([x, y]);
      }
    });
    return pts;
  };
  // round the card, each side from left to right as one looks at it from outside in
  const top = side(W), right = side(H), bottom = side(W), left = side(H);
  return [
    [0, 0], ...(fold === 'top' ? [] : top).map(([s, d]): [number, number] => [s, d]),
    [W, 0], ...right.map(([s, d]): [number, number] => [W - d, s]),
    [W, H], ...bottom.map(([s, d]): [number, number] => [W - s, H - d]),
    [0, H], ...(fold === 'side' ? [] : left).map(([s, d]): [number, number] => [d, H - s]),
  ];
}
type Vec2s = [number, number][];
