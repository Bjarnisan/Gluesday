/**
 * An event -> the scraps it left (DOC-188 to DOC-190, DOC-197, DOC-198). Pure and seeded: every scrap draws from its own
 * stream, so a fader that changes how many there are never reshuffles the others.
 */
import type { CutToolId, PaperTypeId, Vec2 } from '../model/types';
import { getPaperType } from '../model/papers';
import { centroid, type Ring } from '../geometry/polygon';
import { laserSetupLite } from '../cut/laser';
import { offsetOuter, STICKER_LINER_MARGIN_MM } from '../model/sticker';
import { hashSeed, mulberry32 } from '../util/random';
import { ballRing, boxOf, boxRing, flakeRing, growBox, MIN_AREA_MM2, offsetRing, paperArea, ripPiece, splitWaste, uniteBox, unpackOutline, type Box } from './geometry';
import { bitsPerCut, clamp01, dripsPerGluing, spoiltChance, tapeEndChance, wasteMm, type DeskSkills } from './skill';
import { DESK_UNIT_MM, type CutSpan, type DeskEvent, type DeskOutline, type DeskPaper, type DiscardEvent, type DotEvent, type FilmEvent, type ScrapEdge, type ScrapKind, type ScrapShape, type SpecksEvent, type TapeEvent } from './types';

/** Most bits one event may leave, however much lettering it was. */
export const MAX_BITS_PER_EVENT = 48;

/** Tools that leave the sheet in one piece with a window in it. The others cut the waste up. */
const leavesSheet = (t: CutToolId): boolean => t === 'laser' || t === 'knife';
/** Width of the brown band beside a laser cut and a burnt edge, mm. */
const HEAT_MM: Partial<Record<CutToolId, number>> = { laser: 0.5, burned: 2.4 };

export interface CutSource {
  tool: CutToolId;
  paper: DeskPaper;
  out: DeskOutline;
  /** The printed photo the piece was cut from (null: plain paper, the sheet is as big as the waste makes it). */
  sheet: Box | null;
}

/** The sheet of a photo, in the piece's frame. */
export const sheetOf = (p: DeskPaper): Box | null => (p.pic ? { x0: -p.pic.w / 2, y0: -p.pic.h / 2, x1: p.pic.w / 2, y1: p.pic.h / 2 } : null);

export const thicknessOf = (t: PaperTypeId): number => getPaperType(t).thicknessMm;
const NO_EDGE = (tool: CutToolId): ScrapEdge => ({ tool, span: 'none', side: 'waste', heatMm: 0, smoke: null });

interface Raw {
  kind: ScrapKind;
  rings: Ring[];
  span: CutSpan;
  side?: 'waste' | 'piece';
  tool?: CutToolId;
  part?: number;
}

/** Puts raw outlines around their own middle and names them. */
function finish(ev: Pick<DeskEvent, 'id' | 'sd'>, paper: DeskPaper, tool: CutToolId, raw: Raw[], more: (r: Raw, i: number) => Partial<ScrapShape> = () => ({})): ScrapShape[] {
  const seen = new Map<string, number>();
  return raw.map((r, i) => {
    const c = centroid(r.rings[0]);
    const own = r.tool ?? tool;
    // named by kind and place among its kind, so that adding a trimming does not rename the holes
    const nth = seen.get(r.kind) ?? 0;
    seen.set(r.kind, nth + 1);
    const heatMm = r.span === 'none' ? 0 : (HEAT_MM[own] ?? 0);
    return {
      key: `${ev.id}:${r.kind}${nth}`,
      event: ev.id,
      kind: r.kind,
      rings: r.rings.map((q) => q.map(([x, y]) => [x - c[0], y - c[1]] as Vec2)),
      off: c,
      area: paperArea(r.rings),
      edge: { tool: own, span: r.span, side: r.side ?? 'waste', heatMm, smoke: own === 'laser' && heatMm ? ([0.6, -0.8] as Vec2) : null },
      paper,
      part: r.part ?? 0,
      seed: hashSeed(ev.sd, r.kind, nth),
      ...more(r, i),
    };
  });
}

/**
 * The dots of a hole punch: round, clean cut, but none quite like the next: the die squashes the paper a hair out of round and
 * now and then leaves a little tag where it did not sever the last fibres.
 */
