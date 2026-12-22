/**
 * Gate fixtures (verify role; the scissors v2 design notes (not in repo) section 10): the subjects every gate measures,
 * a cut runner that captures the debug plan / region / events, and the per-tool intended line.
 *
 * Subjects (300 dpi, procedural, no canvas):
 *  - ornament 60 mm at m 2.5 (ball, cap, hanging loop: a ~5 mm traced hole), traced;
 *  - tree 80 mm at m 1.5 (the harness tree: tiers with concave notches), traced;
 *  - disc R 20 mm at m 0, ellipse 60 x 30 mm at m 0, square 40 mm at m 1, traced;
 *  - the hole-ladder card: 120 x 80 mm with circular holes D = 2.5, 3.5, 4.6, 6.9, 9.2, 13.8, 23, 32 mm (each ~15 %
 *    from a D_auto threshold), designed (exact outline) and traced (mask only);
 *  - the photo snowflake: a traced 90 mm paper snowflake with 13 holes (centre 8 mm, 6 sectors, 6 x 3 mm dots), the
 *    'Cut out' performance subject;
 *  - lettering: 'MERRY XMAS' and 'ABDOPQR' at 8 / 12 / 16 / 20 mm cap through the real fonts (letteringSources).
 * Every fixture can be rotated (subject AND grain) for the rotation gate (G4).
 */
import type { CutResult, PieceSource, Raster, SourceContext } from '../../build/types';
import type { CutToolId, PieceLook, Project, TextLayer, Vec2 } from '../../model/types';
import type { Ring } from '../../geometry/polygon';
import { normalizeOrientation, signedArea } from '../../geometry/polygon';
import { marchingSquares } from '../../geometry/contour';
import * as cutIndex from '../index';
import * as regionMod from '../region';
import { cutPiece, lastCutTimings } from '../index';
import type { ScissorsPlan } from '../planTypes';
import type { CutEvent, EdgeOptions, IntendedLine } from '../metrics';
import { cornerZones, edgeMetrics as metricsEdge, intendedFromPlan, validity as metricsValidity } from '../metrics';
import { bladeScale } from '../decorative';
import { ladderToResearch } from '../../model/skill';
import { lookFor, maskFromRings, MM } from './fixtures';

export { MM };

/** The nine ladder points every gate runs at (five levels and their midpoints). */
export const LADDER9 = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1] as const;
export const LEVEL_NAME: Record<number, string> = { 0: 'Daycare', 0.125: '.125', 0.25: 'Kindergarten', 0.375: '.375', 0.5: 'Weekend crafter', 0.625: '.625', 0.75: 'Master paper artist', 0.875: '.875', 1: 'God-like' };
/** Six seeds (src.seed: copies of a piece differ in it). */
export const SEEDS6 = [101, 202, 303, 404, 505, 606] as const;

export interface Fixture {
  name: string;
  src: PieceSource;
  marginMm: number;
  /** Subject outline in mask px (exact for designed fixtures, traced for masks). */
  subject: Ring[];
  designed: boolean;
  /** Mask px per mm. */
  mm: number;
  /** Analytic size facts used by some gates. */
  radiusMm?: number;
  holesMm?: number[];
}

// ---------------------------------------------------------------------------------------------------------------
// Builders
// ---------------------------------------------------------------------------------------------------------------

const DEG = Math.PI / 180;

/** Antialiased mask from a signed distance function in mm (d < 0 inside), evaluated in a rotated frame. */
export function sdfMask(wMm: number, hMm: number, fn: (x: number, y: number) => number, rotDeg = 0, mm = MM): Raster {
  const W = Math.round(wMm * mm), H = Math.round(hMm * mm);
  const data = new Uint8Array(W * H);
  const c = Math.cos(-rotDeg * DEG), s = Math.sin(-rotDeg * DEG);
  const cx = wMm / 2, cy = hMm / 2;
  for (let j = 0; j < H; j++) {
    const y0 = (j + 0.5) / mm - cy;
    for (let i = 0; i < W; i++) {
      const x0 = (i + 0.5) / mm - cx;
      // inverse rotation: the subject is rotated by rotDeg about the mask centre
      const x = cx + x0 * c - y0 * s, y = cy + x0 * s + y0 * c;
      const a = 0.5 - fn(x, y) * mm;
      data[j * W + i] = a <= 0 ? 0 : a >= 1 ? 255 : Math.round(a * 255);
    }
  }
  return { width: W, height: H, data };
}

