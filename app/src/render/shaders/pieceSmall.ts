/**
 * Small stand-ins for the piece program (shaders/piece.ts), for the seconds in which the whole one is still being compiled.
 *
 * The whole program takes 2 to 13 s to compile in a new browser, and nearly all of that is code a given sheet never
 * runs: the edges of the other cutting tools, foil, folds, clear film. A stand-in is the very same source with the uniforms that switch
 * those off made constants, so that the compiler drops the code: nothing is written twice and nothing can drift.
 *
 * A stand-in draws a sheet only when every value it took for granted is really the one that sheet has (smallFor looks at the values, not
 * at what kind of piece it is). No imports: tests/perf/small.mjs loads this file as it is.
 */

/** The values a stand-in takes for granted. A number stands for every component of a vector. */
export type Fixed = Readonly<Record<string, number>>;

export interface SmallPiece {
  /** The program's name, `render-piece-` and what it is for. */
  name: string;
  fixed: Fixed;
}

/** What hardly any sheet has. */
const RARE: Fixed = { u_foil: 0, u_crinkle: 0, u_foldAmt: 0, u_clear: 0, u_char: 0, u_efRip: 0, u_legacyTr: 0 };
/** What glue does to a sheet in special cases only. */
const RARE_GLUE: Fixed = {
  u_padShow: 0, u_hotShow: 0, u_foilWarp: 0, u_gCurl: 0, u_sheetBow: 0, u_tornCurl: 0, u_slide: 0, u_ageTint: 0, u_bubble: 0, u_feather: 0,
};
/** The card's own sheet, flat and unglued. */
const SHEET: Fixed = { ...RARE, ...RARE_GLUE, u_card: 1, u_hasGlue: 0, u_wrinkle: 0 };
/** The same, slightly wrinkled: old cards have their wrinkles by `u_wrinkle`, newer ones as folds (sheet/folds.ts). */
const { u_wrinkle: _w, u_foldAmt: _f, ...WRINKLED } = SHEET;
/** The card a new browser shows: a flat sheet of plain card, nothing printed on it, not aged, cut clean. A third quicker to make than SHEET's. */
const BLANK: Fixed = {
  ...SHEET, u_tool: 8, u_hasImg: 0, u_print: 0, u_aging: 0, u_transmit: 0, u_seeThru: 0, u_metal: 0, u_own: 0, u_felt: 0, u_warm: 0, u_flocDye: 0, 'u_pattern.x': 0,
  'u_tearA.x': 0, u_lip: 0, u_fresh: 0, u_foilEdge: 0, u_rimWander: 0, u_foldMarks: 0, u_liftMm: 0,
};

/**
 * The stand-ins for one cutting tool, the smallest first. `u_foldAmt` is judged by its first component alone (`first`): the others only
 * say how folds would look if there were any.
 */
export function smallPieces(tool: number): SmallPiece[] {
  return [
    { name: 'render-piece-blank', fixed: { ...BLANK, 'u_clip.z': 0 } },
    { name: 'render-piece-card', fixed: { ...SHEET, 'u_clip.z': 0 } }, // nothing around the card: it has no cut edge
    { name: 'render-piece-wrinkled', fixed: { ...(WRINKLED as Fixed), 'u_clip.z': 0 } },
    { name: `render-piece-card-${tool}`, fixed: { ...SHEET, u_tool: tool } },
    { name: `render-piece-wrinkled-${tool}`, fixed: { ...(WRINKLED as Fixed), u_tool: tool } },
    { name: `render-piece-plain-${tool}`, fixed: { ...RARE, ...RARE_GLUE, u_card: 0, u_tool: tool } },
    { name: `render-piece-extras-${tool}`, fixed: { u_card: 0, u_tool: tool, u_clear: 0 } },
  ];
}

/** Uniforms of which one component switches the rest: only that one is looked at and fixed. */
const SWITCH: Readonly<Record<string, string>> = { u_foldAmt: 'x' };

/** Whether a sheet with these values may be drawn by the stand-in. `value` gives a uniform as it is set. */
export function fits(s: SmallPiece, value: (name: string) => number | ArrayLike<number>): boolean {
  return Object.entries(s.fixed).every(([key, want]) => {
    const [name, part = SWITCH[name]] = key.split('.');
    const v = value(name);
    if (typeof v === 'number') return v === want;
    if (part) return v['xyzw'.indexOf(part)] === want;
    return Array.prototype.every.call(v, (x: number) => x === want);
  });
}

/** Every stand-in a sheet with these values may be drawn by, the smallest first (none: only the whole program will do). */
export function smallAll(value: (name: string) => number | ArrayLike<number>): SmallPiece[] {
  const tool = value('u_tool');
  return smallPieces(typeof tool === 'number' ? tool : tool[0]).filter((s) => fits(s, value));
}

/** The smallest of them, or null. */
export function smallFor(value: (name: string) => number | ArrayLike<number>): SmallPiece | null {
  return smallAll(value)[0] ?? null;
}

/**
 * The source of a stand-in: `whole` with the fixed uniforms made constants. A component (`u_clip.z`, or a switch) is fixed by giving
 * the uniform another name and putting the constant into the vector that takes its place. Throws when a uniform is not there: a stand-in
 * must never quietly be the whole program.
 */
export function smallSource(whole: string, s: SmallPiece): string {
  const left = new Map(Object.entries(s.fixed).map(([key, v]) => { const [name, part = SWITCH[name]] = key.split('.'); return [name, { v, part }] as const; }));
  // (once over the text, which is long, and not once for each of some forty uniforms: every start makes two of these)
  const src = whole.replace(/^([ \t]*)uniform[ \t]+((?:(?:lowp|mediump|highp)[ \t]+)?(\w+))[ \t]+([\w \t,]+);/gm, (all: string, pad: string, full: string, type: string, list: string) => {
    const names = list.split(',').map((x) => x.trim()), gone = names.filter((n) => left.has(n));
    if (!gone.length) return all;
    const out = gone.map((name) => {
      const { v, part } = left.get(name)!;
      left.delete(name);
      if (!part) return `${pad}const ${full} ${name} = ${literal(v, type)};`;
      const parts = [...'xyzw'.slice(0, +type.slice(3))].map((c) => (c === part ? literal(v, 'float') : `${name}_.${c}`));
      return `${pad}uniform ${full} ${name}_;\n#define ${name} ${type}(${parts.join(', ')})`;
    });
    const rest = names.filter((n) => !gone.includes(n));
    if (rest.length) out.push(`${pad}uniform ${full} ${rest.join(', ')};`);
    return out.join('\n');
  });
  for (const name of left.keys()) throw new Error(`${s.name}: the piece program has no uniform ${name}`);
  return src;
}

const literal = (v: number, type: string): string => {
  if (type === 'int') return String(Math.round(v));
  const f = Number.isInteger(v) ? v.toFixed(1) : String(v);
  return type === 'float' ? f : `${type}(${f})`;
};

/** The name a uniform goes by in a stand-in (a uniform of which one component is fixed is set under another name). */
export const nameIn = (s: SmallPiece, name: string): string =>
  Object.keys(s.fixed).some((k) => { const [n, part = SWITCH[n]] = k.split('.'); return n === name && !!part; }) ? `${name}_` : name;
