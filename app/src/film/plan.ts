/**
 * The making-of film's script: undo history -> which pieces arrive, move or come off again, how much time each gets and what
 * the card holds at every point. Pure.
 *
 * Privacy first: the film shows each piece of the finished card AS IT IS NOW (content, crop, mask), never an earlier picture
 * of it. Deleted and hidden pieces, their scraps and the marks they left are not in the film at all unless `mistakes` is on.
 */
import { groupIndex } from '../model/groups';
import type { ID, Layer, Project, Transform } from '../model/types';
import type { Desk, DeskEvent } from '../desk/types';

export const FPS = 12;
export const INTRO_POSES = 6;
export const END_POSES = 24;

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
export type BeatKind = 'add' | 'move' | 'remove' | 'retext';
export interface Beat {
  kind: BeatKind;
  ids: ID[];
  /** 'full' shows the cutting and gluing; 'short' only carries the piece in. */
  style: 'full' | 'short';
  at: number;
}

export interface Script {
  /** Everything that can be shown, in the order it happened (for the list where steps are left out). */
  items: FilmItem[];
  beats: Beat[];
  /** The card with these pieces on it. `moved` = pieces still at their first place; `binned` = mistakes already taken off. */
  state: (present: ReadonlySet<ID>, unmoved: ReadonlySet<ID>, binned: ReadonlySet<ID>, stale?: ReadonlySet<ID>) => Project;
  /** Lettering with a retext beat: it starts with its earlier words. */
  rewrites: ID[];
  /** Pieces that lie on the card before the first beat (left out of the story). */
  startWith: ID[];
  /** Pieces with a move beat: they start at their first place. */
  movers: ID[];
  layer: (id: ID) => Layer;
}

export interface ScriptOptions {
  mistakes?: boolean;
  leftOut?: ReadonlySet<string>;
  /** Aim of the whole film, seconds. */
  seconds?: number;
}

const NAMES: Record<Layer['kind'], string> = { image: 'Photo', text: 'Lettering', shape: 'Shape', tape: 'Tape', glue: 'Glue', glitter: 'Glitter', craft: 'Craft box' };

/** Frames from the hand taking a piece of a row to the piece lying glued on its spot. */
export const LAND = 3;

/** Cut-out lettering is put down letter by letter (words that are written by hand are not pieces). */
export const inLetters = (l: Layer): boolean => l.kind === 'text' && !(l as { written?: unknown }).written;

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

export const poseCost = (beat: Pick<Beat, 'kind' | 'style'> & Partial<Pick<Beat, 'ids'>>, first: Layer): number => {
  if (beat.kind === 'move') return 7;
  if (beat.kind === 'retext') return 24;
  if (beat.kind === 'remove') return beat.style === 'full' ? 13 : 8;
  const many = beat.ids?.length ?? 1;
  if (inLetters(first) || (many > 1 && beat.style === 'full')) {
    const r = rowPlan(Math.max(many, letters(first)), beat.style === 'short', beat.style === 'full' && many === 1);
    return r.lead + r.frames;
  }
  if (beat.style === 'short') return 5;
  if (first.kind === 'glue') return 9;
  if (first.kind === 'glitter') return 9;
  if (first.kind === 'tape') return 12;
  if ((first.kind === 'image' || first.kind === 'text' || first.kind === 'shape') && first.sticker) return 12;
  return 17;
};

const rank = (l: Layer): number => (l.kind === 'text' ? 6 : l.kind === 'image' ? 5 : l.kind === 'shape' ? 4 : l.kind === 'tape' ? 3 : 2) * 10 + Math.min(9, Math.abs(l.transform.scale) * 3);

export function filmScript(history: readonly Project[], o: ScriptOptions = {}): Script {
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
    // (a button or a bit of yarn is not cut from a sheet: it is only carried in)
    const style = layer(it.ids[0]).kind === 'craft' ? 'short' : 'full';
    beats.push({ kind: 'add', ids: it.ids, style, at: it.at });
    if (it.mistake) beats.push({ kind: 'remove', ids: it.ids, style, at: it.gone });
    else if (it.ids.length === 1) {
      const id = it.ids[0];
      const now = finals.get(id)!;
      if (o.mistakes && inLetters(now) && now.kind === 'text') {
        let at = 0;
        same.forEach((p, i) => {
          const l = p.layers.find((x) => x.id === id);
          // (a beginning of the final words is only typing in progress)
          if (l?.kind === 'text' && l.text.trim() && !now.text.startsWith(l.text)) (earlier.set(id, l), (at = i + 1));
        });
        if (at) beats.push({ kind: 'retext', ids: it.ids, style: 'full', at });
      }
      const a = born.get(id)!.first.transform, z = finals.get(id)!.transform;
      if (Math.hypot(a.x - z.x, a.y - z.y) > far) {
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
  const order: Record<BeatKind, number> = { remove: 0, add: 1, retext: 2, move: 3 };
  beats.sort((a, b) => a.at - b.at || order[a.kind] - order[b.kind]);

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
  for (const b of beats.filter((b) => b.style === 'short' && b.ids.length === 1 && layer(b.ids[0]).kind !== 'craft').sort((a, b) => rank(layer(b.ids[0])) - rank(layer(a.ids[0])))) {
    b.style = 'full';
    if (total() > room) b.style = 'short';
  }

  const events = final.desk?.events ?? [];
  const state = (present: ReadonlySet<ID>, unmoved: ReadonlySet<ID>, binned: ReadonlySet<ID>, stale?: ReadonlySet<ID>): Project => {
    const layers: Layer[] = final.layers
      .filter((l) => present.has(l.id) && finals.has(l.id))
      .map((l) => (stale?.has(l.id) && earlier.has(l.id) ? { ...earlier.get(l.id)!, transform: l.transform } : l))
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
    delete card.dryFitMoves;
    return card;
  };

  return { items, beats, state, startWith, movers, rewrites: [...earlier.keys()], layer };
}