/** Rotates rings (mask px) by rotDeg about (cx, cy). */
export function rotateRings(rings: readonly Ring[], rotDeg: number, cx: number, cy: number): Ring[] {
  const c = Math.cos(rotDeg * DEG), s = Math.sin(rotDeg * DEG);
  return rings.map((r) => r.map(([x, y]) => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c] as Vec2));
}

/** Traced subject outline of a mask (iso 0.5, pixel centres), outers positive. */
export function tracedSubject(mask: Raster): Ring[] {
  return normalizeOrientation(marchingSquares(mask.data, mask.width, mask.height, 127.5).filter((r) => r.length >= 3));
}

function makeSource(mask: Raster, look: PieceLook, o: { seed: number; marginMm: number; outline?: Ring[]; key?: string; grainDeg?: number }): PieceSource {
  return {
    key: o.key ?? 'main',
    mask,
    outline: o.outline,
    originX: -mask.width / 2,
    originY: -mask.height / 2,
    fill: { kind: 'color', color: '#2f8f46' },
    look,
    elevationMm: 0,
    seed: o.seed,
    marginMm: o.marginMm,
    grainAngle: (o.grainDeg ?? 0) * DEG,
  };
}

export interface FixtureOpts {
  tool?: CutToolId;
  ladder?: number;
  seed?: number;
  rotDeg?: number;
  roughness?: number;
  fillHoles?: boolean | 'auto';
  paper?: string;
  marginMm?: number;
  /** Mask resolution (SDF fixtures only; default 300 dpi). */
  pxPerMm?: number;
}
function lookOf(o: FixtureOpts): PieceLook {
  // pre-v2 code took the research index directly: convert so a baseline run cuts at the same person-level
  const ladder = o.ladder ?? 0.5;
  const skill = typeof (cutIndex as unknown as DebugApi).setCutDebug === 'function' ? ladder : ladderToResearch(ladder);
  const look = lookFor(o.tool ?? 'scissors', skill, { roughness: o.roughness ?? 0.2, fillHoles: o.fillHoles ?? 'auto', seed: 7 });
  if (o.paper) look.paper.type = o.paper as PieceLook['paper']['type'];
  return look;
}

/** Union of SDFs (mm). */
const sdCircle = (x: number, y: number, cx: number, cy: number, r: number) => Math.hypot(x - cx, y - cy) - r;
function sdBox(x: number, y: number, x0: number, y0: number, x1: number, y1: number): number {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hx = (x1 - x0) / 2, hy = (y1 - y0) / 2;
  const dx = Math.abs(x - cx) - hx, dy = Math.abs(y - cy) - hy;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0);
}
function sdCapsule(px: number, py: number, ax: number, ay: number, bx: number, by: number, r: number): number {
  const pax = px - ax, pay = py - ay, bax = bx - ax, bay = by - ay;
  const h = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay)));
  return Math.hypot(pax - bax * h, pay - bay * h) - r;
}

/** Christmas ornament 60 mm (the cutdebug harness ornament): ball, cap and a hanging loop with a ~5 mm hole. */
export function ornament60(o: FixtureOpts = {}): Fixture {
  const S = 60, pad = S * 0.25, W = S + 2 * pad;
  const cx = W / 2, cy = pad + S * 0.58, r = S * 0.4;
  const lr = r * 0.15, lw = S * 0.035;
  const fn = (x: number, y: number) =>
    Math.min(sdCircle(x, y, cx, cy, r), sdBox(x, y, cx - r * 0.22, cy - r - r * 0.22, cx + r * 0.22, cy - r + r * 0.08), Math.abs(Math.hypot(x - cx, y - (cy - r - r * 0.36)) - lr) - lw / 2);
  const mm = o.pxPerMm ?? MM;
  const mask = sdfMask(W, W, fn, o.rotDeg ?? 0, mm);
  const m = o.marginMm ?? 2.5;
  return { name: 'ornament60', src: makeSource(mask, lookOf(o), { seed: o.seed ?? 101, marginMm: m, grainDeg: o.rotDeg }), marginMm: m, subject: tracedSubject(mask), designed: false, mm };
}

