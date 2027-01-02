/**
 * The card before it was poked, for a renderer that makes holes of version 2 out of real paper (raytrace/shape/poked.ts): every sheet without them, and
 * where they go. Holes of version 1 stay in the sheets as they are. Pure.
 */
import { getPaperType } from '../model/papers';
import type { Poke, Pokes } from '../model/pokes';
import type { Layer, Project, TapeKind } from '../model/types';
import { pxPerMm } from '../model/units';
import type { RenderInput, RenderLayer } from '../render/contracts';
import { cardGrain, withHoles } from './drawn';
import { liftMm, type HoleForm } from './form';
import { tapeShape, type TapeForm } from './tapeForm';
import { grainOf } from './sheetOf';
import type { SheetGrain } from './shape';

/** One hole in one sheet: its middle on the card (mm, y down), and a step of the hole's own frame there. */
export interface PlacedHole { poke: Poke; x: number; y: number; m: [number, number, number, number]; grain: SheetGrain; fibreMm: number; fuzz: number; film: boolean; /** Tape: its kind and its own shape there (tapeForm.ts). */ tape?: { kind: TapeKind; form: TapeForm; creaseAt(x: number, y: number): number } }
/** By layer; the card's own under 'card'. */
export type PlacedHoles = ReadonlyMap<string, readonly PlacedHole[]>;

// (a symbol goes along when the card or the input is spread into another)
const HOLES = Symbol('holes'), LIFTS = Symbol('lifts');
export interface Lifts { key: string; /** How far the sheets are held up there by what stands out of their backs, mm; y down. */ z(x: number, y: number): number }

export const isNew = (q: Poke): boolean => q.f === 2;
const olds = new WeakMap<Pokes, Pokes | null>();
// (the same object for the same holes: what is painted from them goes by that)
const old = (p: Pokes): Pokes | undefined => {
  let r = olds.get(p);
  if (r === undefined) { const list = p.list.filter((q) => !isNew(q)); olds.set(p, (r = list.length ? { v: 1, list } : null)); }
  return r ?? undefined;
};
const anyNew = (p: { pokes?: Pokes } | null | undefined): boolean => !!p?.pokes?.list.some(isNew);

function without<T extends { pokes?: Pokes }>(v: T): T {
  const { pokes, ...rest } = v, left = pokes && old(pokes);
  return (left ? { ...rest, pokes: left } : rest) as T;
}

/** A sheet that is under many holes is held up by their collars, not by each. */
function liftsOf(p: Project, holes: readonly PlacedHole[]): Lifts {
  const t = p.background.paper.thicknessMm ?? getPaperType(p.background.paper.type).thicknessMm;
  const spots = holes.map((h) => ({ x: h.x, y: h.y, up: liftMm(h.poke, t), far: 4 + 1.6 * h.poke.d })).filter((s) => s.up > 0);
  return {
    key: `lifts ${JSON.stringify(spots.map((s) => [+s.x.toFixed(2), +s.y.toFixed(2), +s.up.toFixed(3)]))}`,
    z: (x, y) => { let z = 0; for (const s of spots) { const d = ((x - s.x) ** 2 + (y - s.y) ** 2) / (s.far * s.far); if (d < 40) z = Math.max(z, s.up / (1 + d) ** 1.5); } return z; },
  };
}

const made = new WeakMap<RenderInput, RenderInput>(), bent = new WeakMap<RenderInput, RenderInput>();

/** That card; the same input for the same one, and the very one it got when there is no hole of version 2 in it. */
export const wholeInput = (input: RenderInput): RenderInput => wholeIn(input, made, () => true);
/** The same for 3D paper, which bends the paper itself (three/scene3d/bentRims.ts): tape keeps its hole, for its rim is in the picture of the strip. */
export const wholePaper = (input: RenderInput): RenderInput => wholeIn(input, bent, (l) => l.kind !== 'tape');

/** Is there a hole of version 2 in the card, or in a sheet on it? */
export const hasNewHoles = (input: RenderInput): boolean => anyNew(input.project) || input.layers.some((rl) => anyNew(rl.layer));

function wholeIn(input: RenderInput, made: WeakMap<RenderInput, RenderInput>, goes: (l: Layer) => boolean): RenderInput {
  if (!anyNew(input.project) && !input.layers.some((rl) => anyNew(rl.layer) && goes(rl.layer))) return input;
  const had = made.get(input);
  if (had) return had;
  const p = input.project, ppm = pxPerMm(p.canvas.dpi), holes = new Map<string, PlacedHole[]>();
  const paper = getPaperType(p.background.paper.type), grain = cardGrain(p), all = (v: { pokes?: Pokes }): Poke[] => v.pokes?.list.filter(isNew) ?? [];
  if (anyNew(p)) holes.set('card', all(p).map((q) => ({ poke: q, x: q.x / ppm, y: q.y / ppm, m: q.m ?? [1, 0, 0, 1], grain, fibreMm: paper.tearFiberMm, fuzz: Math.max(0.4, paper.edgeFuzz), film: false })));
  const layers = input.layers.map((rl): RenderLayer => {
    if (!anyNew(rl.layer) || !goes(rl.layer)) return rl;
    const l = rl.layer, L = rl.layerMatrix, by = rl.built?.buildScale ?? 1, piece = rl.built?.pieces[0], sheet = piece?.paper ?? getPaperType('printer');
    holes.set(l.id, all(l).map((q) => {
      const x = q.x * by, y = q.y * by, m = q.m ?? [1, 0, 0, 1], a = L[0] * by, b = L[3] * by, c = L[1] * by, d = L[4] * by;
      return { poke: q, x: (L[0] * x + L[3] * y + L[6]) / ppm, y: (L[1] * x + L[4] * y + L[7]) / ppm, m: [a * m[0] + b * m[2], a * m[1] + b * m[3], c * m[0] + d * m[2], c * m[1] + d * m[3]] as PlacedHole['m'], grain: l.kind === 'tape' ? { angle: 0, strength: 0 } : grainOf(sheet, piece?.grainAngle ?? 0), fibreMm: sheet.tearFiberMm, fuzz: Math.max(0.4, sheet.edgeFuzz), film: l.kind === 'tape' && l.tape !== 'washi' && l.tape !== 'masking' && l.tape !== 'glitter', ...(l.kind === 'tape' ? { tape: tapeOf(p, l, q) } : {}) };
    }));
    return { ...rl, layer: without<Layer>(l), built: rl.built && { ...rl.built, pieces: rl.built.pieces.map((q) => q.whole ?? q) } };
  });
  // (the holes are in the card's fire map too, holes/drawn.ts)
  const { burn, ...bare } = without<Project>(p), fire = burn?.pokes ? burn.fire ?? undefined : burn;
  const project = { ...withHoles({ ...bare, ...(fire ? { burn: fire } : {}) } as Project), [LIFTS]: liftsOf(p, [...holes.values()].flat()) } as Project;
  const whole = { ...input, project, layers, [HOLES]: holes as PlacedHoles } as RenderInput;
  made.set(input, whole);
  made.set(whole, whole);
  return whole;
}

const tapeOf = (p: Project, l: Extract<Layer, { kind: 'tape' }>, q: Poke): PlacedHole['tape'] => { const { form } = tapeShape(p, l, q); return { kind: l.tape, form, creaseAt: form.creaseAt }; };

export const holesIn = (input: RenderInput): PlacedHoles | null => (input as { [HOLES]?: PlacedHoles })[HOLES] ?? null;
export const liftsIn = (p: Project): Lifts | null => (p as { [LIFTS]?: Lifts })[LIFTS] ?? null;
