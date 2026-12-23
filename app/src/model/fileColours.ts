/**
 * Colours from a file. A colour of the card ends up in style sheets, in canvas fills and in shaders, so a project file may
 * only bring in what the program writes itself: `#rrggbb` (or its short form `#rgb`). Anything else becomes the default of
 * its field. A good colour is never touched, and an object without a bad one comes back as the same object.
 *
 * Every way in (opening, history steps, autosave and recovery, the other pages of a folded card, pieces that fell off) reads
 * its pieces with project/zip.ts normalizeProject, which calls the two functions at the bottom.
 *
 * A NEW COLOUR FIELD goes into one of the two tables below. model/__tests__/fileColours.test.ts walks the whole Project type
 * and fails for a text field that is neither in a table nor on its list of texts that are no colours.
 */
import type { RGB } from './types';

const COLOUR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
export const isColour = (v: unknown): v is RGB => typeof v === 'string' && COLOUR.test(v);

/** What a field gets instead of something that is not a colour. `d`: a new piece of the same kind; `i`: place in a list. */
type Otherwise = ((d: Raw, i: number) => RGB | null | undefined) & { orNull?: true };
type Raw = Record<string, unknown>;
/** Path of the field ('a.b[].c'; [] = every entry of a list) -> its default. null: the field may be null (orNull: it may, but that is not its default); undefined: left out. */
export type ColourFields = Readonly<Record<string, Otherwise>>;

const none = () => null;
const absent = () => undefined;
const orNull = (otherwise: Otherwise): Otherwise => Object.assign(otherwise, { orNull: true } as const);
const INK = '#2b2b2b';

const sub = (v: unknown, k: string): unknown => (v && typeof v === 'object' ? (v as Raw)[k] : undefined);

export const LAYER_COLOURS: ColourFields = {
  /** Tape; a craft thing has its own default (project/zip.ts sanitizeCraft). */
  color: (d) => d.color as RGB | undefined,
  /** A button's thread. */
  sewn: absent,
  'fill.color': (d) => (sub(d.fill, 'color') as RGB | undefined) ?? '#b3202a',
  'palette[]': (d, i) => (Array.isArray(d.palette) && d.palette.length ? (d.palette[i % d.palette.length] as RGB) : INK),
  'letterColors[]': none,
  backingColor: none,
  'written.strokes[].c': () => INK,
  'look.paper.tint': none,
  'look.paper.marks.strokes[].color': () => INK,
  'look.glue.thread': absent,
};

export const BACKGROUND_COLOURS: ColourFields = {
  color: (d) => d.color as RGB,
  'paper.tint': orNull((d) => (sub(d.paper, 'tint') as RGB | null | undefined) ?? null),
  'paper.marks.strokes[].color': () => INK,
  // the card's own paper, kept while a picture is printed on it (ui/ai/assetActions.ts)
  'paperBeforePicture.from.tint': none,
  'paperBeforePicture.to.tint': none,
};

type Step = string | 0; // 0 = every entry of a list
const steps = (path: string): Step[] => path.split('.').flatMap((s): Step[] => (s.endsWith('[]') ? [s.slice(0, -2), 0] : [s]));
const parsed = (t: ColourFields) => Object.entries(t).map(([path, otherwise]) => ({ at: steps(path), otherwise }));

const GONE = Symbol('gone');

function clean(v: unknown, at: readonly Step[], n: number, otherwise: Otherwise, d: Raw, i: number): unknown {
  if (n === at.length) {
    if (isColour(v)) return v;
    const o = otherwise(d, i);
    return v === null && (o === null || otherwise.orNull) ? v : o === undefined ? GONE : o;
  }
  const s = at[n];
  if (s === 0) {
    if (!Array.isArray(v)) return GONE;
    let out = v as unknown[];
    v.forEach((x, k) => {
      const y = clean(x, at, n + 1, otherwise, d, k);
      if (y === x) return;
      if (out === v) out = v.slice();
      out[k] = y;
    });
    return out.includes(GONE) ? out.filter((x) => x !== GONE) : out;
  }
  if (v === null && n > 0) return v; // (an optional block that is not there)
  if (!v || typeof v !== 'object' || Array.isArray(v)) return GONE;
  const o = v as Raw;
  if (!(s in o) || o[s] === undefined) return v;
  const y = clean(o[s], at, n + 1, otherwise, d, i);
  if (y === o[s]) return v;
  if (y !== GONE) return { ...o, [s]: y };
  // left out; at the top of the piece its default comes back (a list of colours that is no list)
  const { [s]: _bad, ...rest } = o;
  return n === 0 && d[s] !== undefined ? { ...rest, [s]: d[s] } : rest;
}

const PARSED_LAYER = parsed(LAYER_COLOURS);
const PARSED_BACKGROUND = parsed(BACKGROUND_COLOURS);

function cleanAll<T extends object>(v: T, fields: ReturnType<typeof parsed>, defaults: object): T {
  let out: unknown = v;
  for (const f of fields) out = clean(out, f.at, 0, f.otherwise, defaults as Raw, 0);
  return out as T;
}

/** Without the recipe of a handmade sheet: it is looked up from the card's own sheets, never read from a paper. */
function withoutSheet<T>(paper: T): T {
  if (!paper || typeof paper !== 'object' || !('sheet' in paper)) return paper;
  const { sheet: _s, ...rest } = paper as Raw;
  return rest as T;
}

/** The colours of one piece from a file. `defaults`: a new piece of its kind. */
export function readLayerColours<T extends object>(layer: T, defaults: object): T {
  const l = cleanAll(layer, PARSED_LAYER, defaults);
  const look = sub(l, 'look'), paper = sub(look, 'paper'), own = withoutSheet(paper);
  return own === paper ? l : ({ ...l, look: { ...(look as Raw), paper: own } } as T);
}

/** The colours of the card itself. */
export function readBackgroundColours<T extends { paper: unknown }>(background: T, defaults: object): T {
  const b = cleanAll(background, PARSED_BACKGROUND, defaults);
  const own = withoutSheet(b.paper);
  return own === b.paper ? b : { ...b, paper: own };
}
