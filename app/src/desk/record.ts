/**
 * An edit -> what it left on the desk (DOC-188, DOC-195, DOC-197 to DOC-200). Pure: compares the card before and after one
 * `updateProject` and returns the card with new events. Because the desk is part of the project, one edit and its scraps are
 * one undo step, and Undo, Redo, the History panel and saved histories bring back the exact desk without any code here.
 *
 * What counts:
 *  - a new paper piece was cut out: one cut event, its outline is read from the card (nothing stored);
 *  - while that piece is still IN THE HAND (not put down since: session.ts) every other cut of it is free, the open event
 *    simply shows the newest outline;
 *  - a later recut freezes the old outline, throws the old piece away and opens a new event;
 *  - resizing is never a recut; style switches and card-wide defaults leave nothing.
 */
import type { GlueTypeId, ID, Layer, Project, Vec2 } from '../model/types';
import { resolveLook } from '../model/look';
import { getPaperType } from '../model/papers';
import { layerScaleXY } from '../engine/layerGeometry';
import { GLITTER_INKS } from '../glitter/model';
import { keptSpots, type KeptSpots } from '../glitter/spots/record';
import { hashSeed } from '../util/random';
import { letterOf, type FallenLetters } from '../state/letGo';
import { tearOf, type Tear } from '../fx/tear';
import { ownCorner, tornPath } from '../fx/torn';
import { paperFx } from '../fx/paperFx';
import { clipOutline } from '../fx/plan';
import type { Pt } from '../fx/types';
import { grainAngleFor } from '../model/grain';
import { unpackStroke } from '../build/drawing';
import { groupIndex } from '../model/groups';
import { compactOutline, packRing, unpackOutline } from './geometry';
import { pieceFootprint } from '../model/peelMarks';
import { decideDiscard } from './discard';
import { emptyDesk, nextNo, settle } from './log';
import { cutKey, describePiece, isPaperPiece, type OutlineSource, type PieceDesc } from './piece';
import { pileFor, pileRadius, sourceKey } from './piles';
import { cardBounds } from './scene';
import { distToCard } from './shapes';
import { deskSkills } from './skill';
import { DESK_MAX_INK, DESK_MAX_INK_POINTS, DESK_UNIT_MM, type Desk, type DeskInk, type DeskEvent, type DeskOutline, type PileSpot } from './types';

export interface RecordContext {
  /** The newest build of a layer (its outline before this edit). */
  outlineOf?: OutlineSource;
  /** Pieces in the hand: cut a moment ago and not put down yet. */
  inHand?: ReadonlySet<ID>;
  /** What is picked. Recuts of pieces that are not picked are bulk changes and leave nothing. Absent = everything counts. */
  picked?: ReadonlySet<ID>;
  /** Ctrl+X: the pieces are taken into the hand, not thrown away. */
  hold?: boolean;
  /** Pieces that arrive were in the hand already (the first paste after Ctrl+X): nothing is cut. */
  held?: boolean;
  /** What leaves came off by itself (state/letGo.ts): it lies there whole. With the letters that fell off lettering that stays. */
  fell?: FallenLetters;
  /** 0 calm .. 1 fed up (discard.ts moodFrom). */
  mood?: number;
}

export interface Recorded {
  project: Project;
  /** Pieces that were cut in this edit: they are in the hand now. */
  cut: ID[];
  /** How many pieces were thrown away. */
  discarded: number;
}

type EventBody = DeskEvent extends infer E ? (E extends DeskEvent ? Omit<E, 'id' | 'sd'> : never) : never;

/** Longest film kept from one brush stroke (discs). */
const MAX_FILM_DISCS = 120;

/** A copy as plain data (the layer may be a draft). */
const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** What comes off a piece that tears, and its torn edge (fx/torn.ts, as the animation cuts it). */
function tornOff(l: Layer, d: PieceDesc, tear: Tear): { out: DeskOutline; torn?: number[] } {
  const rings = unpackOutline(d.out)[0] as Pt[][];
  const flip = !!l.transform.flipX;
  const g = grainAngleFor(l);
  const bite = tear.kind === 'small' ? Math.round(tear.share * 1000) / 1000 : 0;
  const path = tornPath({ rings, corner: ownCorner(tear.corner, flip), bite, grainAngle: flip ? Math.PI - g : g, paper: paperFx(d.paper.t), seed: l.seed });
  const sides = bite ? [{ path, left: false, bite: true }] : [{ path, left: false }, { path, left: true }];
  const out = sides.flatMap((s) => compactOutline(clipOutline(rings, [s])));
  return out.length ? { out, torn: packRing(path) } : { out: d.out };
}

