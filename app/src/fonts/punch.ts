/**
 * Hole-Punch Dots: letters laid out with confetti dots from a paper punch, on a 5 x 5 grid
 * pencilled on the card first (that is how crafters keep dot letters readable). Every letter is a
 * hand-tuned 5 x 5 dot pattern; the punch size grows with the letter (one dot ~ 0.15 of the cap
 * height: ~1 mm dots at 6.5 mm caps, a standard 6 mm punch at ~40 mm).
 *
 * The punch makes the shape, so a dot is round and clean at every level (look.cut.punched; laser, fire, tearing and the
 * patterned blades cut the dots their own way when someone picks them). The level shows in the hand: how far each dot sits from its
 * grid point (DOT_OFF), a dot punched over the edge of the sheet now and then (BITTEN), and the lip of a dull punch (cut/scale.ts).
 *
 * Dots share pieces (a few per letter instead of ~13), but only dots far apart, so neighbouring
 * dots never weld into bead chains (the cut tools bridge narrow gaps). An exact outline keeps its
 * small islands through the cut (cut/region.ts), so precise tools take dots from ~0.7 mm in one
 * piece; smaller dots, and torn or burned dots below ~2.5 mm, are each their own piece
 * (punchGroupMinMm).
 */
import type { PieceSource, Ring } from '../build/types';
import type { CutToolId, Vec2 } from '../model/types';
import { type Level7, skillRow } from '../cut/scale';
import { hashSeed, Rng } from '../util/random';
import { type GlyphBox, type LetterEnv, type PlacedGlyph, paperThicknessMm, pieceFromRings, pieceLook, smallPieceGlue } from './common';
import { applyMat, circleRing, clipHalfPlane } from './geom';
import { profileFromPoints, type FontImpl } from './layout';

