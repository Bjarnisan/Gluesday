/**
 * STUB glitter simulation (lane G3). It has the function shapes the interface lane codes against, so the tool, the
 * undo steps and the save and reopen path can be built and tested before the real simulation (lane G1,
 * glitter/sim/run.ts and glitter/deposit/*) exists. It is crude on purpose: counts only, no flakes.
 *
 * THE CONTRACT (what `actions.ts` needs from the real thing; swap by editing glitter/simPort.ts, nothing else):
 *   runPour(job, opts?)  -> Promise<SimOutcome>   pure function of (scene, deposit before, action)
 *   runBlow(job, opts?)  -> Promise<SimOutcome>
 *   depositIdOf(bytes)   -> 'gd' + 16 hex (two FNV-1a 32 passes), synchronous
 *   looseCountOf(bytes)  -> flakes that are loose on the card (a Blow with none says "Nothing loose to blow.")
 * `scene` is plain typed data in card millimetres from the card's top-left (glitter/sceneInput.ts builds it on the main
 * thread). `deposit` is the layer's deposit bytes before the action, or null for an empty layer. The outcome carries the
 * new bytes, the lattice order (`inks`) and the counts the Layers panel and Properties show.
 * Both functions may take as long as they like but must yield to the event loop between slices of at most 8 ms
 * (`opts.sliceMs`), and must give the same bytes whatever the slicing.
 */
import type { GlitterAction, GlitterLayer } from '../model';

export type Pt = [number, number];

export interface SimStroke {
  /** Card mm. */
  points: Pt[];
  widthMm: number;
}
export interface SimGlueLayer {
  /** Place in the layer stack (0 = bottom). A piece with a higher order covers this glue. */
  order: number;
  /** 0 to 1: how well this glue holds a flake (white glue 0.95). */
  grab: number;
  strokes: SimStroke[];
  /**
   * The glue as it is drawn (glue/strokes.ts), on the simulation's own grid: when given, the glue is this and the
   * strokes only say where it was laid.
   */
  cover?: GlueCover;
}
/** Drawn glue on the field's grid (FIELD_CELL_MM cells from the card's corner): from cell (i0, j0), w x h, 0..255 cover. */
export interface GlueCover {
  i0: number;
  j0: number;
  w: number;
  h: number;
  data: Uint8Array;
}
export interface SimPiece {
  order: number;
  /** Cut outline rings, card mm. */
  rings: Pt[][];
  /** Paper thickness plus the piece's raise, mm: the height of the step at its edge. */
  stepMm: number;
  paperId: string;
  /** A strip of tape: its height is added to whatever lies under it, and it is slippery (little glitter sticks to it). */
  tape?: boolean;
}
export interface SimScene {
  widthMm: number;
  heightMm: number;
  glue: SimGlueLayer[];
  pieces: SimPiece[];
}

export type PourAction = Extract<GlitterAction, { k: 'pour' }>;
export type BlowAction = Extract<GlitterAction, { k: 'blow' }>;

export interface PourJob {
  scene: SimScene;
  deposit: Uint8Array | null;
  inks: string[];
  action: PourAction;
}
export interface BlowJob {
  scene: SimScene;
  deposit: Uint8Array | null;
  inks: string[];
  action: BlowAction;
}
export interface SimOutcome {
  bytes: Uint8Array;
  /** Ink ids in lattice order. */
  inks: string[];
  stats: GlitterLayer['stats'];
}
export interface RunOptions {
  /** Longest stretch of work before yielding to the event loop (ms). */
  sliceMs?: number;
}

// ---------------------------------------------------------------------------------------------------------------------
// The stub deposit: 'GLS1', a version byte (0 = stub), then four u32 counts. Nothing else.
// ---------------------------------------------------------------------------------------------------------------------

const MAGIC = [0x47, 0x4c, 0x53, 0x31];
const HEADER = 4 + 1 + 4 * 4;

interface Counts {
  held: number;
  loose: number;
  seam: number;
  off: number;
}

function encode(c: Counts): Uint8Array {
  const out = new Uint8Array(HEADER);
  out.set(MAGIC, 0);
  out[4] = 0;
  const dv = new DataView(out.buffer);
  dv.setUint32(5, c.held >>> 0, true);
  dv.setUint32(9, c.loose >>> 0, true);
  dv.setUint32(13, c.seam >>> 0, true);
  dv.setUint32(17, c.off >>> 0, true);
  return out;
}

function decode(b: Uint8Array | null): Counts {
  if (!b || b.length < HEADER || MAGIC.some((m, i) => b[i] !== m)) return { held: 0, loose: 0, seam: 0, off: 0 };
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return { held: dv.getUint32(5, true), loose: dv.getUint32(9, true), seam: dv.getUint32(13, true), off: dv.getUint32(17, true) };
}

