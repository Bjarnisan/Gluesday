/**
 * Glitter test scenes (real renderer, real simulation). OWNER: glitter render lane (docs/GLITTER.md 1.8, 1.11).
 *
 *   glitter         one card: glue lettering and thick glue patches, a raised piece, three pours (fine gold, medium
 *                   silver, chunky red) and one blow. Params:
 *                     bg=construction|kraft|printer|cardstock|midnight|red   the card paper (default construction)
 *                     bgc=#hex          card colour
 *                     skill=0..1        the maker's skill for the pours and the blow (default 0.5)
 *                     view=render|work  render = the full render (default); work = the working view (Render view off:
 *                                       the project's lighting is WORK_LIGHTING, which switches `u_flat` on)
 *                     nopour=1          no glitter layer (glue and piece only: the byte-identity baseline)
 *                     noblow=1          pour only
 *                     w,h=mm            card size (default 105 x 70)
 *   glitter-looks   the same card on six papers (construction, kraft, midnight, printer, red, cardstock) in a grid
 *   glitter-zoo     the five flake sizes and the ten states of a slot, laid out as a hand-made deposit (no simulation):
 *                   a solid fine bed, a medium bed, a chunky bed, one stray, a drift, a seam line
 */
import type { SceneFn } from '../main';
import { createGlueLayer, createProject, createShapeLayer } from '../../model/factory';
import { createGlitterLayer, depositMeta, type GlitterAction } from '../../glitter/model';
import { workingView } from '../../engine/workingView';
import { captureFinish, captureFor } from '../../model/capture';
import { registerAsset } from '../../assets/assetStore';
import { runBlow, runPour } from '../../glitter/sim/port';
import { depositIdOf } from '../../glitter/deposit/hash';
import { whenGlitterReady } from '../../glitter/deposit/cache';
import { addLattice, emptyDeposit, encodeDeposit } from '../../glitter/deposit/format';
import type { SimScene, Pt } from '../../glitter/simPort';
import { buildSimScene } from '../../glitter/sceneInput';
import { layerMatrix } from '../../engine/Engine';
import type { PaperTypeId, Project } from '../../model/types';

const DPI = 300;
const pxOf = (mm: number): number => Math.round((mm * DPI) / 25.4);

const num = (params: URLSearchParams, k: string, d: number): number => {
  const v = params.get(k);
  return v === null ? d : parseFloat(v);
};

const BGS: Record<string, { type: PaperTypeId; color: string }> = {
  construction: { type: 'construction', color: '#2f6d3f' },
  kraft: { type: 'kraft', color: '#a67c52' },
  midnight: { type: 'cardstock', color: '#14203f' },
  printer: { type: 'printer', color: '#f6f3ec' },
  red: { type: 'construction', color: '#a2262c' },
  cardstock: { type: 'cardstock', color: '#e9e2cf' },
};

function card(params: URLSearchParams, bg: string, wMm: number, hMm: number, id: string): Project {
  const p = createProject({ styleId: params.get('style') ?? 'kindergarten' });
  p.canvas = { widthPx: pxOf(wMm), heightPx: pxOf(hMm), dpi: DPI, presetId: 'custom' };
  p.id = `scene_glitter_${id}`;
  const b = BGS[bg] ?? BGS.construction;
  p.background = { ...p.background, color: params.get('bgc') ?? b.color, imageAssetId: null, paper: { ...p.background.paper, type: b.type, tint: null } };
  p.finish = captureFinish(captureFor('clean'), false);
  p.lighting = { ...p.lighting, azimuthDeg: 125, elevationDeg: 50, softness: 0.5, ambient: 0.4, intensity: 1 };
  return p;
}