/** The runs of a line that are not under any of these outlines (per piece its rings, flat, tenths of a mm). */
function bare(points: number[][], above: number[][][]): number[][][] {
  if (!above.length) return points.length ? [points] : [];
  const covered = ([u, v]: number[]): boolean =>
    above.some((rings) => {
      let inside = false;
      for (const r of rings)
        for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2)
          if (r[i + 1] > v * 10 !== r[j + 1] > v * 10 && u * 10 < ((r[j] - r[i]) * (v * 10 - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) inside = !inside;
      return inside;
    });
  const runs: number[][][] = [[]];
  points.forEach((b, i) => {
    const a = points[Math.max(0, i - 1)];
    // (a mouse line has long straight steps: walk them)
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5));
    for (let k = 1; k <= n; k++) {
      const q = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
      if (covered(q)) runs.push([]);
      else runs[runs.length - 1].push(q);
    }
  });
  return runs.filter((r) => r.length);
}

/** The lines drawn on a piece that is leaving (ui/viewport/DrawSurface ties them to it), in its own frame. */
function inkOn(p: Project, l: Extract<Layer, { kind: 'image' | 'text' | 'shape' }>): DeskInk[] {
  const perMm = p.canvas.dpi / 25.4;
  const [sx, sy] = layerScaleXY(l.transform);
  const out: DeskInk[] = [];
  const groups = groupIndex(p);
  for (const d of p.layers) {
    if (d.kind !== 'text' || !d.written?.strokes || !groups.visible(d)) continue;
    for (const s of d.written.strokes) {
      const on = s.on?.find((h) => h.id === l.id);
      if (!on) continue;
      const [a, b, , c, e, , x0, y0] = on.m;
      const { points, widthMm, color, tool } = unpackStroke(s);
      const w = (widthMm * Math.sqrt(Math.abs(a * e - b * c) * sx * sy)) / DESK_UNIT_MM;
      // (what lay on a piece above this one went onto that one; `on` is topmost first)
      for (const run of bare(points, s.on!.slice(0, s.on!.indexOf(on)).map((h) => h.r))) {
        const step = Math.ceil(run.length / DESK_MAX_INK_POINTS);
        const q = run
          .filter((_, i) => i % step === 0 || i === run.length - 1)
          .flatMap(([u, v]) => {
            const x = u * perMm, y = v * perMm;
            return [(a * x + c * y + x0) * (sx / perMm), (b * x + e * y + y0) * (sy / perMm)].map((mm) => Math.round(mm / DESK_UNIT_MM));
          });
        out.push({ t: tool, c: color, w: Math.max(1, Math.round(w)), p: q });
      }
    }
  }
  return out.slice(-DESK_MAX_INK);
}

