/**
 * The making-of film's script: undo history -> which pieces arrive, move or come off again, how much time each gets and what
 * the card holds at every point. Pure.
 *
 * Privacy first: the film shows each piece of the finished card AS IT IS NOW (content, crop, mask), never an earlier picture
 * of it. Deleted and hidden pieces, their scraps and the marks they left are not in the film at all unless `mistakes` is on.
 */
import { isOfTheCard } from '../model/candle';
import { groupIndex } from '../model/groups';
import { PAGE_IDS, pageContent, pageProject, withFace, withoutParts, type PageId } from '../model/pages';
import type { ID, Layer, Project, Transform } from '../model/types';
import type { Desk, DeskEvent } from '../desk/types';
import { changeFrames, pensOf } from './pens';

export const FPS = 12;
export const INTRO_POSES = 6;
export const END_POSES = 24;
/** Pictures of the card being folded to its next page, and of the page as it ended, before that. */
export const TURN_POSES = 3;
export const PAGE_HOLD = 8;
/** How long a film may get when no length is asked for: what the card needs, within these. */
export const SHORT_SECONDS = 20;
export const LONG_SECONDS = 40;

export interface FilmItem {
  key: string;
  label: string;
  /** A piece that was deleted before the card was finished. */
  mistake: boolean;
  ids: ID[];
  /** History index at which it first shows, and (mistakes) at which it went. */
  at: number;
  gone: number;
}

/** 'retext' = the words of a lettering layer are changed (only with mistakes shown). */
/** 'draw' = more strokes on a drawing that has been begun. */
export type BeatKind = 'add' | 'move' | 'remove' | 'retext' | 'draw';
export interface Beat {
  kind: BeatKind;
  ids: ID[];
  /** 'full' shows the cutting and gluing; 'short' only carries the piece in. */
  style: 'full' | 'short';
  at: number;
  /** Drawings: the strokes [from, upto) that are drawn in this step. */
  from?: number;
  upto?: number;
}

export interface Script {
  /** Everything that can be shown, in the order it happened (for the list where steps are left out). */
  items: FilmItem[];
  beats: Beat[];
  /** The card with these pieces on it. `moved` = pieces still at their first place; `binned` = mistakes already taken off. */
  state: (present: ReadonlySet<ID>, unmoved: ReadonlySet<ID>, binned: ReadonlySet<ID>, stale?: ReadonlySet<ID>, shown?: ReadonlyMap<ID, number>) => Project;
  /** Lettering with a retext beat: it starts with its earlier words. */
  rewrites: ID[];
  /** Pieces that lie on the card before the first beat (left out of the story). */
  startWith: ID[];
  /** Pieces with a move beat: they start at their first place. */
  movers: ID[];
  layer: (id: ID) => Layer;
  /** A card with several pages: one script per page, the front last (the fields above are the front's, items and beats all). */
  pages?: Script[];
  page?: PageId;
}

export interface ScriptOptions {
  mistakes?: boolean;
  leftOut?: ReadonlySet<string>;
  /** Aim of the whole film, seconds. Left out: as long as the card needs, from 20 up to 40 s. */
  seconds?: number;
}

const NAMES: Record<Layer['kind'], string> = { image: 'Photo', text: 'Lettering', shape: 'Shape', tape: 'Tape', glue: 'Glue', glitter: 'Glitter', craft: 'Craft box' };

/** How a thing gets onto the card. 'whole' is for whatever has no motion of its own: it is carried in as it is. */
export type Motion = 'letters' | 'write' | 'strokes' | 'craft' | 'line' | 'sticker' | 'cut' | 'tape' | 'glue' | 'glitter' | 'whole';

export function motionOf(l: Layer): Motion {
  switch (l.kind) {
    case 'text':
      return l.written ? (l.written.strokes ? 'strokes' : 'write') : 'letters';
    case 'craft':
      return l.craft === 'thread' || l.craft === 'pins' || ((l.craft === 'yarn' || l.craft === 'cotton' || l.craft === 'gold') && l.path && l.path.length > 1) ? 'line' : 'craft';
    case 'image':
    case 'shape':
      return l.sticker ? 'sticker' : 'cut';
    case 'tape':
    case 'glue':
    case 'glitter':
      return l.kind;
    default:
      return 'whole';
  }
}

/** The marks of a trip through the post (post/): not a thing that is laid on the card. */
export const postMarks = (l: Layer): boolean => l.kind === 'craft' && l.craft === 'post';

