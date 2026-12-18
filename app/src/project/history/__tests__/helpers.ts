/**
 * Test helpers for the history codec (not a test file itself).
 *   - the contract's random edit generator (generic JSON cards, 180-step sequences)
 *   - Sim: the store's history semantics over REAL Projects with immer (sharing, freezing, coalescing)
 *   - realistic and heavy cards, the measure role's action mix
 *   - zip helpers: a .gluesday with history.json, and `makeRaw` (what H3a's unpackProject().raw will give)
 */
import { produce, type Draft } from 'immer';
import { strFromU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { createGlueLayer, createImageLayer, createProject, createShapeLayer, createTapeLayer, createTextLayer } from '../../../model/factory';
import type { AssetMeta, Project } from '../../../model/types';
import { mulberry32 } from '../../../util/random';
import { assetPath, packProject, type PackedAsset } from '../../zip';
import { FILE_HISTORY_READ_MAX_BYTES, HISTORY_FILE_NAME, type FileEncodeResult, type HistoryEntryV2, type UnpackedRaw } from '../format';

// ---------------------------------------------------------------------------
// The contract's generic generator (contract.ts section 5)
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyObj = Record<string, any>;

export { mulberry32 };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function setIn(o: any, path: readonly (string | number)[], v: unknown): any {
  if (!path.length) return v;
  const [k, ...rest] = path;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const copy: any = Array.isArray(o) ? o.slice() : { ...o };
  copy[k] = setIn(o == null ? undefined : o[k], rest, v);
  return copy;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function delIn(o: any, path: readonly (string | number)[]): any {
  if (path.length === 1) {
    const copy: AnyObj = { ...o };
    delete copy[path[0] as string];
    return copy;
  }
  const [k, ...rest] = path;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const copy: any = Array.isArray(o) ? o.slice() : { ...o };
  copy[k] = delIn(o[k], rest);
  return copy;
}

export function makeLayer(r: () => number, n: number): AnyObj {
  const kinds = ['shape', 'text', 'glue', 'image', 'tape'];
  const kind = kinds[n % kinds.length];
  const pts = Array.from({ length: 6 + Math.floor(r() * 20) }, () => [Math.round(r() * 1000) / 10, Math.round(r() * 1000) / 10]);
  const l: AnyObj = {
    id: `l_${n}`,
    kind,
    name: `${kind} ${n}`,
    visible: true,
    transform: { x: Math.round(r() * 1500), y: Math.round(r() * 1000), rotation: 0, scale: 1 },
    look: { paper: { type: 'plain', wrinkle: 0.2 }, cut: { tool: 'scissors', skill: 0.6 } },
    points: pts,
    seed: n * 7,
  };
  if (kind === 'glue') l.strokes = [{ id: `s_${n}_0`, pts: pts.slice(0, 5) }];
  if (kind === 'image') l.sourceAssetId = `a_${n % 3}`;
  if (kind === 'text') l.palette = ['#c00', '#fff', '#0a0'];
  return l;
}

export function makeGenericProject(r: () => number): AnyObj {
  return {
    format: 'gluesday',
    version: 1,
    id: 'p_test',
    name: 'My card',
    createdAt: 1,
    updatedAt: 1,
    styleId: 'diorama',
    canvas: { widthPx: 1500, heightPx: 1050, dpi: 300, presetId: 'a6' },
    background: { color: '#eee', paper: { type: 'card', texture: 1 }, imageAssetId: null },
    lighting: { azimuthDeg: 120, rig: { fills: [{ id: 'f1', power: 1 }, { id: 'f2', power: 0.5 }] } },
    finish: { grain: 0.1, capture: { mode: 'film' } },
    layers: Array.from({ length: 8 }, (_, i) => makeLayer(r, i)),
    assets: { a_0: { id: 'a_0', mime: 'image/png', name: 'a0' }, a_1: { id: 'a_1', mime: 'image/jpeg', name: 'a1' }, a_2: { id: 'a_2', mime: 'image/png', name: 'a2' } },
    referenceAssetIds: ['a_1'],
    dupList: [{ id: 'd' }, { id: 'd' }],
  };
}

export function randomEdit(p: AnyObj, r: () => number, step: number): AnyObj {
  const L = p.layers as AnyObj[];
  const li = L.length ? Math.floor(r() * L.length) : -1;
  const op = Math.floor(r() * 16);
  let q: AnyObj = p;
  switch (op) {
    case 0:
      if (li >= 0) q = setIn(p, ['layers', li, 'transform'], { ...L[li].transform, x: L[li].transform.x + 5, y: L[li].transform.y - 3 });
      break;
    case 1:
      if (li >= 0) q = setIn(p, ['layers', li, 'look', 'paper', 'type'], ['tissue', 'foil', 'kraft'][step % 3]);
      break;
    case 2:
      q = setIn(p, ['layers'], [...L.slice(0, li + 1), makeLayer(r, 100 + step), ...L.slice(li + 1)]);
      break;
    case 3:
      if (L.length > 2) q = setIn(p, ['layers'], L.filter((_, i) => i !== li));
      break;
    case 4:
      if (L.length > 1) {
        const a = L.slice();
        const j = (li + 1) % a.length;
        [a[li], a[j]] = [a[j], a[li]];
        q = setIn(p, ['layers'], a);
      }
      break;
    case 5:
      if (li >= 0) q = setIn(p, ['layers', li, 'points'], [...L[li].points, [step, step / 2]]);
      break;
    case 6:
      if (li >= 0) q = setIn(p, ['layers', li, 'points'], L[li].points.map((pt: number[]) => [pt[0] + 1, pt[1]]));
      break;
    case 7:
      if (li >= 0 && L[li].look.cut) q = delIn(p, ['layers', li, 'look', 'cut']);
      else if (li >= 0) q = setIn(p, ['layers', li, 'look', 'cut'], { tool: 'knife', skill: 0.3 });
      break;
    case 8:
      q = setIn(p, ['name'], step % 2 ? 'Family' : 'Family card');
      break;
    case 9:
      if (p.assets[`a_x${step % 4}`]) q = delIn(p, ['assets', `a_x${step % 4}`]);
      else q = setIn(p, ['assets', `a_x${step % 4}`], { id: `a_x${step % 4}`, mime: 'image/jpeg', name: 'x' });
      break;
    case 10:
      if (li >= 0) q = setIn(p, ['layers', li, 'seed'], step % 2 ? `s${step}` : step);
      break;
    case 11:
      q = setIn(p, ['lighting', 'rig', 'fills'], (p.lighting.rig.fills as AnyObj[]).map((f, i) => (i === step % 2 ? { ...f, power: (f.power as number) + 0.1 } : f)));
      break;
    case 12:
      q = setIn(p, ['dupList'], [...p.dupList.slice(0, 1), { id: 'd', v: step }]);
      break;
    case 13:
      if (li >= 0 && L[li].kind === 'glue') q = setIn(p, ['layers', li, 'strokes'], [...L[li].strokes, { id: `s_${step}`, pts: [[1, 2], [3, 4]] }]);
      else if (li >= 0 && L[li].kind === 'text') q = setIn(p, ['layers', li, 'palette'], ['#000', '#111', '#222', '#333']);
      break;
    case 14:
      q = setIn(p, ['finish', 'capture'], step % 3 ? { mode: 'vhs', tracking: step } : { mode: 'film' });
      break;
    case 15:
      if (li >= 0) q = setIn(p, ['layers', li, 'points'], L[li].points.slice(0, Math.max(2, L[li].points.length - 2)));
      break;
  }
  return setIn(q, ['updatedAt'], 1000 + step);
}

/** The contract's scenario A: 180 random edits; current = 6th from the end, 5 redo steps. */
export function contractSequence(seed: number): { current: AnyObj; past: HistoryEntryV2<AnyObj>[]; future: HistoryEntryV2<AnyObj>[] } {
  const r = mulberry32(seed);
  const states: AnyObj[] = [makeGenericProject(r)];
  for (let i = 0; i < 180; i++) {
    const next = randomEdit(states[states.length - 1], r, i);
    if (next !== states[states.length - 1]) states.push(next);
  }
  const cut = states.length - 6;
  const current = states[cut];
  const past = states.slice(Math.max(0, cut - 150), cut).map((s, i) => ({ id: `h_${i}`, label: `Step ${i}`, at: 1000 + i, project: s }));
  const future = states.slice(cut + 1).map((s, j) => ({ id: `f_${j}`, label: `Redo ${j}`, at: 5000 + j, project: s }));
  return { current, past, future };
}

// ---------------------------------------------------------------------------
// Sim: the store's history over real Projects (immer: shared, frozen snapshots)
// ---------------------------------------------------------------------------

export class Sim {
  project: Project;
  past: HistoryEntryV2<Project>[] = [];
  future: HistoryEntryV2<Project>[] = [];
  t = 1_797_581_200_000;
  private seq = 0;
  private lastKey: string | null = null;
  constructor(p: Project) {
    this.project = produce(p, () => undefined); // frozen, like a store snapshot
  }
  /** updateProject(recipe, {label, coalesce}): one step, or folded into the open gesture. */
  edit(label: string, recipe: (d: Draft<Project>) => void, coalesce?: string): void {
    const prev = this.project;
    const t = (this.t += coalesce && coalesce === this.lastKey ? 16 : 2500);
    const next = produce(prev, (d) => {
      recipe(d);
      d.updatedAt = t;
    });
    if (next === prev) return;
    if (coalesce && coalesce === this.lastKey) {
      this.project = next;
      if (this.future.length) this.future = [];
      return;
    }
    this.lastKey = coalesce ?? null;
    this.past.push({ id: `h_${++this.seq}`, label, at: t, project: prev });
    if (this.past.length > 150) this.past.shift();
    this.future = [];
    this.project = next;
  }
  /** noHistory edit (the save rename). */
  quiet(recipe: (d: Draft<Project>) => void): void {
    this.project = produce(this.project, recipe);
  }
  undo(): void {
    const e = this.past.pop();
    if (!e) return;
    this.future = [{ ...e, project: this.project }, ...this.future];
    this.project = e.project;
    this.lastKey = null;
  }
  redo(): void {
    const e = this.future[0];
    if (!e) return;
    this.past = [...this.past, { ...e, project: this.project }];
    this.future = this.future.slice(1);
    this.project = e.project;
    this.lastKey = null;
  }
}

export function meta(id: string, kind: AssetMeta['kind'], mime = 'image/png', name = `${kind} ${id}`): AssetMeta {
  return { id, kind, name, mime, width: 100, height: 80, createdAt: 1 };
}

/** A small real card: lettering, a shape, tape, a glue layer and one photo cut-out (a_src + a_mask). */
export function smallCard(name = 'Family'): Project {
  const p = createProject({ name, styleId: 'zine' });
  p.id = 'p_hist_test';
  p.createdAt = 1_797_000_000_000;
  p.updatedAt = 1_797_000_000_000;
  p.assets.a_src = meta('a_src', 'source', 'image/jpeg');
  p.assets.a_mask = meta('a_mask', 'mask', 'image/png');
  const img = createImageLayer(p, { sourceAssetId: 'a_src', maskAssetId: 'a_mask', crop: { x: 0, y: 0, w: 100, h: 80 }, name: 'Photo' });
  img.id = 'l_img';
  const txt = createTextLayer(p, 'Merry Christmas');
  txt.id = 'l_txt';
  const shp = createShapeLayer(p, 'star', '#e8b23a');
  shp.id = 'l_star';
  const tape = createTapeLayer(p, 100, 200, 0.3);
  tape.id = 'l_tape';
  const glue = createGlueLayer(p);
  glue.id = 'l_glue';
  glue.strokes = [{ points: [[1, 2], [3, 4]], widthMm: 9 }];
  p.layers.push(img, txt, shp, tape, glue);
  return p;
}

/** A mix of ordinary edits on a Sim (moves, looks, lettering, add / delete, restack, glue, scene). */
export function ordinaryEdits(sim: Sim, n: number, seed = 7): void {
  const r = mulberry32(seed);
  const pick = <T>(a: readonly T[]): T => a[Math.floor(r() * a.length)];
  for (let i = 0; i < n; i++) {
    const ids = sim.project.layers.map((l) => l.id);
    const id = pick(ids);
    const op = Math.floor(r() * 9);
    if (op === 0)
      for (let k = 0; k < 5; k++)
        sim.edit('Move', (d) => {
          const l = d.layers.find((x) => x.id === id);
          if (l) l.transform.x += 3;
        }, `g${i}`);
    else if (op === 1)
      sim.edit('Change paper', (d) => {
        const l = d.layers.find((x) => x.id === id);
        if (l) l.look.paper = { ...(l.look.paper ?? {}), type: pick(['kraft', 'tissue', 'magazine'] as const) };
      });
    else if (op === 2)
      sim.edit('Edit text', (d) => {
        const l = d.layers.find((x) => x.kind === 'text');
        if (l && l.kind === 'text') l.text = `Merry ${i}`;
      });
    else if (op === 3) {
      const l = createShapeLayer(sim.project, 'heart');
      l.id = `l_add${i}`;
      sim.edit(`Add ${l.name}`, (d) => {
        d.layers.push(l);
      });
    } else if (op === 4 && ids.length > 4) sim.edit('Delete', (d) => void (d.layers = d.layers.filter((x) => x.id !== id || x.kind === 'image')));
    else if (op === 5)
      sim.edit('Bring forward', (d) => {
        const k = d.layers.findIndex((x) => x.id === id);
        if (k >= 0 && k < d.layers.length - 1) [d.layers[k], d.layers[k + 1]] = [d.layers[k + 1], d.layers[k]];
      });
    else if (op === 6)
      sim.edit('Glue stroke', (d) => {
        const g = d.layers.find((x) => x.kind === 'glue');
        if (g && g.kind === 'glue') g.strokes.push({ points: [[i, i], [i + 1, i + 2]], widthMm: 9 });
      });
    else if (op === 7) sim.edit('Light direction', (d) => void (d.lighting.azimuthDeg = (d.lighting.azimuthDeg + 17) % 360));
    else sim.edit('Card colour', (d) => void (d.background.color = pick(['#b3202a', '#1f6f3f', '#f4d35e'])));
  }
}

// ---------------------------------------------------------------------------
// The measure role's heavy card and action mix (historydesign/measure/driver.js, ported to Sim)
// ---------------------------------------------------------------------------

const PAPERS = ['cardstock', 'construction', 'printer', 'magazine', 'newspaper', 'kraft', 'tissue', 'watercolor', 'foil', 'glitter', 'wrapping'] as const;
const GLUES = ['glue-stick', 'pva', 'rubber-cement', 'spray', 'glitter-glue', 'hot-glue', 'foam-pads', 'tape-corners'] as const;
const CUTS = ['scissors', 'knife', 'torn', 'burned', 'pinking', 'deckle', 'laser'] as const;
const SHAPES = ['rect', 'circle', 'star', 'heart', 'tree', 'snowflake'] as const;
const COLORS = ['#b3202a', '#1f6f3f', '#f4d35e', '#2b4c7e', '#e8b23a', '#ffffff', '#7a3b2e', '#c94f7c'];
const WORDS = ['Merry Christmas', 'Happy Holidays', "Season's Greetings", 'Joy', 'Peace on Earth', 'Love from us all', 'Ho ho ho', 'Noel', 'Happy New Year 2027'];

/** Stress card: 30 freehand pieces of 150-250 points, a glue layer with 40 strokes x 60 points, 6 letterings (about 134 KB of JSON). */
export function heavyCard(seed = 999): Project {
  const rnd = mulberry32(seed);
  const pick = <T>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)];
  const p = createProject({ name: 'Measure heavy card' });
  p.id = 'p_heavy';
  const W = p.canvas.widthPx;
  const H = p.canvas.heightPx;
  for (let i = 0; i < 30; i++) {
    const l = createShapeLayer(p, 'polygon' as never, pick(COLORS));
    l.id = `l_poly${i}`;
    const n = 150 + Math.floor(rnd() * 100);
    (l as unknown as AnyObj).points = Array.from({ length: n }, (_, k) => {
      const a = (k / n) * Math.PI * 2;
      const rr = 200 + rnd() * 60;
      return [Math.round(Math.cos(a) * rr * 10) / 10, Math.round(Math.sin(a) * rr * 10) / 10];
    });
    l.width = 520;
    l.height = 520;
    l.transform = { ...l.transform, x: rnd() * W, y: rnd() * H };
    p.layers.push(l);
  }
  const gl = createGlueLayer(p);
  gl.id = 'l_glue';
  gl.strokes = Array.from({ length: 40 }, () => {
    let x = rnd() * W;
    let y = rnd() * H;
    return { widthMm: 9, points: Array.from({ length: 60 }, () => [Math.round((x += (rnd() - 0.3) * 30) * 10) / 10, Math.round((y += (rnd() - 0.5) * 30) * 10) / 10] as [number, number]) };
  });
  p.layers.push(gl);
  for (let i = 0; i < 6; i++) {
    const t = createTextLayer(p, WORDS[i]);
    t.id = `l_text${i}`;
    t.transform = { ...t.transform, y: H * (0.1 + i * 0.15) };
    p.layers.push(t);
  }
  return p;
}