export function recordDesk(prev: Project, next: Project, ctx: RecordContext = {}): Recorded {
  const same: Recorded = { project: next, cut: [], discarded: 0 };
  if (prev.layers === next.layers || prev.id !== next.id || prev.styleId !== next.styleId) return same;

  let desk: Desk = next.desk ?? emptyDesk();
  const before = new Map(prev.layers.map((l) => [l.id, l] as const));
  const after = new Map(next.layers.map((l) => [l.id, l] as const));
  const cut: ID[] = [];
  let discarded = 0;
  const { tidiness } = deskSkills(prev);

  const add = (body: EventBody, from: { p: Project; l: Layer } | null, ...what: (string | number)[]): void => {
    const n = nextNo(desk);
    const pile = from ? { pile: pileOf(from.p, from.l) } : {};
    // (the seed is made of what was done, so doing something else after an undo leaves other scraps)
    const e = { id: `s${n}`, sd: hashSeed(prev.id, n, body.k, ...what), ...pile, ...body } as DeskEvent;
    desk = { ...desk, events: [...desk.events, e] };
  };
  const keyOf = (p: Project, l: Layer): string => sourceKey(l, isPaperPiece(l) ? resolveLook(p, l).paper.type : 'printer');
  /** The pile for the scraps of a layer: its own (a peeled piece lies by its offcuts), else that of its source. */
  const pileOf = (p: Project, l: Layer): PileSpot => {
    const own = desk.events.find((e) => e.pile && 'of' in e && e.of === l.id);
    if (own) return { ...own.pile! };
    const card = cardBounds(next);
    const mm = 25.4 / Math.max(1, p.canvas.dpi);
    const size = pieceFootprint(l, p.canvas.dpi);
    const x = l.transform.x * mm, y = l.transform.y * mm;
    return pileFor(desk.events, keyOf(p, l), [card.hand === 'left' ? card.w - x : x, y],
      pileRadius(size ? Math.max(size.w, size.h) * mm : 20, tidiness), card, hashSeed(p.id, l.id));
  };
  /** A piece still in the hand got another colour of paper: its offcuts go to that colour's pile. */
  const repile = (l: Layer): void => {
    const mine = (e: DeskEvent): boolean => !!e.pile && 'of' in e && e.of === l.id;
    const had = desk.events.find(mine)?.pile;
    if (!had || had.k === keyOf(next, l)) return;
    const all = desk.events;
    desk = { ...desk, events: all.filter((e) => !mine(e)) };
    const pile = pileOf(next, l);
    desk = { ...desk, events: all.map((e) => (mine(e) ? { ...e, pile: { ...pile } } : e)) };
  };
  const descs = new Map<ID, PieceDesc | null>();
  const describeOld = (l: Layer): PieceDesc | null => {
    if (!isPaperPiece(l)) return null;
    if (!descs.has(l.id)) descs.set(l.id, describePiece(prev, l, ctx.outlineOf?.(l.id)));
    return descs.get(l.id)!;
  };
  /** Freezes the outlines that were read from this piece: it is about to change or leave. */
  const freeze = (l: Layer): void => {
    if (!desk.events.some((e) => (e.k === 'cut' || e.k === 'liner') && e.of === l.id && !e.was)) return;
    const d = describeOld(l);
    const sticker = isPaperPiece(l) ? l.sticker : undefined;
    desk = {
      ...desk,
      events: desk.events.flatMap((e): DeskEvent[] => {
        if ((e.k !== 'cut' && e.k !== 'liner') || e.of !== l.id || e.was) return [e];
        if (!d) return [];
        if (e.k === 'cut') return [{ ...e, was: { tool: d.tool, paper: d.paper, out: d.out } }];
        if (!sticker || sticker.liner) return []; // (never peeled off)
        return [{ ...e, was: { ...(sticker.backing === 'clear' ? { clear: true as const } : {}), out: d.out } }];
      }),
    };
  };
  const spotsOn = (l: Layer): { spots?: KeptSpots } => {
    const spots = l.kind === 'image' ? keptSpots(prev, l.id) : null;
    return spots ? { spots } : {};
  };
  const discard = (l: Layer, letters?: readonly string[]): void => {
    if (!isPaperPiece(l)) return;
    const outline = ctx.outlineOf?.(l.id);
    const mine = letters && ((key: string) => letters.includes(/\d+$/.exec(key)?.[0] ?? ''));
    // (the piece itself leaves, at the size it has now: the size it was cut at only says what was trimmed off)
    const d = describePiece(prev, { ...l, cutScale: undefined }, outline, mine);
    if (!d) return;
    if (ctx.fell) {
      const ink = inkOn(prev, l);
      const of = letters ? letterOf(l.id, letters[0]) : l.id;
      // (it lies by itself on the side of the card it came off, not on the pile of what it was cut from: that may be out of sight)
      const card = cardBounds(next), mm = 25.4 / Math.max(1, prev.canvas.dpi);
      const size = letters ? undefined : pieceFootprint(l, prev.canvas.dpi);
      const g = mine && outline?.pieces.find((q) => mine(q.key));
      const x = (l.transform.x + (g?.rings[0]?.[0] ? (g.rings[0][0][0] / (outline?.buildScale || 1)) * l.transform.scale : 0)) * mm, y = l.transform.y * mm;
      const near: [number, number] = [x < card.w / 2 ? -card.clearMm - 12 : card.w + card.clearMm + 12, Math.min(card.h * 0.88, Math.max(card.h * 0.12, y))];
      if (card.hand === 'left') near[0] = card.w - near[0];
      const pile = pileFor(desk.events, `fell:${of}`, near, size ? Math.min(40, (Math.max(size.w, size.h) * mm) / 2) : 9, card, hashSeed(l.seed, of));
      add({ k: 'discard', of, pile, how: d.out.length > 1 ? 'scattered' : 'aside', tool: d.tool, paper: d.paper, out: d.out, ...(l.transform.flipX ? { flip: true as const } : {}), ...(ink.length && !letters ? { ink } : {}), src: plain(l), ...spotsOn(l) }, { p: prev, l }, l.id, l.seed, 'fell', letters?.[0] ?? '');
      return;
    }
    const look = resolveLook(prev, l);
    const ink = inkOn(prev, l);
    const src = plain(l);
    const n = nextNo(desk);
    const tear = tearOf(prev, l, next.updatedAt);
    const how = decideDiscard({
      torn: tear?.kind === 'half',
      skill: tidiness, glued: look.glue.type !== 'none' && prev.editMode !== 'dry-fit', thicknessMm: look.paper.thicknessMm ?? getPaperType(d.paper.t).thicknessMm,
      mood: ctx.mood ?? 0, sticker: !!l.sticker && !l.sticker.liner, parts: d.out.length, seed: hashSeed(prev.id, n, 'how', l.id, l.seed),
    });
    // (the same shape the animation ends with: a small rip leaves the bite behind, a tear in half gives these two)
    const fits = tear && l.kind !== 'text' && d.out.length === 1 && how.how === (tear.kind === 'half' ? 'ripped' : 'aside');
    add({ k: 'discard', of: l.id, how: how.how, tool: d.tool, paper: d.paper, ...(fits ? tornOff(l, d, tear) : { out: d.out }), ...(how.far ? { far: how.far } : {}), ...(l.transform.flipX ? { flip: true as const } : {}), ...(ink.length ? { ink } : {}), src, ...spotsOn(l) }, { p: prev, l }, l.id, l.seed, how.how);
    discarded++;
  };
  /** A piece was cut (or a sticker peeled off its backing). */
  const open = (l: Layer): void => {
    if (!isPaperPiece(l)) return;
    if (l.sticker) {
      if (!l.sticker.liner) add({ k: 'liner', of: l.id }, { p: next, l }, l.id, l.seed);
    } else add({ k: 'cut', of: l.id }, { p: next, l }, l.id, cutKey(l), resolveLook(next, l).cut.seed);
    cut.push(l.id);
  };

  // 1. what left the card
  for (const l of prev.layers) {
    if (after.has(l.id)) continue;
    freeze(l);
    if (ctx.hold) continue;
    if (isPaperPiece(l)) discard(l);
    else if (l.kind === 'tape') add({ k: 'tape', of: l.id, what: 'wad', tape: l.tape, c: l.color, w: l.widthMm, l: l.lengthMm }, { p: prev, l }, l.id, l.seed);
  }

  for (const [id, letters] of Object.entries(ctx.fell ?? {})) {
    const l = before.get(id);
    if (l && after.has(id)) for (const k of letters) discard(l, [k]);
  }

  let gluing: { glue: GlueTypeId; of: ID } | null = null;
  for (const l of next.layers) {
    const was = before.get(l.id);
    if (was === l) continue;
    // the little sibling brings its things finished: no offcuts, drips or spilled specks of theirs land on your desk
    if (l.sibling) {
      const its = (e: DeskEvent): boolean => e.k === 'discard' && e.of === l.id;
      if (!was && desk.events.some(its)) desk = { ...desk, events: desk.events.filter((e) => !its(e)) };
      continue;
    }

    // 2. what arrived
    if (!was) {
      const back = desk.events.some((e) => (e.k === 'discard' || (e.k === 'tape' && e.what === 'wad')) && e.of === l.id);
      if (back) {
        // put back on the card: its scrap leaves the desk, and nothing new is cut
        desk = { ...desk, events: desk.events.filter((e) => !((e.k === 'discard' || (e.k === 'tape' && e.what === 'wad')) && e.of === l.id)) };
        continue;
      }
      if (ctx.held) continue;
      if (l.kind === 'tape') add({ k: 'tape', of: l.id, what: 'end', tape: l.tape, c: l.color, w: l.widthMm, l: l.lengthMm }, { p: next, l }, l.id, l.seed);
      open(l);
    } else if (isPaperPiece(l) && isPaperPiece(was)) {
      // 3. what was cut again, or became a sticker
      if (ctx.inHand?.has(l.id)) repile(l);
      const sticker = !!l.sticker && !l.sticker.liner, wasSticker = !!was.sticker && !was.sticker.liner;
      if (sticker !== wasSticker) {
        if (sticker && !was.sticker) freeze(was);
        if (sticker && !desk.events.some((e) => e.k === 'liner' && e.of === l.id && !e.was)) open(l);
      } else if (!sameCut(was, l) && !ctx.inHand?.has(l.id) && (!ctx.picked || ctx.picked.has(l.id))) {
        freeze(was);
        discard(was);
        open(l);
      }
    }

    // 4. glue: what runs off the card, and what drips beside it
    if (l.kind === 'glue') {
      const old = was && was.kind === 'glue' ? was.strokes.length : 0;
      if (l.strokes.length > old) {
        const discs = runOff(next, l, l.strokes.slice(old));
        if (discs.length) add({ k: 'film', glue: l.glue === 'none' ? 'glue-stick' : l.glue, discs }, null, l.id, old);
      }
    } else if (isPaperPiece(l) && next.editMode !== 'dry-fit' && !gluing) {
      const glue = resolveLook(next, l).glue.type;
      const fresh = glue !== 'none' && WET.has(glue) && (!was || (was.look.glue !== l.look.glue && resolveLook(prev, was).glue.type === 'none') || (l.gluedAt !== undefined && l.gluedAt !== was.gluedAt));
      if (fresh) gluing = { glue, of: l.id };
    } else if (l.kind === 'glitter') {
      const old = was && was.kind === 'glitter' ? was : null;
      const lost = l.stats.offCard - (old?.stats.offCard ?? 0);
      const a = l.actions[l.actions.length - 1];
      if (a && lost > 0 && l.actions.length > (old?.actions.length ?? 0)) {
        // (a pour spills every way; the seed picks where most of it went)
        add({ k: 'specks', c: inkHex(a.k === 'pour' ? a.ink : l.inks[0]), n: Math.min(400, Math.max(1, Math.round(lost))), dir: a.k === 'blow' ? a.dirDeg : hashSeed(a.seed, 'way') % 360 }, null, l.id, a.seed);
      }
    }
  }
  if (gluing) add({ k: 'film', glue: gluing.glue, drip: true }, null, gluing.of);

  if (desk === (next.desk ?? desk) && !desk.events.length) return same;
  const settled = settle(desk);
  if (settled === next.desk) return { project: next, cut, discarded };
  if (settled) return { project: { ...next, desk: settled }, cut, discarded };
  const { desk: _none, ...rest } = next;
  return { project: rest, cut, discarded };
}