/** The harness tree, 80 mm box, traced. */
export function tree80(o: FixtureOpts = {}): Fixture {
  return polygonFixture('tree80', treePoly(80), 80, o, o.marginMm ?? 1.5, false);
}
export function treePoly(sizeMm: number): Vec2[] {
  const size = sizeMm * MM;
  const pts: Vec2[] = [];
  const tiers = 4, top = size * 0.08, bottom = size * 0.8;
  pts.push([size / 2, top]);
  for (let i = 1; i <= tiers; i++) {
    const y = top + ((bottom - top) * i) / tiers, half = size * (0.1 + 0.09 * i);
    pts.push([size / 2 + half, y]);
    if (i < tiers) pts.push([size / 2 + half * 0.45, y]);
  }
  pts.push([size / 2 + size * 0.05, bottom], [size / 2 + size * 0.05, bottom + size * 0.12], [size / 2 - size * 0.05, bottom + size * 0.12], [size / 2 - size * 0.05, bottom]);
  for (let i = tiers; i >= 1; i--) {
    const y = top + ((bottom - top) * i) / tiers, half = size * (0.1 + 0.09 * i);
    if (i < tiers) pts.push([size / 2 - half * 0.45, y]);
    pts.push([size / 2 - half, y]);
  }
  return pts;
}

/** Disc of radius 20 mm at m 0, traced (the kid-disc reference [M]). */
export function discR20(o: FixtureOpts = {}): Fixture {
  const f = polygonFixture('discR20', circlePoly(0, 0, 20 * MM, 720), 40, o, o.marginMm ?? 0, false);
  f.radiusMm = 20;
  return f;
}
/** Ellipse 60 x 30 mm at m 0, traced (tight-third ratio). */
export function ellipse60x30(o: FixtureOpts = {}): Fixture {
  const pts: Vec2[] = [];
  for (let i = 0; i < 720; i++) {
    const a = (i / 720) * 2 * Math.PI;
    pts.push([Math.cos(a) * 30 * MM, Math.sin(a) * 15 * MM]);
  }
  return polygonFixture('ellipse60x30', pts, 60, o, o.marginMm ?? 0, false);
}
/** Square 40 mm (chop share, corner classes), traced, m 1. */
export function square40(o: FixtureOpts = {}): Fixture {
  const s = 40 * MM;
  return polygonFixture('square40', [[0, 0], [s, 0], [s, s], [0, s]], 40, o, o.marginMm ?? 1, false);
}

function circlePoly(cx: number, cy: number, r: number, n = 360): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 2 * Math.PI;
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return out;
}

/** A polygon subject (px, any origin) centred on a square mask with room for any rotation; optional exact outline. */
function polygonFixture(name: string, poly: Vec2[], sizeMm: number, o: FixtureOpts, marginMm: number, designed: boolean, holes: Vec2[][] = []): Fixture {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of poly) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  const diag = Math.hypot(maxX - minX, maxY - minY);
  const pad = Math.max(10 * MM, 0.25 * sizeMm * MM, (Math.max(0, marginMm) + 8) * MM);
  const W = Math.ceil(diag + 2 * pad);
  const dx = W / 2 - (minX + maxX) / 2, dy = W / 2 - (minY + maxY) / 2;
  const shift = (r: Vec2[]) => r.map(([x, y]) => [x + dx, y + dy] as Vec2);
  let rings: Ring[] = [shift(poly), ...holes.map(shift)];
  if (o.rotDeg) rings = rotateRings(rings, o.rotDeg, W / 2, W / 2);
  rings = normalizeOrientation(rings);
  const mask = maskFromRings(rings, W, W);
  const src = makeSource(mask, lookOf(o), { seed: o.seed ?? 101, marginMm, outline: designed ? rings : undefined, grainDeg: o.rotDeg });
  return { name, src, marginMm, subject: designed ? rings : tracedSubject(mask), designed, mm: MM };
}