/** Motions that appear bit by bit along a line, under the hand. */
export const traced = (m: Motion): boolean => m === 'write' || m === 'strokes' || m === 'line' || m === 'glitter';

/** Frames a traced thing takes: longer writing takes longer, never much over 2 s. */
export function traceFrames(l: Layer, strokes?: number): number {
  if (l.kind === 'text' && l.written) {
    const n = l.written.strokes ? (strokes ?? l.written.strokes.length) * 4 : Math.round(letters(l) * 1.6);
    return Math.min(28, Math.max(8, n));
  }
  // (sewing is worth watching: a longer line, more frames)
  if (l.kind === 'craft' && l.craft === 'thread') return Math.min(30, Math.max(14, Math.round(l.word ? l.word.length * 4 : (l.path?.length ?? 0) / 3)));
  // (the needle pricks fast: a second or so, however many holes)
  if (l.kind === 'craft' && l.craft === 'pins') return Math.min(30, Math.max(12, Math.round((l.holes?.length ?? 0) / 24) + 10));
  return 10;
}

/** Frames in which the hand puts a pen away and fetches the next (writing in several colours; a drawing keeps the order it was drawn in). */
export const penFrames = (l: Layer): number => (l.kind === 'text' && motionOf(l) === 'write' ? changeFrames(pensOf(l) - 1) : 0);

/** Frames from the hand taking a piece of a row to the piece lying glued on its spot. */
export const LAND = 3;

/** Cut-out lettering is put down letter by letter (words that are written by hand are not pieces). */
export const inLetters = (l: Layer): boolean => l.kind === 'text' && !l.written;

export interface Row {
  /** Frames before the first piece is taken: the sheet comes and is cut. */
  lead: number;
  /** The frame (after the lead) at which the hand takes each piece. */
  starts: number[];
  /** Frames after the lead until the last piece lies. */
  frames: number;
}

/**
 * Pieces laid in a row: the first ones one at a time, then faster and faster, several to a frame in a long text. Lead
 * included, a word of nine takes 1.5 s and nothing takes more than 2.5 s. `quick` = a step that only gets little time.
 */
export function rowPlan(n: number, quick = false, sheet = !quick): Row {
  const window = n > 1 ? Math.min(quick ? 7 : 23, Math.round((n - 1) * 1.4)) : 0;
  const starts = Array.from({ length: n }, (_, i) => (i ? Math.round(window * (i / (n - 1)) ** 0.6) : 0));
  return { lead: sheet ? 3 : 0, starts, frames: window + LAND + 1 };
}

const letters = (l: Layer): number => (l.kind === 'text' ? l.text.replace(/\s/g, '').length : 1);

export const poseCost = (beat: Pick<Beat, 'kind' | 'style'> & Partial<Pick<Beat, 'ids' | 'from' | 'upto'>>, first: Layer): number => {
  if (beat.kind === 'move') return 7;
  // (handwriting is rubbed out and written again)
  if (beat.kind === 'retext') return motionOf(first) === 'write' ? 9 + traceFrames(first) + 2 : 24;
  if (beat.kind === 'remove') return traced(motionOf(first)) ? (beat.style === 'full' ? 9 : 6) : beat.style === 'full' ? 13 : 8;
  const many = beat.ids?.length ?? 1;
  const motion = motionOf(first);
  if (motion === 'letters' || (many > 1 && beat.style === 'full')) {
    const r = rowPlan(Math.max(many, letters(first)), beat.style === 'short', beat.style === 'full' && many === 1);
    return r.lead + r.frames;
  }
  if (traced(motion)) return beat.style === 'short' ? 7 : traceFrames(first, beat.upto === undefined ? undefined : beat.upto - (beat.from ?? 0)) + 2 + penFrames(first);
  // (a sticker still comes off its sheet and is pressed on, only quicker; glue is still squeezed out)
  if (beat.style === 'short') return motion === 'glue' ? 3 : 5;
  if (motion === 'whole') return 5;
  if (motion === 'glue') return 9;
  if (motion === 'craft') return 7;
  if (motion === 'tape') return 11;
  if (motion === 'sticker') return 14;
  return 17;
};