export function dotScraps(ev: DotEvent): ScrapShape[] {
  const out: ScrapShape[] = [];
  for (let i = 0; i + 3 < ev.dots.length; i += 4) {
    const [n, d, x, y] = ev.dots.slice(i, i + 4);
    const seed = hashSeed(ev.sd, 'dot', n), rnd = mulberry32(seed);
    const r = (d * DESK_UNIT_MM) / 2, squash = 0.012 + 0.022 * rnd(), a0 = rnd() * 7, p3 = rnd() * 7;
    const tag = rnd() < 0.45 ? rnd() * 2 * Math.PI : -9, tall = r * (0.07 + 0.08 * rnd());
    const ring: Vec2[] = Array.from({ length: 128 }, (_, j) => {
      const a = (j / 128) * 2 * Math.PI;
      const off = Math.abs(Math.atan2(Math.sin(a - tag), Math.cos(a - tag)));
      const q = r * (1 + squash * Math.cos(2 * (a - a0)) + 0.008 * Math.cos(3 * a + p3) + 0.004 * Math.cos(7 * a + 2 * p3) + 0.0025 * Math.cos(13 * a + 3 * a0) + 0.0015 * (rnd() - 0.5)) + (tag > -9 ? tall * Math.max(0, 1 - off / 0.22) : 0);
      return [q * Math.cos(a), q * Math.sin(a)];
    });
    out.push({
      key: `${ev.id}:dot${n}`, event: ev.id, kind: 'dot', rings: [ring], off: [x * DESK_UNIT_MM, y * DESK_UNIT_MM], area: Math.PI * r * r,
      edge: NO_EDGE('scissors'), paper: ev.paper, part: 0, seed, ...(ev.flip ? { flip: true } : {}),
    });
  }
  return out;
}

/** What cutting a piece out left behind. */
export function cutScraps(ev: Pick<DeskEvent, 'id' | 'sd'>, src: CutSource, skills: DeskSkills): ScrapShape[] {
  const pieces = unpackOutline(src.out);
  const { cutting } = skills;
  const { tool, paper } = src;
  const waste = wasteMm(cutting);
  const raw: Raw[] = [];
  const rnd = (what: string, i = 0): number => mulberry32(hashSeed(ev.sd, what, i))();
  const kerf = tool === 'laser' ? laserSetupLite(cutting, paper.t, ev.sd).kerfMm : 0;
  const usable = pieces.map((rings, part) => ({ rings, part, box: boxOf([rings[0]]) }));

  if (leavesSheet(tool)) {
    // one sheet, every piece a window in it. Several pieces (letters) are laid out in rows, as on a real sheet: on the card
    // they may overlap
    const gap = Math.max(2, waste * 0.45);
    const rowW = Math.max(...usable.map((u) => u.box.x1 - u.box.x0), Math.sqrt(usable.reduce((s, u) => s + (u.box.x1 - u.box.x0 + gap) * (u.box.y1 - u.box.y0 + gap), 0)) * 1.3);
    let x = 0, y = 0, rowH = 0;
    const windows: Ring[] = usable.map((u) => {
      const ring = kerf ? offsetRing(u.rings[0], kerf) : u.rings[0];
      if (usable.length === 1) return ring;
      const w = u.box.x1 - u.box.x0, h = u.box.y1 - u.box.y0;
      if (x > 0 && x + w > rowW) (x = 0), (y += rowH + gap), (rowH = 0);
      const dx = x - u.box.x0, dy = y - u.box.y0;
      x += w + gap;
      rowH = Math.max(rowH, h);
      return ring.map(([px, py]) => [px + dx, py + dy] as Vec2);
    });
    let sheet = growBox(boxOf(windows), waste);
    if (src.sheet && usable.length === 1) sheet = uniteBox(sheet, src.sheet);
    raw.push({ kind: 'sheet', rings: [boxRing(sheet), ...windows], span: 'all', part: 0 });
  } else {
    const budget = Math.max(1, Math.floor(MAX_BITS_PER_EVENT / Math.max(1, usable.length)));
    for (const u of usable.slice(0, MAX_BITS_PER_EVENT)) {
      const edge = 2 * (u.box.x1 - u.box.x0 + u.box.y1 - u.box.y0);
      const folded = tool === 'folded' ? 0.4 : 1; // (most of the edge was turned under, not cut off)
      const n = Math.max(1, Math.min(budget, Math.round(bitsPerCut(cutting) * folded * Math.min(1.8, Math.max(0.2, Math.sqrt(edge / 300))) + rnd('bits', u.part) - 0.5)));
      let sheet = growBox(u.box, usable.length > 1 ? waste * 0.4 : waste);
      if (src.sheet && usable.length === 1) sheet = uniteBox(growBox(u.box, Math.max(3, waste * 0.3)), src.sheet);
      for (const b of splitWaste(u.rings[0], sheet, n, hashSeed(ev.sd, 'split', u.part))) raw.push({ kind: tool === 'torn' ? 'strip' : 'snip', rings: [b.ring], span: b.span, part: u.part });
    }
  }
  // holes drop out (letter counters too)
  for (const u of usable)
    for (const h of u.rings.slice(1)) {
      if (paperArea([h]) < MIN_AREA_MM2 * 2) continue;
      raw.push({ kind: 'hole', rings: [kerf ? offsetRing(h, -kerf) : h], span: 'all', part: u.part });
    }
  // second cuts of a knife that was not sure: hair-thin slivers
  if (tool === 'knife') {
    const n = Math.round(4 * (1 - cutting) * rnd('slivers') + 0.2);
    for (let i = 0; i < n; i++) raw.push({ kind: 'sliver', rings: [flakeRing(3 + 5 * rnd('sliver', i), 3.2, hashSeed(ev.sd, 'sliver', i))], span: 'all' });
  }
  if (tool === 'burned') {
    const n = Math.round(4 + 9 * (1 - cutting) + 3 * rnd('char'));
    for (let i = 0; i < n; i++) raw.push({ kind: 'char', rings: [flakeRing(1.2 + 3.6 * rnd('charsize', i) ** 2, 1.25, hashSeed(ev.sd, 'char', i))], span: 'none' });
    for (let i = 0; i < n; i++) raw.push({ kind: 'ash', rings: [flakeRing(0.5 + 0.9 * rnd('ashsize', i), 1.1, hashSeed(ev.sd, 'ash', i))], span: 'none' });
  }
  // a first try that went wrong, crumpled up
  if (rnd('spoilt') < spoiltChance(cutting)) {
    const all = usable.reduce((s, u) => s + (u.box.x1 - u.box.x0 + waste) * (u.box.y1 - u.box.y0 + waste), 0);
    raw.push({ kind: 'ball', rings: [ballRing(all * (0.5 + 0.4 * rnd('ball')), thicknessOf(paper.t), hashSeed(ev.sd, 'spoilt'))], span: 'none' });
  }
  return finish(ev, paper, tool, raw);
}