/** Hole-ladder card: 120 x 80 mm with circular holes D = 2.5 ... 32 mm (each ~15 % from a D_auto threshold). */
export const HOLE_LADDER_MM = [2.5, 3.5, 4.6, 6.9, 9.2, 13.8, 23, 32] as const;
export function holeCard(designed: boolean, o: FixtureOpts = {}): Fixture {
  const w = 120 * MM, h = 80 * MM;
  const at: [number, number, number][] = [
    [32, 22, 22], [23, 58, 22], [13.8, 85, 22],
    [9.2, 15, 60], [6.9, 35, 60], [4.6, 55, 60], [3.5, 75, 60], [2.5, 95, 60],
  ];
  const holes = at.map(([D, x, y]) => circlePoly(x * MM, y * MM, (D / 2) * MM, Math.max(96, Math.round(D * 24))).reverse());
  const f = polygonFixture(designed ? 'holeCardDesigned' : 'holeCardTraced', [[0, 0], [w, 0], [w, h], [0, h]], 120, o, o.marginMm ?? 1, designed, holes);
  f.holesMm = at.map((a) => a[0]);
  return f;
}

/** The photo snowflake: a traced 90 mm paper snowflake with 13 holes ('Cut out' performance subject). */
export function photoSnowflake(o: FixtureOpts = {}): Fixture {
  const W = 120, c = W / 2;
  const fn = (x: number, y: number) => {
    const px = x - c, py = y - c;
    let d = Math.hypot(px, py) - 12; // centre disc
    d = Math.min(d, Math.abs(Math.hypot(px, py) - 24) - 1.8); // ring: closes 6 sector holes
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3, ca = Math.cos(a), sa = Math.sin(a);
      d = Math.min(d, sdCapsule(px, py, 0, 0, 40 * ca, 40 * sa, 3));
      for (const sgn of [-1, 1]) {
        const b = a + sgn * 0.45;
        d = Math.min(d, sdCapsule(px, py, 31 * ca, 31 * sa, 31 * ca + 9 * Math.cos(b), 31 * sa + 9 * Math.sin(b), 2));
      }
    }
    // holes: centre (D 8) and six 3 mm dots in the disc
    d = Math.max(d, -(Math.hypot(px, py) - 4));
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + Math.PI / 6;
      d = Math.max(d, -(Math.hypot(px - 8.2 * Math.cos(a), py - 8.2 * Math.sin(a)) - 1.5));
    }
    return d;
  };
  const mm = o.pxPerMm ?? MM;
  const mask = sdfMask(W, W, fn, o.rotDeg ?? 0, mm);
  const m = o.marginMm ?? 1.5;
  return { name: 'photoSnowflake', src: makeSource(mask, lookOf({ fillHoles: false, ...o }), { seed: o.seed ?? 101, marginMm: m, grainDeg: o.rotDeg }), marginMm: m, subject: tracedSubject(mask), designed: false, mm };
}

/** Star (local.test's: R 25, r 10.5 mm) for tips and corners. */
export function star50(o: FixtureOpts = {}): Fixture {
  const pts: Vec2[] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = (i % 2 ? 10.5 : 25) * MM;
    pts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
  }
  return polygonFixture('star50', pts, 50, o, o.marginMm ?? 2.5, false);
}

// ---------------------------------------------------------------------------------------------------------------
// Lettering through the real fonts
// ---------------------------------------------------------------------------------------------------------------

let fontLoaderReady: Promise<void> | null = null;
/** Lets TTF fonts load in node (fonts.test.ts does the same). */
export function ensureFontLoader(): Promise<void> {
  if (fontLoaderReady) return fontLoaderReady;
  fontLoaderReady = (async () => {
    interface NodeFs {
      readFileSync(p: string): Uint8Array;
      readdirSync(p: string): string[];
    }
    const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as NodeFs;
    const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd().replace(/\\/g, '/');
    const root = cwd + '/node_modules/@fontsource';
    const { setFontBytesLoader } = await import('../../fonts/fontFiles');
    setFontBytesLoader(async (url) => {
      const name = decodeURIComponent(url.split('?')[0].split('/').pop()!);
      for (const fam of fs.readdirSync(root)) {
        try {
          const b = fs.readFileSync(`${root}/${fam}/files/${name}`);
          return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
        } catch {
          /* next */
        }
      }
      throw new Error('font file not found: ' + url);
    });
  })();
  return fontLoaderReady;
}