/**
 * The measure role's random action mix on a Sim until `pushes` undo steps were made (moves, sliders,
 * paper / glue / cut picks, retyping, adds, deletes, duplicates, restacks, glue strokes, light,
 * camera, card colour), then `undos` undos. A photo (a_photo + mask) is added around step 70 and
 * removed with its meta around step 115 when `photo` is set.
 */
export function measureScenario(sim: Sim, opts: { pushes?: number; undos?: number; seed?: number; photo?: boolean } = {}): void {
  const rnd = mulberry32(opts.seed ?? 999);
  const pick = <T>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)];
  const total = opts.pushes ?? 160;
  let gseq = 0;
  let pushes = 0;
  let photoAdded = false;
  let photoRemoved = false;
  const layers = () => sim.project.layers;
  const byId = (d: Draft<Project>, id: string) => d.layers.find((x) => x.id === id);
  const counted = (fn: () => void): void => {
    const before = sim.past[sim.past.length - 1];
    const len = sim.past.length;
    fn();
    if (sim.past.length !== len || sim.past[sim.past.length - 1] !== before) pushes++;
  };
  const gesture = (label: string, key: string, n: number, step: (d: Draft<Project>, f: number) => void): void => {
    for (let i = 1; i <= n; i++) sim.edit(label, (d) => step(d, i / n), key);
  };
  const actions: [() => void, number][] = [
    [() => {
      const l = pick(layers());
      const { x, y } = l.transform;
      const dx = (rnd() - 0.5) * 600;
      const dy = (rnd() - 0.5) * 600;
      gesture('Move', `g${++gseq}`, 14, (d, f) => {
        const t = byId(d, l.id);
        if (t) {
          t.transform.x = x + dx * f;
          t.transform.y = y + dy * f;
        }
      });
    }, 22],
    [() => {
      const l = pick(layers());
      const r0 = l.transform.rotation;
      const dr = (rnd() - 0.5) * 1.2;
      gesture('Rotate', `g${++gseq}`, 10, (d, f) => {
        const t = byId(d, l.id);
        if (t) t.transform.rotation = r0 + dr * f;
      });
    }, 7],
    [() => {
      const l = pick(layers());
      const s0 = l.transform.scale;
      const ds = (rnd() - 0.4) * 0.6;
      gesture('Scale', `g${++gseq}`, 10, (d, f) => {
        const t = byId(d, l.id);
        if (t) t.transform.scale = s0 + ds * f;
      });
    }, 6],
    [() => {
      const l = pick(layers());
      const type = pick(PAPERS);
      sim.edit('Change paper', (d) => {
        const t = byId(d, l.id);
        if (t) t.look.paper = { ...(t.look.paper ?? {}), type };
      });
    }, 5],
    [() => {
      const l = pick(layers());
      const field = pick(['wrinkle', 'aging'] as const);
      const v0 = rnd();
      const v1 = rnd();
      gesture('Change paper', `look:paper:${field}:${l.id}:${++gseq}`, 12, (d, f) => {
        const t = byId(d, l.id);
        if (t) t.look.paper = { ...(t.look.paper ?? {}), [field]: Math.round((v0 + (v1 - v0) * f) * 100) / 100 };
      });
    }, 5],
    [() => {
      const l = pick(layers().filter((x) => x.kind !== 'glue'));
      const type = pick(GLUES);
      sim.edit('Change glue', (d) => {
        const t = byId(d, l.id);
        if (t) t.look.glue = { ...(t.look.glue ?? {}), type };
      });
    }, 7],
    [() => {
      const l = pick(layers().filter((x) => x.kind !== 'glue' && x.kind !== 'tape'));
      const tool = pick(CUTS);
      sim.edit('Change cut', (d) => {
        const t = byId(d, l.id);
        if (t) t.look.cut = { ...(t.look.cut ?? {}), tool };
      });
    }, 6],
    [() => {
      const l = pick(layers());
      const s = Math.floor(rnd() * 2 ** 31);
      sim.edit('Re-cut', (d) => {
        const t = byId(d, l.id);
        if (t) t.look.cut = { ...(t.look.cut ?? {}), seed: s } as never;
      });
    }, 3],
    [() => {
      const l = pick(layers().filter((x) => x.kind === 'text'));
      if (!l) return;
      const target = pick(WORDS);
      const key = `text:${l.id}:${++gseq}`;
      for (let i = 0; i <= target.length; i++)
        sim.edit('Edit text', (d) => {
          const x = byId(d, l.id);
          if (x && x.kind === 'text') {
            x.text = target.slice(0, i);
            x.name = target.slice(0, i) || 'Lettering';
          }
        }, key);
    }, 4],
    [() => {
      const l = createShapeLayer(sim.project, pick(SHAPES), pick(COLORS));
      l.id = `l_add${++gseq}`;
      l.transform = { ...l.transform, x: rnd() * sim.project.canvas.widthPx, y: rnd() * sim.project.canvas.heightPx, scale: 0.3 + rnd() * 0.5 };
      sim.edit(`Add ${l.name}`, (d) => {
        d.layers.push(l);
      });
    }, 6],
    [() => {
      const l = createTapeLayer(sim.project, rnd() * sim.project.canvas.widthPx, rnd() * sim.project.canvas.heightPx, (rnd() - 0.5) * 1.5);
      l.id = `l_tape${++gseq}`;
      sim.edit('Add Tape', (d) => {
        d.layers.push(l);
      });
    }, 2],
    [() => {
      const c = layers().filter((x) => x.kind === 'shape' || x.kind === 'tape');
      if (c.length < 3) return;
      const id = pick(c).id;
      sim.edit('Delete', (d) => {
        d.layers = d.layers.filter((x) => x.id !== id);
      });
    }, 3],
    [() => {
      const l = pick(layers().filter((x) => x.kind !== 'image' && x.kind !== 'glue'));
      const c = structuredClone(l) as AnyObj;
      c.id = `l_dup${++gseq}`;
      c.seed = Math.floor(rnd() * 2 ** 31);
      c.name = `${l.name} copy`;
      c.transform = { ...c.transform, x: c.transform.x + 47, y: c.transform.y + 47 };
      sim.edit('Duplicate', (d) => {
        const i = d.layers.findIndex((x) => x.id === l.id);
        d.layers.splice(i + 1, 0, c as never);
      });
    }, 2],
    [() => {
      const ls = layers();
      const id = pick(ls.slice(0, -1)).id;
      sim.edit('Bring forward', (d) => {
        const i = d.layers.findIndex((x) => x.id === id);
        if (i < 0 || i >= d.layers.length - 1) return;
        const t = d.layers[i];
        d.layers[i] = d.layers[i + 1];
        d.layers[i + 1] = t;
      });
    }, 3],
    [() => {
      const gl = layers().find((x) => x.kind === 'glue');
      if (!gl) return;
      let x = rnd() * sim.project.canvas.widthPx;
      let y = rnd() * sim.project.canvas.heightPx;
      const key = `g${++gseq}`;
      for (let i = 0; i < 40; i++) {
        x += (rnd() - 0.3) * 30;
        y += (rnd() - 0.5) * 30;
        const pt: [number, number] = [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
        const first = i === 0;
        sim.edit('Glue stroke', (d) => {
          const t = byId(d, gl.id);
          if (!t || t.kind !== 'glue') return;
          if (first) t.strokes.push({ points: [pt], widthMm: 9 });
          else t.strokes[t.strokes.length - 1].points.push(pt);
        }, key);
      }
    }, 4],
    [() => {
      const a0 = sim.project.lighting.azimuthDeg;
      const da = (rnd() - 0.5) * 90;
      gesture('Light direction', `scene:key:az:${++gseq}`, 15, (d, f) => {
        d.lighting.azimuthDeg = Math.round((a0 + da * f) * 10) / 10;
      });
    }, 3],
    [() => {
      const c = pick(COLORS);
      sim.edit('Card colour', (d) => {
        d.background.color = c;
      });
    }, 2],
  ];
  const wsum = actions.reduce((s, a) => s + a[1], 0);
  let guard = 0;
  while (pushes < total && guard++ < total * 20) {
    if (opts.photo && !photoAdded && pushes >= 70) {
      photoAdded = true;
      counted(() =>
        sim.edit('Add Photo', (d) => {
          d.assets.a_photo = meta('a_photo', 'source', 'image/jpeg', 'Photo.jpg');
          d.assets.a_photo_mask = { ...meta('a_photo_mask', 'mask'), parentId: 'a_photo' };
          d.layers.push({ ...createImageLayer(sim.project, { sourceAssetId: 'a_photo', maskAssetId: 'a_photo_mask', crop: { x: 0, y: 0, w: 100, h: 80 } }), id: 'l_photo' } as never);
        }),
      );
      continue;
    }
    if (opts.photo && photoAdded && !photoRemoved && pushes >= 115) {
      photoRemoved = true;
      counted(() =>
        sim.edit('Remove picture and 1 cut-out', (d) => {
          d.layers = d.layers.filter((l) => l.id !== 'l_photo');
          delete d.assets.a_photo;
          delete d.assets.a_photo_mask;
        }),
      );
      continue;
    }
    let r = rnd() * wsum;
    for (const [fn, w] of actions) {
      r -= w;
      if (r <= 0) {
        counted(fn);
        break;
      }
    }
  }
  for (let i = 0; i < (opts.undos ?? 0); i++) sim.undo();
}