/** The stretches of a half that are not the old outline of the piece: the rip. Rings are turned so that none starts inside one. */
function ripSpans(half: Ring[], mine: (p: Vec2) => boolean): NonNullable<ScrapShape['rip']> {
  const out: NonNullable<ScrapShape['rip']> = [];
  half.forEach((r, ring) => {
    const first = r.findIndex(mine);
    if (first > 0) r.push(...r.splice(0, first)); // (now it starts on the old outline)
    let from = -1;
    for (let i = 0; i <= r.length; i++) {
      const torn = i < r.length && !mine(r[i]);
      if (torn && from < 0) from = i;
      if (!torn && from >= 0) {
        if (i - from > 1) out.push({ ring, from, to: i - 1 });
        from = -1;
      }
    }
  });
  return out;
}

/** The points of a piece that was never torn here: those of its old outline. */
const keptFrom = (piece: Ring[]): ((p: Vec2) => boolean) => {
  const old = new Set(piece.flat().map((p) => `${p[0]},${p[1]}`));
  return (p) => old.has(`${p[0]},${p[1]}`);
};

/** Away from a stored torn edge (the outline was traced anew there, so "near" is within a grid cell or so). */
const awayFrom = (torn: number[]): ((p: Vec2) => boolean) => {
  const line: Vec2[] = [];
  for (let i = 0; i + 1 < torn.length; i += 2) line.push([torn[i] * DESK_UNIT_MM, torn[i + 1] * DESK_UNIT_MM]);
  return ([x, y]) => line.every((b, i) => {
    const a = line[i - 1] ?? b;
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t) > 0.7;
  });
};

/** A deleted piece on the desk. */
export function discardScraps(ev: DiscardEvent): ScrapShape[] {
  return shapesOf(ev).map((s) => ({ ...s, ...(s.kind === 'piece' || s.kind === 'half' || s.kind === 'letter' ? { shot: s.key } : {}), ...(ev.taken?.includes(s.key) ? { gone: true as const } : {}) }));
}