function letteringCtx(tool: CutToolId, ladder: number): SourceContext {
  const project = {
    format: 'gluesday', version: 1, id: 'p', name: 't', createdAt: 0, updatedAt: 0, styleId: 'cartoon',
    canvas: { widthPx: 1500, heightPx: 2100, dpi: 300, presetId: '5x7-portrait' },
    background: {}, lighting: { azimuthDeg: 120, elevationDeg: 50, intensity: 1, ambient: 0.4, warmth: 0, softness: 0.5 },
    finish: {}, layers: [], assets: {}, referenceAssetIds: [],
  } as unknown as Project;
  return {
    project,
    style: {} as SourceContext['style'],
    pxPerMm: MM,
    buildScale: 1,
    look: {
      cut: { tool, skill: ladder, marginMm: 0, marginFill: 'paper', fillHoles: false, roughness: 0.2, seed: 42 },
      paper: { type: 'printer', tint: null, printMode: 'none', halftoneLpi: 85, wrinkle: 0, aging: 0 },
      glue: { type: 'glue-stick', amount: 0.5, mess: 0, lift: 0 },
    } as unknown as PieceLook,
  };
}

/** Letter pieces of `text` at a cap height through a font (its own default holes rule: 'Cut out' fonts give false). */
export async function letteringPieces(text: string, capMm: number, fontId: string, tool: CutToolId, ladder: number, seed = 1234): Promise<PieceSource[]> {
  await ensureFontLoader();
  const { letteringSources } = await import('../../fonts/lettering');
  const layer = {
    id: 'l1', kind: 'text', name: 't', visible: true, locked: false,
    transform: { x: 0, y: 0, rotation: 0, scale: 1, flipX: false },
    elevationMm: 0, opacity: 1, look: { cut: { tool, skill: ladder } }, seed,
    text, fontId, sizeMm: capMm, letterSpacing: 0.08, lineSpacing: 1.35, align: 'center',
    colorMode: 'single', palette: ['#d62828'], letterColors: [], jitter: 0.1, backing: 'none', backingColor: null,
  } as unknown as TextLayer;
  return letteringSources(layer, letteringCtx(tool, ladder));
}

// ---------------------------------------------------------------------------------------------------------------
// Running a cut with the debug capture
// ---------------------------------------------------------------------------------------------------------------

interface DebugApi {
  setCutDebug?: (on: boolean) => void;
  lastCutDebug?: { plan?: ScissorsPlan; region?: Ring[]; subject?: Ring[]; events?: CutEvent[]; intended?: Ring[] };
}
const api = cutIndex as unknown as DebugApi;
/** True once cut/index.ts exposes setCutDebug / lastCutDebug (design section 11). */
export const hasCutDebug = typeof api.setCutDebug === 'function';

export interface CutRun {
  cut: CutResult;
  ms: number;
  timings: Record<string, number>;
  plan?: ScissorsPlan;
  region?: Ring[];
  /** Tool-specific intended line (folded: its fold plan) when the tool publishes one. */
  intendedRings?: Ring[];
  subject?: Ring[];
  events: CutEvent[];
}

/** Cuts with the debug capture on (plan, region, events copied out). */
export function runCut(src: PieceSource, mm = MM, debug = true): CutRun {
  if (debug) api.setCutDebug?.(true);
  const t0 = performance.now();
  const cut = cutPiece(src, mm);
  const ms = performance.now() - t0;
  const timings = { ...lastCutTimings };
  const d = api.lastCutDebug ?? {};
  const run: CutRun = { cut, ms, timings, plan: d.plan, region: d.region ? d.region.map((r) => r.slice()) : undefined, intendedRings: d.intended, subject: d.subject, events: d.events ? d.events.slice() : [] };
  if (debug) api.setCutDebug?.(false);
  if (debug && !hasCutDebug) run.region = legacyRegion(src, mm);
  return run;
}