/** Who keeps the full motion longest when time is short: handwriting and drawing, stickers, craft box things first. */
const rank = (l: Layer): number => {
  const m = motionOf(l);
  const by = m === 'write' || m === 'strokes' ? 9 : m === 'sticker' ? 8 : l.kind === 'craft' ? 7 : l.kind === 'text' ? 6 : l.kind === 'image' ? 5 : l.kind === 'shape' ? 4 : l.kind === 'tape' ? 3 : 2;
  return by * 10 + Math.min(9, Math.abs(l.transform.scale) * 3);
};

/** One page as a card of its own. Before a card could open, only the front was there: the others are clean paper, without what was done to the front. */
export function onPage(p: Project, page: PageId): Project {
  if (p.opening) return pageProject(p, page);
  if (page === 'front') return p;
  return { ...withoutParts(p), layers: [], background: withFace(p.background, pageContent(p, page).face) };
}

const posesOf = (s: Script): number => s.beats.reduce((n, beat) => n + poseCost(beat, s.layer(beat.ids[0])), 0);

/** How long the film of this script will be, seconds. */
export function filmSeconds(s: Script): number {
  const parts = s.pages ?? [s];
  return (INTRO_POSES + END_POSES + (parts.length - 1) * (TURN_POSES + PAGE_HOLD) + parts.reduce((n, part) => n + posesOf(part), 0)) / FPS;
}

/**
 * The film's script. A card with pages has every page as it was made, in the order they were begun, and the front last.
 * The time goes to the pages by what each would take with everything in full.
 */
export function filmScript(history: readonly Project[], o: ScriptOptions = {}): Script {
  const final = history[history.length - 1];
  let order: PageId[] = ['front'];
  if (final.opening) {
    const count = (page: PageId): number => onPage(final, page).layers.length;
    const begun = (page: PageId): number => history.findIndex((p) => p.id === final.id && onPage(p, page).layers.length > 0);
    const inside = PAGE_IDS.filter((page) => page !== 'front' && begun(page) >= 0 && (count(page) > 0 || o.mistakes)).sort((a, b) => begun(a) - begun(b));
    order = [...inside, 'front'];
  }
  const histories = order.map((page) => (final.opening ? history.map((p) => onPage(p, page)) : history));
  const full = histories.map((h) => posesOf(pageScript(h, { ...o, seconds: 1e6 })));
  const all = full.reduce((a, b) => a + b, 0);
  const around = INTRO_POSES + END_POSES, between = (order.length - 1) * (TURN_POSES + PAGE_HOLD);
  const seconds = o.seconds ?? Math.min(LONG_SECONDS, Math.max(SHORT_SECONDS, (all + around + between) / FPS));
  const room = seconds * FPS - around - between;
  const parts = order.map((page, i): Script => {
    const share = all <= room || !all ? full[i] : Math.max(36, (room * full[i]) / all);
    return { ...pageScript(histories[i], { ...o, seconds: (order.length > 1 ? share + around : seconds * FPS) / FPS }), page };
  });
  if (!final.opening) return parts[0];
  const front = parts[parts.length - 1];
  return {
    ...front,
    items: parts.flatMap((s) => s.items),
    beats: parts.flatMap((s) => s.beats),
    rewrites: parts.flatMap((s) => s.rewrites),
    layer: (id) => (parts.find((s) => s.items.some((i) => i.ids.includes(id))) ?? front).layer(id),
    pages: parts,
  };
}