function shapesOf(ev: DiscardEvent): ScrapShape[] {
  const pieces = unpackOutline(ev.out);
  if (!pieces.length) return [];
  const total = pieces.reduce((s, p) => s + paperArea(p), 0);
  const far = ev.far ? { far: ev.far } : {};
  // (what it carries whichever way it lies: the mirroring and what was drawn on it)
  const flip = { ...(ev.flip ? { flip: true } : {}), ...(ev.ink ? { ink: ev.ink } : {}) };
  if (ev.how === 'ball') return finish(ev, ev.paper, ev.tool, [{ kind: 'ball', rings: [ballRing(total, thicknessOf(ev.paper.t), ev.sd)], span: 'none', side: 'piece' }], () => far);
  // a sticker folds onto itself, sticky side in: a wad much smaller than a paper ball
  if (ev.how === 'wad') return finish(ev, ev.paper, ev.tool, [{ kind: 'wad', rings: [ballRing(total * 0.45, 0.1, ev.sd)], span: 'none', side: 'piece' }]);
  // torn on its way off: the outlines are already what came off, only the torn edge is left to mark
  if (ev.torn && (ev.how === 'aside' || ev.how === 'ripped')) {
    const kind: ScrapKind = ev.how === 'ripped' ? 'half' : 'piece';
    return finish(ev, ev.paper, ev.tool, pieces.map((rings, part): Raw => ({ kind, rings, span: 'all', side: 'piece', part })), (r) => ({ rip: ripSpans(r.rings, awayFrom(ev.torn!)), ...flip }));
  }
  if (ev.how === 'ripped') {
    const raw = pieces.flatMap((p, part) => ripPiece(p, hashSeed(ev.sd, 'rip', part)).map((rings): Raw => ({ kind: 'half', rings, span: 'all', side: 'piece', part })));
    return finish(ev, ev.paper, ev.tool, raw, (r) => ({ rip: ripSpans(r.rings, keptFrom(pieces[r.part ?? 0])), ...flip }));
  }
  return finish(ev, ev.paper, ev.tool, pieces.map((rings, part): Raw => ({ kind: ev.how === 'scattered' ? 'letter' : 'piece', rings, span: 'all', side: 'piece', part })), () => flip);
}

/** The backing a sticker left: a die-cut one a little bigger than the sticker, or a corner of the sheet with a gap (kiss-cut). */
export function linerScraps(ev: Pick<DeskEvent, 'id' | 'sd'>, src: { clear: boolean; out: DeskOutline }, kiss: boolean): ScrapShape[] {
  const paper: DeskPaper = { t: 'vellum', c: src.clear ? '#eef1f0' : '#f3f0e8' };
  const pieces = unpackOutline(src.out).slice(0, 12);
  const raw = pieces.flatMap((p, part): Raw[] => {
    if (kiss) return [{ kind: 'liner', rings: [boxRing(growBox(boxOf([p[0]]), 6)), p[0]], span: 'all', tool: 'laser', part }];
    const outer = offsetOuter([p[0]], STICKER_LINER_MARGIN_MM)[0];
    return outer ? [{ kind: 'liner', rings: [outer], span: 'all', tool: 'laser', side: 'piece', part }] : [];
  });
  return finish(ev, paper, 'laser', raw, () => (src.clear ? { clear: true } : {})).map((s) => ({ ...s, edge: { ...s.edge, heatMm: 0, smoke: null } }));
}

export function tapeScraps(ev: TapeEvent, skills: DeskSkills): ScrapShape[] {
  const rnd = mulberry32(hashSeed(ev.sd, 'tape'));
  const paper: DeskPaper = { t: 'printer', c: ev.c };
  if (ev.what === 'wad') return finish(ev, paper, 'torn', [{ kind: 'wad', rings: [ballRing(ev.w * ev.l * 0.7, 0.1, ev.sd)], span: 'none' }], () => ({ tape: ev.tape }));
  if (rnd() >= tapeEndChance(skills.tidiness)) return [];
  const l = 5 + 14 * rnd() * (1 - 0.6 * clamp01(skills.tidiness));
  const w = ev.w;
  // one end torn against the dispenser's teeth, the other end by hand
  const teeth = Math.max(4, Math.round(w / 1.4));
  const ring: Ring = [];
  for (let i = 0; i <= teeth * 2; i++) ring.push([-w / 2 + (w * i) / (teeth * 2), -l / 2 + (i % 2 ? 0.7 : 0)]);
  for (let i = 0; i <= 8; i++) ring.push([w / 2 - (w * i) / 8, l / 2 + (i % 8 ? (rnd() - 0.5) * 1.6 : 0)]);
  return finish(ev, paper, 'torn', [{ kind: 'tape-end', rings: [ring], span: 'none' }], () => ({ tape: ev.tape }));
}