/**
 * Pre-v2 code (no lastCutDebug): the ideal region exactly as the old cut/index.ts computed it (skill used directly,
 * decorative-blade margin rule), so the metrics also run on the baseline. Loosely typed: region.ts is another role's.
 */
function legacyRegion(src: PieceSource, mm: number): Ring[] | undefined {
  const R = regionMod as unknown as {
    subjectBounds?: (s: PieceSource) => unknown;
    subjectFeatureMm?: (s: PieceSource, mm: number, b: unknown) => number;
    regionParams?: (tool: CutToolId, skill: number, rough: number, margin: number, fill: boolean | 'auto', feature: number) => unknown;
    idealRegion?: (s: PieceSource, mm: number, o: { marginMm: number; seed: number; params: unknown; bounds: unknown }) => { rings: Ring[] };
  };
  if (!R.subjectBounds || !R.subjectFeatureMm || !R.regionParams || !R.idealRegion) return undefined;
  const cut = src.look.cut;
  const sb = R.subjectBounds(src);
  const featureMm = R.subjectFeatureMm(src, mm, sb);
  let marginMm = Math.max(-5, src.marginMm ?? cut.marginMm ?? 0);
  const blade = bladeScale(featureMm);
  const depth = cut.tool === 'pinking' ? 1.2 * blade * blade : cut.tool === 'deckle' ? 0.9 * blade * blade : 0;
  if (depth > 0) marginMm = marginMm < 0 ? marginMm + depth : Math.max(marginMm, depth);
  const skill = Math.min(1, Math.max(0, cut.skill));
  const rp = R.regionParams(cut.tool, skill, cut.roughness, marginMm, cut.fillHoles, featureMm);
  return R.idealRegion(src, mm, { marginMm, seed: cutIndex.cutSeed(src, cut.tool), params: rp, bounds: sb }).rings;
}

/** The line each tool intends (section 10.1) and the matching dev options. */
export function intendedFor(tool: CutToolId, run: CutRun, src: PieceSource, featureMm = Infinity): { intended: IntendedLine | null; opts: EdgeOptions } {
  const opts: EdgeOptions = { events: run.events };
  if (tool === 'scissors') {
    if (run.plan) return { intended: intendedFromPlan(run.plan.rings), opts };
    return { intended: run.region ? { rings: run.region } : null, opts };
  }
  const base = run.intendedRings ?? run.region;
  if (!base) return { intended: null, opts };
  if (tool === 'torn' || tool === 'burned') opts.lowPassMm = 0.5;
  if (tool === 'pinking' || tool === 'deckle') {
    const b = bladeScale(Number.isFinite(featureMm) ? featureMm : undefined);
    // tooth-tip envelope over one period (pinking 4.6 mm, deckle 8.3 mm at blade scale 1); the tip height is a blade
    // property (the profile sits roughly centred on the line), so the envelope's median is taken as the nominal tip
    opts.envelope = { periodMm: (tool === 'pinking' ? 4.6 : 8.3) * b, depthMm: NaN };
  }
  if (tool === 'laser') opts.offsetMm = 0.5 * (run.cut.meta?.kerfMm ?? 0);
  void src;
  return { intended: { rings: base }, opts };
}

/** Subject outline of a run: debug subject, else the fixture's. */
export function subjectOf(run: CutRun, f: Fixture): Ring[] {
  return run.subject && run.subject.length ? run.subject : f.subject;
}

/** One measured cut (the row every gate and the baseline report use). */
export interface Row {
  fixture: string;
  tool: CutToolId;
  ladder: number;
  seed: number;
  ms: number;
  outers: number;
  holes: number;
  slits: number;
  lengthMm: number;
  devRms: number;
  devP95: number;
  devMeanAbs: number;
  devHighPass: number;
  marginMean: number;
  marginSd: number;
  marginCv: number;
  /** marginCv of the outside edge alone (without the cut holes). */
  marginCvOuter: number;
  marginAcfHalfMm: number;
  jointsPer100: number;
  turnP90: number;
  kinksPer100: number;
  roughP95: number;
  blotchiness: number;
  grossPer100: number;
  invalid: string[];
  intended: 'plan' | 'region' | 'tool' | 'none';
}