/** A hand-lettered looking set of glue strokes in card mm (a loop, a stem, a zig-zag and a wave), 2.5 mm wide. */
function lettering(x0: number, y0: number, s: number): { points: Pt[]; widthMm: number }[] {
  const arc = (cx: number, cy: number, r: number, a0 = 0, a1 = 2 * Math.PI, n = 40): Pt[] =>
    Array.from({ length: n + 1 }, (_, i) => {
      const a = a0 + ((a1 - a0) * i) / n;
      return [x0 + (cx + r * Math.cos(a)) * s, y0 + (cy + r * Math.sin(a)) * s] as Pt;
    });
  const pts = (list: [number, number][]): Pt[] => list.map(([x, y]) => [x0 + x * s, y0 + y * s] as Pt);
  const wave: Pt[] = Array.from({ length: 41 }, (_, i) => [x0 + (i / 40) * 40 * s, y0 + (24 + 3 * Math.sin((i / 40) * 12.5)) * s] as Pt);
  return [
    { points: pts([[2, 2], [2, 20]]), widthMm: 2.5 },
    { points: arc(14, 11, 7), widthMm: 2.5 },
    { points: pts([[26, 3], [36, 3], [36, 11], [26, 11], [26, 19], [36, 19]]), widthMm: 2.5 },
    { points: wave, widthMm: 2.5 },
  ];
}

const zigzag = (x0: number, y0: number, w: number, h: number, rows: number): Pt[] => {
  const out: Pt[] = [];
  for (let r = 0; r <= rows; r++) {
    const y = y0 + (h * r) / rows;
    if (r % 2 === 0) out.push([x0, y], [x0 + w, y]);
    else out.push([x0 + w, y], [x0, y]);
  }
  return out;
};

async function builtCard(params: URLSearchParams, bg: string, id: string): Promise<Project> {
  const W = num(params, 'w', 105);
  const H = num(params, 'h', 70);
  const skill = num(params, 'skill', 0.5);
  const p = card(params, bg, W, H, id);
  // a raised piece (24 x 16 mm, 0.3 mm high) low in the card: the blow catches flakes at its edge
  const px = 36;
  const py = H - 24;
  const piece = createShapeLayer(p, 'rect', '#f3ecd8');
  piece.width = pxOf(24);
  piece.height = pxOf(16);
  piece.transform = { ...piece.transform, x: pxOf(px + 12), y: pxOf(py + 8), rotation: 0 };
  piece.elevationMm = 0.3;
  p.layers.push(piece);

  const lets = lettering(6, 6, 0.95);
  const patch2 = [{ points: zigzag(62, 8, 34, 14, 4), widthMm: 4.5 }];
  const patch3 = [{ points: zigzag(70, 36, 28, 20, 3), widthMm: 6 }];
  const strokes = [...lets, ...patch2, ...patch3];
  const glue = createGlueLayer(p);
  glue.glue = 'pva';
  glue.seed = 21;
  glue.strokes = strokes.map((s) => ({ points: s.points.map(([x, y]) => [pxOf(x), pxOf(y)] as [number, number]), widthMm: s.widthMm }));
  p.layers.push(glue);

  if (params.get('nopour') === '1') return p;

  const scene: SimScene = {
    widthMm: W,
    heightMm: H,
    // (the glue as the app tells it: as it is drawn, glitter/sceneInput.ts)
    glue: buildSimScene(p, { latest: () => undefined, matrix: (l) => layerMatrix(l, null) }).glue,
    pieces: [{ order: 0, rings: [[[px, py], [px + 24, py], [px + 24, py + 16], [px, py + 16]]], stepMm: 0.3 + 0.25, paperId: 'cardstock' }],
  };
  const pours = [
    { ink: 'gold', size: 'fine' as const, amount: 2, streamMm: 10, path: [[4, 4], [46, 4], [46, 34], [4, 34]] as Pt[] },
    { ink: 'silver', size: 'medium' as const, amount: 2, streamMm: 12, path: [[60, 4], [98, 4], [98, 26], [60, 26]] as Pt[] },
    { ink: 'red', size: 'chunky' as const, amount: 2.5, streamMm: 14, path: [[66, 32], [100, 32], [100, 60], [66, 60]] as Pt[] },
  ];
  let bytes: Uint8Array | null = null;
  let inks: string[] = [];
  let stats = { held: 0, stray: 0, seam: 0, offCard: 0 };
  let seed = 11;
  const actions: GlitterAction[] = [];
  for (const po of pours) {
    const r = await runPour({ scene, deposit: bytes, inks, action: { k: 'pour', seed, ink: po.ink, size: po.size, amount: po.amount, streamMm: po.streamMm, path: po.path, skill } });
    bytes = r.bytes;
    inks = r.inks;
    stats = r.stats;
    actions.push({ k: 'pour', seed, ink: po.ink, size: po.size, amount: po.amount, streamMm: po.streamMm, path: po.path, skill });
    seed++;
  }
  if (params.get('noblow') !== '1') {
    const a = { k: 'blow' as const, seed, strength: 'normal' as const, dirDeg: 0 as const, skill };
    const r = await runBlow({ scene, deposit: bytes, inks, action: a });
    bytes = r.bytes;
    inks = r.inks;
    stats = r.stats;
    actions.push(a);
  }
  const id2 = depositIdOf(bytes!);
  const meta = depositMeta(id2, 0);
  registerAsset(meta, new Blob([bytes!.slice().buffer as ArrayBuffer], { type: meta.mime }));
  p.assets[id2] = meta;
  const g = createGlitterLayer(p);
  g.depositId = id2;
  g.inks = inks;
  g.stats = stats;
  g.actions = actions;
  g.seq = actions.length;
  p.layers.push(g);
  await whenGlitterReady();
  return p;
}