// ---------------------------------------------------------------------------
// Zip helpers
// ---------------------------------------------------------------------------

/** What H3a's unpackProject().raw will provide (contract UnpackedRaw), built straight from the zip bytes. */
export function makeRaw(bytes: Uint8Array): UnpackedRaw {
  const skipped: string[] = [];
  const files = unzipSync(bytes, {
    filter: (f) => {
      const card = f.name === 'project.json' || f.name.endsWith('/project.json') || /(^|\/)assets\//.test(f.name);
      if (!card && f.originalSize > FILE_HISTORY_READ_MAX_BYTES) {
        skipped.push(f.name);
        return false;
      }
      return true;
    },
  });
  let prefix = '';
  if (!files['project.json']) {
    const pj = Object.keys(files).find((k) => k.endsWith('/project.json'));
    if (!pj) throw new Error('no project.json');
    prefix = pj.slice(0, -'project.json'.length);
  }
  const projectJson = files[prefix + 'project.json'];
  let text = strFromU8(projectJson);
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  return {
    prefix,
    projectJson,
    projectJsonText: text,
    entry: (path) => files[path] ?? null,
    assetFile: (id) => {
      for (const path of Object.keys(files)) {
        if (!path.startsWith(prefix + 'assets/')) continue;
        const base = path.slice((prefix + 'assets/').length);
        const dot = base.lastIndexOf('.');
        if ((dot > 0 ? base.slice(0, dot) : base) === id) return { ext: dot > 0 ? base.slice(dot + 1) : '', bytes: files[path] };
      }
      return null;
    },
    skipped,
  };
}