/** One page as a card of its own. */
function pageScript(history: readonly Project[], o: ScriptOptions): Script {
  const final = history[history.length - 1];
  const same = history.filter((p) => p.id === final.id);
  const seen = groupIndex(final);
  const finals = new Map<ID, Layer>(final.layers.filter((l) => seen.visible(l)).map((l) => [l.id, l]));
  const inFinal = new Set(final.layers.map((l) => l.id));

  // when each piece first and last existed, and what it was then
  // (`shown`: whether it could be seen the last time it was there, by its own eye and by its group's)
  const born = new Map<ID, { at: number; gone: number; first: Layer; last: Layer; shown: boolean; under: ID[] }>();
  same.forEach((p, i) => {
    const index = groupIndex(p);
    p.layers.forEach((l, z) => {
      const b = born.get(l.id);
      const under = p.layers.slice(0, z).map((x) => x.id);
      const shown = index.visible(l);
      if (!b) born.set(l.id, { at: i, gone: i + 1, first: l, last: l, shown, under });
      else Object.assign(b, { gone: i + 1, last: l, shown, under });
    });
  });

  const items: FilmItem[] = [];
  const byStep = new Map<number, FilmItem>();
  for (const [id, b] of born) {
    const mistake = !inFinal.has(id);
    if (mistake ? !o.mistakes || !b.shown : !finals.has(id)) continue;
    const layer = mistake ? b.last : finals.get(id)!;
    if (isOfTheCard(layer)) continue; // (there from the start)
    const name = layer.name || NAMES[layer.kind];
    // several pieces that arrived in one step (a paste, a duplicate) arrive together
    const mate = !mistake && b.at > 0 ? byStep.get(b.at) : undefined;
    if (mate) {
      mate.ids.push(id);
      mate.label = `${mate.ids.length} pieces`;
      continue;
    }
    const item: FilmItem = { key: id, label: mistake ? `${name} (deleted)` : name, mistake, ids: [id], at: b.at, gone: b.gone };
    if (!mistake && b.at > 0) byStep.set(b.at, item);
    items.push(item);
  }
  items.sort((a, b) => a.at - b.at);

  const layer = (id: ID): Layer => finals.get(id) ?? born.get(id)!.last;
  const used = items.filter((it) => !o.leftOut?.has(it.key));
  const inStory = new Set(used.flatMap((it) => it.ids));
  const startWith = [...finals.keys()].filter((id) => !inStory.has(id));

  let beats: Beat[] = [];
  const movers: ID[] = [];
  // earlier words of a lettering layer (an earlier picture of a piece: only with mistakes on)
  const earlier = new Map<ID, Layer>();
  const far = final.canvas.widthPx * 0.03;
  for (const it of used) {
    const add: Beat = { kind: 'add', ids: it.ids, style: 'full', at: it.at };
    beats.push(add);
    // a drawing grows stroke by stroke through the history: each batch is drawn when it was drawn
    const drawing = it.mistake || it.ids.length > 1 ? undefined : finals.get(it.ids[0]);
    if (drawing?.kind === 'text' && drawing.written?.strokes) {
      const id = it.ids[0];
      const born = drawing.written.strokes.map((s) => {
        const i = same.findIndex((p) => p.layers.some((l) => l.id === id && l.kind === 'text' && l.written?.strokes?.some((x) => x.s === s.s && x.p[0] === s.p[0] && x.p[1] === s.p[1])));
        return Math.max(it.at, i);
      });
      add.from = 0;
      add.upto = born.length;
      let last = add;
      born.forEach((at, j) => {
        if (at === last.at) return;
        last.upto = j;
        beats.push((last = { kind: 'draw', ids: it.ids, style: 'full', at, from: j, upto: born.length }));
      });
    }
    if (it.mistake) beats.push({ kind: 'remove', ids: it.ids, style: 'full', at: it.gone });
    else if (it.ids.length === 1) {
      const id = it.ids[0];
      const now = finals.get(id)!;
      if (o.mistakes && now.kind === 'text' && !now.written?.strokes) {
        let at = 0;
        same.forEach((p, i) => {
          const l = p.layers.find((x) => x.id === id);
          // (a beginning of the final words is only typing in progress)
          if (l?.kind === 'text' && !l.written === !now.written && l.text.trim() && !now.text.startsWith(l.text)) (earlier.set(id, l), (at = i + 1));
        });
        if (at) beats.push({ kind: 'retext', ids: it.ids, style: 'full', at });
      }
      const a = born.get(id)!.first.transform, z = finals.get(id)!.transform;
      // (ink is where it was drawn: it is never carried across the card)
      const ink = motionOf(now) === 'write' || motionOf(now) === 'strokes';
      if (!ink && Math.hypot(a.x - z.x, a.y - z.y) > far) {
        let at = it.at;
        same.forEach((p, i) => {
          const t = p.layers.find((l) => l.id === id)?.transform;
          if (t && Math.hypot(t.x - z.x, t.y - z.y) > far) at = i + 1;
        });
        beats.push({ kind: 'move', ids: it.ids, style: 'full', at });
        movers.push(id);
      }
    }
  }
  const order: Record<BeatKind, number> = { remove: 0, add: 1, draw: 1, retext: 2, move: 3 };
  beats.sort((a, b) => a.at - b.at || order[a.kind] - order[b.kind]);
  // (the post comes after everything that was made: what it left is seen last, however early it was sent)
  const post = (b: Beat): boolean => b.ids.some((id) => postMarks(layer(id)));
  beats = [...beats.filter((b) => !post(b)), ...beats.filter(post)];
  // strokes with nothing made in between are one go at the drawing
  beats = beats.reduce<Beat[]>((out, b) => {
    const last = out[out.length - 1];
    if (b.kind === 'draw' && last && (last.kind === 'add' || last.kind === 'draw') && last.ids.length === 1 && last.ids[0] === b.ids[0]) last.upto = b.upto;
    else out.push(b);
    return out;
  }, []);

  // fit into the time: the less important pieces only get carried in, then several at once
  const room = (o.seconds ?? 20) * FPS - INTRO_POSES - END_POSES;
  const total = (): number => beats.reduce((n, b) => n + poseCost(b, layer(b.ids[0])), 0);
  const demote = beats.filter((b) => b.kind === 'add' || b.kind === 'remove').slice(1).sort((a, b) => rank(layer(a.ids[0])) - rank(layer(b.ids[0])));
  for (const b of demote) {
    if (total() <= room) break;
    b.style = 'short';
  }
  // lettering, glue, glitter, tape and stickers each have their own way of arriving: only plain pieces share a beat
  const plain = (b: Beat): boolean => {
    const l = layer(b.ids[0]);
    return (l.kind === 'shape' || l.kind === 'image') && !l.sticker;
  };
  for (let size = 2; total() > room && size <= 32; size++) {
    const out: Beat[] = [];
    for (const b of beats) {
      const last = out[out.length - 1];
      if (last && b.kind === 'add' && b.style === 'short' && last.kind === 'add' && last.style === 'short' && plain(b) && plain(last) && last.ids.length + b.ids.length <= size) last.ids = [...last.ids, ...b.ids];
      else out.push({ ...b });
    }
    beats = out;
  }
  // batching in steps can leave time over: the most important pieces get their cutting and gluing back
  for (const b of beats.filter((b) => b.style === 'short' && b.ids.length === 1).sort((a, b) => rank(layer(b.ids[0])) - rank(layer(a.ids[0])))) {
    b.style = 'full';
    if (total() > room) b.style = 'short';
  }

  const events = final.desk?.events ?? [];
  const state = (present: ReadonlySet<ID>, unmoved: ReadonlySet<ID>, binned: ReadonlySet<ID>, stale?: ReadonlySet<ID>, shown?: ReadonlyMap<ID, number>): Project => {
    const layers: Layer[] = final.layers
      .filter((l) => present.has(l.id) && finals.has(l.id))
      .map((l) => (stale?.has(l.id) && earlier.has(l.id) ? { ...earlier.get(l.id)!, transform: l.transform } : l))
      // a drawing that is half made (with no stroke yet it is not there at all)
      .filter((l) => shown?.get(l.id) !== 0)
      .map((l) => (shown?.has(l.id) && l.kind === 'text' && l.written?.strokes ? { ...l, written: { ...l.written, strokes: l.written.strokes.slice(0, shown.get(l.id)) } } : l))
      .map((l) => (unmoved.has(l.id) ? { ...l, transform: born.get(l.id)!.first.transform as Transform } : l));
    for (const id of present) {
      if (inFinal.has(id)) continue;
      const b = born.get(id)!;
      let at = 0;
      layers.forEach((l, i) => void (b.under.includes(l.id) && (at = i + 1)));
      layers.splice(at, 0, b.last);
    }
    const keep = (e: DeskEvent): boolean => {
      if (e.k === 'film' || e.k === 'specks') return false;
      // (the card of the film has the holes it has at the end, so their dots lie there too)
      if (e.k === 'dot') return true;
      if (e.k === 'discard') return binned.has(e.of);
      const mistake = !inFinal.has(e.of);
      if (mistake) return present.has(e.of) || binned.has(e.of);
      // (a frozen cut is an earlier shape of the piece: it can show what was later cut away)
      if ((e.k === 'cut' || e.k === 'liner') && e.was) return false;
      return present.has(e.of);
    };
    const kept = events.filter(keep);
    const desk: Desk | undefined = final.desk && kept.length ? { ...final.desk, events: kept } : undefined;
    const card: Project = { ...final, layers, desk };
    delete card.groups;
    delete card.peels;
    delete card.crease; // (crumpled after it was made)
    delete card.dryFitMoves;
    return card;
  };

  return { items, beats, state, startWith, movers, rewrites: [...earlier.keys()], layer };
}