const asView = (p: Project, params: URLSearchParams): Project => (params.get('view') === 'work' ? workingView(p) : p);

export const scenes: Record<string, SceneFn> = {
  async glitter(params) {
    return asView(await builtCard(params, params.get('bg') ?? 'construction', 'one'), params);
  },

  async 'glitter-looks'(params) {
    const out: { label: string; project: Project }[] = [];
    for (const bg of ['construction', 'kraft', 'midnight', 'printer', 'red', 'cardstock']) {
      out.push({ label: `${bg}${params.get('view') === 'work' ? ', working view' : ''}`, project: asView(await builtCard(params, bg, bg), params) });
    }
    return out;
  },

  /** A hand-made deposit: beds, a stray, a drift and a seam line, one lattice per size. Nothing simulated. */
  async 'glitter-zoo'(params) {
    const W = 60;
    const H = 40;
    const p = card(params, params.get('bg') ?? 'construction', W, H, 'zoo');
    if (params.get('nodep') === '1') return asView(p, params); // the same card without the deposit (coverage gates)
    const d = emptyDeposit(W, H);
    const fill = (key: string, ink: string, pitch: number, x0: number, y0: number, x1: number, y1: number, v: number, p01 = 1) => {
      let lat = d.lattices.find((l) => l.key === key);
      if (!lat) lat = addLattice(d, key, ink, pitch);
      let s = 12345 + key.length;
      const rnd = () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) >>> 0) / 4294967296);
      for (let y = Math.floor(y0 / pitch); y < Math.min(lat.h, Math.ceil(y1 / pitch)); y++)
        for (let x = Math.floor(x0 / pitch); x < Math.min(lat.w, Math.ceil(x1 / pitch)); x++) if (rnd() < p01) lat.data[y * lat.w + x] = v;
    };
    fill('gold', 'gold', 0.2, 3, 3, 23, 17, 1); // a solid fine bed (held)
    fill('silver:medium', 'silver', 0.5, 27, 3, 43, 17, 1); // a medium bed
    fill('red:chunky', 'red', 1.0, 47, 3, 57, 17, 1); // a chunky bed
    fill('gold', 'gold', 0.2, 3, 22, 23, 24, 2, 0.5); // a seam line (caught)
    fill('gold', 'gold', 0.2, 27, 22, 43, 38, 4, 0.0008); // strays (one loose flake)
    fill('silver:medium', 'silver', 0.5, 27, 26, 33, 32, 12, 0.6); // a drift: three loose flakes per slot
    fill('green:chunky', 'green', 1.0, 47, 22, 57, 38, 4, 0.03); // chunky strays
    const bytes = encodeDeposit(d);
    const id = depositIdOf(bytes);
    const meta = depositMeta(id, 0);
    registerAsset(meta, new Blob([bytes.slice().buffer as ArrayBuffer], { type: meta.mime }));
    p.assets[id] = meta;
    const g = createGlitterLayer(p);
    g.depositId = id;
    g.inks = d.lattices.map((l) => l.key);
    p.layers.push(g);
    await whenGlitterReady();
    return asView(p, params);
  },
};