export function fakeBytes(n: number, seed = 1): Uint8Array {
  const b = new Uint8Array(n);
  let s = seed;
  for (let i = 0; i < n; i++) {
    s = (s * 1103515245 + 12345) >>> 0;
    b[i] = s >>> 24;
  }
  return b;
}

/** The card's own pictures as io.ts buildProjectZip packs them (every project.assets id). */
export function cardAssets(p: Project, sizeOf: (id: string) => number = () => 64): PackedAsset[] {
  return Object.values(p.assets).map((m) => ({ id: m.id, mime: m.mime, bytes: fakeBytes(sizeOf(m.id), m.id.length) }));
}

/**
 * A .gluesday as H3a's packProject(…, extra) will write it: the card, its pictures, the history's
 * extra pictures and history.json made by `enc.finish` over the exact project.json bytes.
 */
export function zipWithHistory(
  project: Project,
  assets: PackedAsset[],
  enc: FileEncodeResult | null,
  opts: { extraAssets?: PackedAsset[]; prefix?: string; mutateHistory?: (text: string) => string; mutateProjectJson?: (b: Uint8Array) => Uint8Array } = {},
): Uint8Array {
  const base = unzipSync(packProject(project, [...assets, ...(opts.extraAssets ?? [])]));
  const prefix = opts.prefix ?? '';
  const files: Zippable = {};
  for (const [k, v] of Object.entries(base)) files[prefix + k] = v;
  if (enc) {
    let h = enc.finish(base['project.json']);
    if (opts.mutateHistory) h = new TextEncoder().encode(opts.mutateHistory(new TextDecoder().decode(h)));
    files[prefix + HISTORY_FILE_NAME] = [h, { level: 6 }];
  }
  if (opts.mutateProjectJson) files[prefix + 'project.json'] = opts.mutateProjectJson(base['project.json']);
  return zipSync(files);
}

export { assetPath };

/** Deep-freezes a value (and returns it). */
export function deepFreeze<T>(v: T): T {
  if (v && typeof v === 'object' && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const k of Object.keys(v as object)) deepFreeze((v as AnyObj)[k]);
  }
  return v;
}

/** JSON round trip (what a file stores). */
export function jsonClone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}