export function looseCountOf(bytes: Uint8Array | null): number {
  return decode(bytes).loose;
}

/** 'gd' + 16 hex digits: two FNV-1a 32 passes over the bytes (the second starts from another basis). */
export function depositIdOf(bytes: Uint8Array): string {
  let a = 0x811c9dc5;
  let b = 0x9747b28c;
  for (let i = 0; i < bytes.length; i++) {
    a = Math.imul(a ^ bytes[i], 0x01000193) >>> 0;
    b = Math.imul(b ^ bytes[i], 0x01000193) >>> 0;
  }
  const hex = (n: number) => n.toString(16).padStart(8, '0');
  return `gd${hex(a)}${hex(b)}`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Pour and blow (counts only)
// ---------------------------------------------------------------------------------------------------------------------

/** Flakes per mm2 of a single layer, by flake size (docs/GLITTER.md 1.5). */
const MONOLAYER: Record<PourAction['size'], number> = { ultrafine: 100, fine: 25, medium: 4, chunky: 1 };

const segDist = (p: Pt, a: Pt, b: Pt): number => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const t = l2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
};

/** Samples along a stroke, one per mm (at least one). */
function strokeSamples(s: SimStroke): Pt[] {
  const out: Pt[] = [];
  const pts = s.points;
  if (!pts.length) return out;
  out.push(pts[0]);
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0)));
    for (let k = 1; k <= n; k++) out.push([x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n]);
  }
  return out;
}

/** Glue area in mm2 (and that area grown by 5 mm all round: the stream of "Cover all glue") and the share of it the stream reaches. */
function glueReach(scene: SimScene, path: Pt[] | null, streamMm: number): { area: number; grown: number; reached: number } {
  let area = 0;
  let grown = 0;
  let reached = 0;
  const half = streamMm / 2;
  for (const g of scene.glue) {
    for (const s of g.strokes) {
      const samples = strokeSamples(s);
      if (!samples.length) continue;
      const a = Math.max(0.1, samples.length * s.widthMm + Math.PI * (s.widthMm / 2) ** 2);
      grown += samples.length * (s.widthMm + 10) + Math.PI * (s.widthMm / 2 + 5) ** 2;
      let hit = 0;
      for (const p of samples) {
        if (!path) hit++;
        else if (path.length === 1 ? Math.hypot(p[0] - path[0][0], p[1] - path[0][1]) <= half : path.some((q, i) => i > 0 && segDist(p, path[i - 1], q) <= half)) hit++;
      }
      area += a;
      reached += a * (hit / samples.length);
    }
  }
  return { area, grown, reached };
}

function streamArea(scene: SimScene, path: Pt[] | null, streamMm: number): number {
  if (!path) return glueReach(scene, null, streamMm).grown;
  let len = 0;
  for (let i = 1; i < path.length; i++) len += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
  return len * streamMm + Math.PI * (streamMm / 2) ** 2;
}

const mix = (seed: number): number => 1 + ((((seed >>> 0) % 7) - 3) / 100);

export function runPour(job: PourJob, _opts?: RunOptions): Promise<SimOutcome> {
  const a = job.action;
  const before = decode(job.deposit);
  const density = MONOLAYER[a.size] * a.amount;
  const flakes = Math.round(streamArea(job.scene, a.path, a.streamMm) * density * mix(a.seed));
  const reach = glueReach(job.scene, a.path, a.streamMm);
  // a monolayer of the glue the stream reached sticks (the doc's prototype: 99.6 % of the glue ends up covered)
  const held = Math.min(flakes, Math.round(reach.reached * MONOLAYER[a.size] * 0.996));
  const c: Counts = { held: before.held + held, loose: before.loose + (flakes - held), seam: before.seam, off: before.off };
  const inks = job.inks.slice();
  for (const k of a.mix ? [a.ink, a.mix.ink] : [a.ink]) if (!inks.includes(k) && inks.length < 8) inks.push(k);
  return Promise.resolve({ bytes: encode(c), inks, stats: { held: c.held, stray: c.loose, seam: c.seam, offCard: c.off } });
}

/** A blow sends nearly all the loose flakes off the top; the strength says how many stay (the stub keeps no flakes). */
const STAY: Record<BlowAction['strength'], number> = { gentle: 0.14, normal: 0.07, hard: 0.03 };

export function runBlow(job: BlowJob, _opts?: RunOptions): Promise<SimOutcome> {
  const before = decode(job.deposit);
  const stay = Math.round(before.loose * STAY[job.action.strength] * mix(job.action.seed));
  const gone = Math.max(0, before.loose - stay);
  const c: Counts = { held: before.held, loose: stay, seam: before.seam, off: before.off + gone };
  return Promise.resolve({ bytes: encode(c), inks: job.inks.slice(), stats: { held: c.held, stray: c.loose, seam: c.seam, offCard: c.off } });
}