const flat = (ev: Pick<DeskEvent, 'id' | 'sd'>, kind: 'film' | 'specks', discs: [number, number, number][], paper: DeskPaper): Omit<ScrapShape, 'glue'> => ({
  key: `${ev.id}:${kind}0`, event: ev.id, kind, rings: [], discs, off: [0, 0], area: discs.reduce((s, d) => s + Math.PI * d[2] * d[2], 0),
  edge: NO_EDGE('knife'), paper, part: 0, seed: hashSeed(ev.sd, kind),
});

/** The empty ring and the card, for the two kinds of scrap that say themselves where they lie. */
export interface CardBounds {
  w: number;
  h: number;
  clearMm: number;
  hand: 'left' | 'right';
}

/** Glue that ran off, or drips beside the card. Nothing of it is ever on the card, whatever the stored numbers say. */
export function filmScraps(ev: FilmEvent, skills: DeskSkills, card: CardBounds): ScrapShape[] {
  const discs: [number, number, number][] = [];
  const add = (x: number, y: number, r: number): void => {
    const room = distToCard(x, y, card);
    if (room > 0.05) discs.push([x, y, Math.min(r, room)]);
  };
  if (ev.discs) for (let i = 0; i + 2 < ev.discs.length; i += 3) add(ev.discs[i] * DESK_UNIT_MM, ev.discs[i + 1] * DESK_UNIT_MM, ev.discs[i + 2] * DESK_UNIT_MM);
  if (ev.drip) {
    const n = Math.floor(dripsPerGluing(skills.tidiness) * (0.5 + mulberry32(hashSeed(ev.sd, 'drips'))()));
    for (let i = 0; i < n; i++) {
      const r = mulberry32(hashSeed(ev.sd, 'drip', i));
      const x = card.w + card.clearMm + 4 + r() * 70;
      add(card.hand === 'left' ? card.w - x : x, card.h * (0.15 + 0.8 * r()), 0.6 + 2.6 * r() ** 2);
    }
  }
  return discs.length ? [{ ...flat(ev, 'film', discs, { t: 'printer' }), glue: ev.glue }] : [];
}

/** How far a point is outside the card (0 or less on it). */
export function distToCard(x: number, y: number, card: { w: number; h: number }): number {
  const dx = Math.max(-x, x - card.w), dy = Math.max(-y, y - card.h);
  return dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy);
}

/** Glitter over the edge: most of it lands near the card, on the side it was blown to. */
export function specksScraps(ev: SpecksEvent, card: CardBounds): ScrapShape[] {
  const a = (ev.dir * Math.PI) / 180;
  const d: Vec2 = [Math.sin(a), -Math.cos(a)];
  const discs: [number, number, number][] = [];
  for (let i = 0; i < ev.n; i++) {
    const r = mulberry32(hashSeed(ev.sd, 'speck', i));
    // from a point on the card, along the way it was blown, to just over the edge and then some
    const px = card.w * r(), py = card.h * r();
    const turn = (r() - 0.5) * 0.9;
    const v: Vec2 = [d[0] * Math.cos(turn) - d[1] * Math.sin(turn), d[0] * Math.sin(turn) + d[1] * Math.cos(turn)];
    const tx = v[0] > 0 ? (card.w - px) / v[0] : v[0] < 0 ? -px / v[0] : Infinity;
    const ty = v[1] > 0 ? (card.h - py) / v[1] : v[1] < 0 ? -py / v[1] : Infinity;
    const t = Math.min(tx, ty) + 0.4 - 16 * Math.log(1 - 0.98 * r());
    const x = px + v[0] * t, y = py + v[1] * t;
    const size = 0.1 + 0.14 * r();
    if (distToCard(x, y, card) > size) discs.push([x, y, size]);
  }
  return discs.length ? [{ ...flat(ev, 'specks', discs, { t: 'printer', c: ev.c }) }] : [];
}