/** Colour of an ink id or lattice key (`gold`, `gold:fine`). */
const inkHex = (key: string | undefined): string => (GLITTER_INKS.find((i) => key === i.id || key?.startsWith(`${i.id}:`)) ?? GLITTER_INKS[0]).hex;

/** Glues that come out of a bottle or a gun and can drip. */
const WET: ReadonlySet<GlueTypeId> = new Set(['pva', 'rubber-cement', 'glitter-glue', 'hot-glue']);

/** Same cut? By reference first (immer keeps what did not change), so a drag costs nothing. */
function sameCut(a: Layer, b: Layer): boolean {
  if (a.kind !== b.kind) return true;
  const look = a.look === b.look || a.look.cut === b.look.cut;
  if (look) {
    if (a.kind === 'image' && b.kind === 'image' && a.maskAssetId === b.maskAssetId && a.sourceAssetId === b.sourceAssetId && a.crop === b.crop) return true;
    if (a.kind === 'text' && b.kind === 'text' && a.text === b.text && a.fontId === b.fontId && a.backing === b.backing) return true;
    if (a.kind === 'shape' && b.kind === 'shape' && a.shape === b.shape && a.points === b.points) return true;
  }
  return cutKey(a) === cutKey(b);
}

/** The part of these brush strokes that lies beside the card, as discs in stored units; it thins out towards the card. */
export function runOff(project: Project, layer: Extract<Layer, { kind: 'glue' }>, strokes: readonly { points: Vec2[]; widthMm: number }[]): number[] {
  const mm = 25.4 / Math.max(1, project.canvas.dpi);
  const card = { w: project.canvas.widthPx * mm, h: project.canvas.heightPx * mm };
  const t = layer.transform;
  const [sx, sy] = layerScaleXY(t);
  const c = Math.cos(t.rotation), s = Math.sin(t.rotation);
  const out: number[] = [];
  const u = (v: number): number => Math.round(v / DESK_UNIT_MM) || 0;
  for (const st of strokes) {
    const pts = st.points.map(([px, py]): Vec2 => {
      const x = px * sx * (t.flipX ? -1 : 1), y = py * sy;
      return [(t.x + x * c - y * s) * mm, (t.y + x * s + y * c) * mm];
    });
    const hw = (st.widthMm / 2) * Math.abs(t.scale);
    const step = Math.max(0.6, hw * 0.45);
    let left = 0;
    for (let i = 0; i < pts.length && out.length < MAX_FILM_DISCS * 3; i++) {
      const a = pts[i], b = pts[Math.min(i + 1, pts.length - 1)];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (pts.length > 1 && l === 0) continue;
      for (let d = left; d <= l && out.length < MAX_FILM_DISCS * 3; d += step) {
        const k = l ? d / l : 0;
        const x = a[0] + (b[0] - a[0]) * k, y = a[1] + (b[1] - a[1]) * k;
        const r = Math.min(hw, distToCard(x, y, card));
        if (r > 0.15) out.push(u(x), u(y), u(r));
      }
      left = l ? (step - ((l - left) % step)) % step : 0;
    }
  }
  return out;
}