const r3 = (v: number) => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : v);

/** Cuts a fixture and measures it against the tool's intended line (section 10.1). */
export function measure(f: Fixture, tool: CutToolId, ladder: number, seed: number, extra: Omit<FixtureOpts, 'tool' | 'ladder' | 'seed'> = {}): { row: Row; run: CutRun; fx: Fixture } {
  const fx = fixture(f.name, { ...extra, tool, ladder, seed });
  const mm = fx.mm;
  const run = runCut(fx.src, mm);
  const { intended, opts } = intendedFor(tool, run, fx.src);
  const subject = subjectOf(run, fx);
  const row: Row = {
    fixture: f.name, tool, ladder, seed, ms: r3(run.ms),
    outers: outersOf(run.cut.rings).length, holes: holesOf(run.cut.rings).length, slits: run.cut.slits?.length ?? 0,
    lengthMm: 0, devRms: NaN, devP95: NaN, devMeanAbs: NaN, devHighPass: NaN,
    marginMean: NaN, marginSd: NaN, marginCv: NaN, marginCvOuter: NaN, marginAcfHalfMm: NaN,
    jointsPer100: NaN, turnP90: NaN, kinksPer100: NaN, roughP95: NaN, blotchiness: NaN, grossPer100: NaN,
    invalid: [], intended: !intended ? 'none' : run.plan && tool === 'scissors' ? 'plan' : run.intendedRings ? 'tool' : 'region',
  };
  row.invalid = metricsValidity(run.cut, mm);
  if (intended) {
    const corners = cornerZones(subject, intended.rings, fx.marginMm, mm);
    const e = metricsEdge(run.cut, intended, subject, mm, { ...opts, marginMm: fx.marginMm, corners });
    Object.assign(row, {
      lengthMm: r3(e.lengthMm), devRms: r3(e.dev.rms), devP95: r3(e.dev.p95), devMeanAbs: r3(e.dev.meanAbs), devHighPass: r3(e.dev.highPass),
      jointsPer100: r3(e.joints.per100), turnP90: r3(e.joints.turnP90), kinksPer100: r3(e.joints.kinksPer100),
      roughP95: r3(e.evenness.roughP95), blotchiness: r3(e.evenness.blotchiness), grossPer100: r3(e.grossPer100),
    });
    if (e.margin) Object.assign(row, { marginMean: r3(e.margin.mean), marginSd: r3(e.margin.sd), marginCv: r3(e.margin.cv), marginCvOuter: r3(e.margin.cvOuter), marginAcfHalfMm: r3(e.margin.acfHalfMm) });
  }
  return { row, run, fx };
}

/** Outer / hole split helpers. */
export const outersOf = (rings: readonly Ring[]) => rings.filter((r) => r.length >= 3 && signedArea(r) > 0);
export const holesOf = (rings: readonly Ring[]) => rings.filter((r) => r.length >= 3 && signedArea(r) < 0);

/** Fixture with a different seed / level / tool, rebuilt from scratch (masks are cached per geometry key). */
export type FixtureFn = (o: FixtureOpts) => Fixture;
export const FIXTURES: Record<string, FixtureFn> = {
  ornament60,
  tree80,
  discR20,
  ellipse60x30,
  square40,
  star50,
  holeCardDesigned: (o) => holeCard(true, o),
  holeCardTraced: (o) => holeCard(false, o),
  photoSnowflake,
};

/** Rebuilding SDF masks is the slow part: cache the geometry by (name, rotation), swap look / seed. */
const cache = new Map<string, Fixture>();
export function fixture(name: string, o: FixtureOpts = {}): Fixture {
  const key = `${name}@${o.rotDeg ?? 0}@${o.marginMm ?? ''}@${o.pxPerMm ?? ''}`;
  let base = cache.get(key);
  if (!base) {
    base = FIXTURES[name]({ rotDeg: o.rotDeg, marginMm: o.marginMm, pxPerMm: o.pxPerMm });
    cache.set(key, base);
  }
  const look = lookOf({ fillHoles: name === 'photoSnowflake' ? false : 'auto', ...o });
  return { ...base, src: { ...base.src, look, seed: o.seed ?? base.src.seed } };
}