/** Rows 0..4 = cap top .. baseline; row 5 = below the baseline, row -1 = accent row. */
const B: Record<string, string[]> = {
  A: ['.###.', '#...#', '#####', '#...#', '#...#'],
  B: ['####.', '#...#', '####.', '#...#', '####.'],
  C: ['.####', '#....', '#....', '#....', '.####'],
  D: ['####.', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '####.', '#....', '#####'],
  F: ['#####', '#....', '####.', '#....', '#....'],
  G: ['.####', '#....', '#..##', '#...#', '.####'],
  H: ['#...#', '#...#', '#####', '#...#', '#...#'],
  I: ['###', '.#.', '.#.', '.#.', '###'],
  J: ['..###', '...#.', '...#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '###..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#...#', '#...#'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '####.', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '####.', '#..#.', '#...#'],
  S: ['.####', '#....', '.###.', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#.#.#', '##.##', '#...#'],
  X: ['#...#', '.#.#.', '..#..', '.#.#.', '#...#'],
  Y: ['#...#', '.#.#.', '..#..', '..#..', '..#..'],
  Z: ['#####', '...#.', '..#..', '.#...', '#####'],
  '0': ['.##.', '#..#', '#..#', '#..#', '.##.'],
  '1': ['.#.', '##.', '.#.', '.#.', '###'],
  '2': ['###.', '...#', '.##.', '#...', '####'],
  '3': ['###.', '...#', '.##.', '...#', '###.'],
  '4': ['#..#', '#..#', '####', '...#', '...#'],
  '5': ['####', '#...', '###.', '...#', '###.'],
  '6': ['.##.', '#...', '###.', '#..#', '.##.'],
  '7': ['####', '...#', '..#.', '.#..', '.#..'],
  '8': ['.##.', '#..#', '.##.', '#..#', '.##.'],
  '9': ['.##.', '#..#', '.###', '...#', '.##.'],
  '!': ['#', '#', '#', '.', '#'],
  '?': ['###.', '...#', '.##.', '....', '.#..'],
  '.': ['.', '.', '.', '.', '#'],
  ',': ['.', '.', '.', '.', '#', '#'],
  ';': ['.', '#', '.', '.', '#', '#'],
  ':': ['.', '#', '.', '.', '#'],
  "'": ['#', '#', '.', '.', '.'],
  '’': ['#', '#', '.', '.', '.'],
  '"': ['#.#', '#.#', '...', '...', '...'],
  '-': ['...', '...', '###', '...', '...'],
  '–': ['....', '....', '####', '....', '....'],
  '+': ['...', '.#.', '###', '.#.', '...'],
  '/': ['....#', '...#.', '..#..', '.#...', '#....'],
  '=': ['...', '###', '...', '###', '...'],
  '*': ['...', '#.#', '.#.', '#.#', '...'],
  '#': ['.#.#.', '#####', '.#.#.', '#####', '.#.#.'],
  '&': ['.##..', '#..#.', '.##.#', '#..#.', '.##.#'],
  '♥': ['.#.#.', '#####', '#####', '.###.', '..#..'],
  '❤': ['.#.#.', '#####', '#####', '.###.', '..#..'],
  '★': ['..#..', '.###.', '#####', '.###.', '.#.#.'],
  '☆': ['..#..', '.###.', '#####', '.###.', '.#.#.'],
  Æ: ['.####', '#.#..', '#####', '#.#..', '#.###'],
  Ø: ['.###.', '#..##', '#.#.#', '##..#', '.###.'],
  Œ: ['.####', '#.#..', '#.###', '#.#..', '.####'],
  ß: ['.##.', '#..#', '###.', '#..#', '###.'],
};

type AccentDots = [number, number][];

/** Accent dots (column offsets from the centre column, row -1 above / 5 below). */
function accentDots(mark: string, cols: number): AccentDots {
  const c = (cols - 1) / 2;
  switch (mark) {
    case '̈': // diaeresis
      return [
        [c - 1, -1],
        [c + 1, -1],
      ];
    case '́': // acute
      return [[c + 0.5, -1]];
    case '̀': // grave
      return [[c - 0.5, -1]];
    case '̧': // cedilla
      return [[c, 5]];
    case '̄': // macron
      return [
        [c - 1, -1],
        [c, -1],
        [c + 1, -1],
      ];
    default: // ring, circumflex, tilde, caron...
      return [[c, -1]];
  }
}

interface DotGlyph {
  cols: number;
  dots: Vec2[];
}

const CACHE = new Map<string, DotGlyph | null>();

/** Dot pattern of an (upper case) character: grid positions (col, row). */
function dotPattern(chUp: string): DotGlyph | null {
  if (CACHE.has(chUp)) return CACHE.get(chUp)!;
  let rows = B[chUp];
  let extra: AccentDots = [];
  if (!rows) {
    const nfd = chUp.normalize('NFD');
    const base = B[nfd[0]];
    // base letter + combining accents only (not 'SS' or other multi-letter upper cases)
    if (base && nfd.length > 1 && /^\p{M}+$/u.test(nfd.slice(1))) {
      rows = base;
      const cols = Math.max(...base.map((r) => r.length));
      for (const mk of nfd.slice(1)) extra.push(...accentDots(mk, cols));
    }
  }
  if (!rows) {
    CACHE.set(chUp, null);
    return null;
  }
  const cols = Math.max(...rows.map((r) => r.length));
  const dots: Vec2[] = [];
  rows.forEach((row, ri) => [...row].forEach((v, ci) => v === '#' && dots.push([ci, ri])));
  dots.push(...extra);
  const g = { cols, dots };
  CACHE.set(chUp, g);
  return g;
}

/** Dot diameter as a fraction of the grid pitch. */
const DOT = 0.7;
/** Grid pitch in cap units: 5 rows of dots fill the cap height. */
const PITCH = 1 / (4 + DOT);
const SIDE_BEARING = 0.07;
/** Columns sit a little closer than rows: 5-column letters are wide (dots still never touch). */
const X_PITCH = 0.9;
const SMALL = 0.78;

/**
 * How far a dot is glued from its grid point: SD along each axis as a share of the grid pitch, at most DOT_OFF_MM (big dots are
 * placed as well as a hand can, not worse and worse). Dots may touch or lie over each other below Weekend crafter.
 */
const DOT_OFF: Level7 = [0.22, 0.185, 0.145, 0.1, 0.06, 0.04, 0.025];
const DOT_OFF_MM: Level7 = [1.6, 1.35, 1.1, 0.8, 0.5, 0.3, 0.15];
/** Share of the dots punched over the edge of the sheet: a straight side where the paper ended. */
const BITTEN: Level7 = [0.04, 0.025, 0.012, 0.004, 0, 0, 0];

/** The tools that stand for a paper punch in this font. */
export const isPunch = (tool: CutToolId): boolean => tool === 'scissors' || tool === 'knife';

interface PunchData {
  /** Dot centres in glyph space (cap units). */
  centres: Vec2[];
  /** Dot radius in cap units. */
  r: number;
}

/**
 * Pattern key of a character: its upper case, unless that is several letters ('ß' -> 'SS'),
 * then the character's own pattern (drawn small, like the other lower case letters).
 */
function patternKey(ch: string): { key: string; lower: boolean } {
  const up = ch.toUpperCase();
  return up.length === 1 || up === ch ? { key: up, lower: ch !== up } : { key: ch, lower: true };
}

function punchGlyph(ch: string, env: LetterEnv | undefined, seed: number): GlyphBox | null {
  const { key, lower } = patternKey(ch);
  const pat = dotPattern(key);
  if (!pat) return null;
  const k = lower ? SMALL : 1;
  const p = PITCH * k;
  const d = p * DOT;
  const rng = new Rng(hashSeed(seed, 'punch-grid'));
  // placed by hand on a pencilled grid
  const skill = env?.ctx?.look ? pieceLook(env).cut.skill : 0.5;
  const capMm = env && env.capPx > 0 && env.pxPerMm > 0 ? env.capPx / env.pxPerMm : 12;
  const sd = Math.min(skillRow('J', skill, DOT_OFF) * p, skillRow('J', skill, DOT_OFF_MM) / capMm);
  const off = () => sd * Math.max(-2, Math.min(2, rng.gauss()));
  const centres = pat.dots.map(([c, r]) => [SIDE_BEARING + d / 2 + c * p * X_PITCH + off(), -d / 2 - (4 - r) * p + off()] as Vec2);
  const r = d / 2;
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const [x, y] of centres) {
    x0 = Math.min(x0, x - r);
    x1 = Math.max(x1, x + r);
    y0 = Math.min(y0, y - r);
    y1 = Math.max(y1, y + r);
  }
  return {
    advance: SIDE_BEARING * 2 + d + (pat.cols - 1) * p * X_PITCH,
    ink: { x0, y0, x1, y1 },
    data: { centres, r } satisfies PunchData,
    profile: profileFromPoints(centres, r),
  };
}

/** Groups dots into pieces whose dots keep at least `minGap` (px) between their edges. */
function groupDots(centres: Vec2[], r: number, minGap: number): Vec2[][] {
  const groups: Vec2[][] = [];
  for (const c of centres) {
    const g = groups.find((gr) => gr.every((o) => Math.hypot(o[0] - c[0], o[1] - c[1]) > 2 * r + minGap));
    if (g) g.push(c);
    else groups.push([c]);
  }
  return groups;
}

/**
 * Smallest dot diameter (mm) that shares a piece with other dots; smaller dots are each their own
 * piece. Measured by cutting "MERRY XMAS" in every tool at skill 0.1-1 (dot centres inside the cut,
 * grouped vs one piece per dot): precise tools keep every grouped dot from ~0.7 mm (at 0.6-0.66 mm
 * a few dots of a multi-dot piece fall under the region's 0.25 mm speck filter); a tear or a burn
 * wanders by about a small dot's size and loses extra dots of a multi-dot piece up to ~1.8 mm dots
 * (equal from ~3 mm).
 */
export function punchGroupMinMm(tool: CutToolId): number {
  return tool === 'torn' || tool === 'burned' ? 2.5 : 0.7;
}

function dotRing(c: Vec2, rPx: number): Ring {
  return circleRing(c[0], c[1], rPx, Math.max(12, Math.min(72, Math.ceil(Math.sqrt(rPx) * 7))));
}

function placedDots(g: PlacedGlyph): { centres: Vec2[]; rPx: number } {
  const d = g.box.data as PunchData;
  const s = Math.sqrt(Math.abs(g.mat[0] * g.mat[3] - g.mat[1] * g.mat[2]));
  return { centres: d.centres.map((c) => applyMat(g.mat, c)), rPx: d.r * s };
}

export function makePunchFont(): FontImpl {
  return {
    id: 'punch-dots',
    apart: true,
    spaceWidth: 0.42,
    opticalGap: 0.11,
    jitter: { rot: 0.6 },
    glyph: (ch, env, seed) => punchGlyph(ch, env, seed),
    defaultBacking: 'none',
    letterPolys: (g) => {
      const { centres, rPx } = placedDots(g);
      return centres.map((c) => dotRing(c, rPx));
    },
    build(glyphs, env) {
      const out: PieceSource[] = [];
      const layer = env.layer;
      // random colours: a few stray dots from the confetti bag in another colour (the ordered modes,
      // single / alternate / custom, keep every letter one colour)
      const mixed = layer.colorMode === 'palette-random' && layer.palette.length > 1;
      for (const g of glyphs) {
        const { centres, rPx } = placedDots(g);
        const diaMm = (2 * rPx) / env.pxPerMm;
        let look = smallPieceGlue(pieceLook(env), diaMm);
        const punched = isPunch(look.cut.tool);
        const bitten = punched ? skillRow('M', look.cut.skill, BITTEN) : 0;
        if (punched) look = { ...look, cut: { ...look.cut, tool: 'knife', punched: true, roughness: 0 } };
        // the sheet ended under the punch: the dot has a straight side
        const punch = (c: Vec2, i: number): Ring => {
          const ring = dotRing(c, rPx), b = new Rng(hashSeed(g.cutSeed, 'bitten', i));
          if (!(b.float() < bitten)) return ring;
          const a = b.range(0, 2 * Math.PI), nx = Math.cos(a), ny = Math.sin(a);
          return clipHalfPlane(ring, -nx, -ny, nx * c[0] + ny * c[1] + rPx * (1 - 2 * b.range(0.14, 0.4)));
        };
        const th = paperThicknessMm(look);
        const rng = new Rng(hashSeed(g.seed, 'stray'));
        const byColor = new Map<string, Vec2[]>();
        for (const c of centres) {
          let col = g.color;
          if (mixed && rng.chance(0.06)) {
            const others = layer.palette.filter((x) => x !== g.color);
            if (others.length) col = rng.pick(others);
          }
          if (!byColor.has(col)) byColor.set(col, []);
          byColor.get(col)!.push(c);
        }
        const single = diaMm < punchGroupMinMm(look.cut.tool);
        const minGap = Math.max(0.8 * env.pxPerMm, 1.4 * rPx);
        const laid: Vec2[] = [];
        let ci = 0;
        for (const [col, cs] of byColor) {
          const tag = col === g.color ? '' : `s${ci++}.`;
          const groups = single ? cs.map((c) => [c]) : groupDots(cs, rPx, minGap);
          groups.forEach((gr, gi) => {
            const onTop = gr.some((c) => laid.some((o) => Math.hypot(o[0] - c[0], o[1] - c[1]) < 2 * rPx * 0.98));
            laid.push(...gr);
            const p = pieceFromRings(`g${g.index}.${tag}${gi}`, gr.map((c) => punch(c, centres.indexOf(c))), { kind: 'color', color: col }, look, {
              seed: hashSeed(g.cutSeed, tag, gi),
              elevationMm: onTop ? th : 0,
              marginMm: 0,
            });
            if (p) out.push(p);
          });
        }
      }
      return out;
    },
  };
}
