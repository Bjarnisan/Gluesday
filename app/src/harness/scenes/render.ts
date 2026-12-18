/**
 * Renderer test scenes. OWNER: renderer agent.
 *   papers       every paper type: printed photo cut-out + solid shape + letter
 *   print-modes  every print model on the same photo (use scale=1 to see dots/grain)
 *   silhouette   plain-paper silhouettes: black on cream, black stacked on black, white on black
 *   posterize    posterized photos (construction paper / cardstock) next to the photo print
 *   edges        every cut tool, close-up (scale=1)
 *   depth        layered diorama vs flat styles
 *   lighting     light direction / elevation / softness / warmth variants
 *   finish       clean / scan / photo, table surfaces
 *   aging        aging + wrinkle + gloss variants
 *   perf         30-piece 5x7 card timing (label shows ms per frame)
 *   flat         a bare 5x7 card (bg=<hex>, finish=clean|photo|scan, style; vignette and grain 0): lightNorm / unevenness checks;
 *                piece=<mm> adds a raised plain square (elev=<mm>, pcolor=<hex>, ppaper=<paper id>) for shadow-colour checks
 * Common params: paper, tool, skill, style, print, scale.
 * Render environment params (CONTRACT v1 section 5; applied by applyCommon AFTER the scene's own finish):
 *   rig=0            delete p.lighting.rig (classic single-lamp path); applied last, so it wins
 *   preset=<id>      p.lighting = presetLighting(id) (lights, room, mood). Camera and table stay as the
 *                    scene set them (lead decision 6: presets never change camera/table): add finish=scan etc.
 *   env=<id>, grade=<n>, uneven=<n>, refl=<n>, ev=<n>   patch p.lighting.rig (created via rigFromLegacy if absent)
 *   handling=<n>, ptex=<n>                               patch p.finish (handling, paperTexture)
 *   ids=fixed        project.id 'p0', layer ids 'l0', 'l1'.., layer seeds 0, 1.. in order (bit-exact runs)
 *   sss=0            Renderer.debugFlags.noSss: sheet optics off (no transmission, diffusion, wrap, edge glow)
 */
import type { SceneFn } from '../main';
import { createImageLayer, createProject, createShapeLayer, createTextLayer } from '../../model/factory';
import { ornamentPhoto, samplePhoto, treePhoto } from '../testImages';
import { maskToPngBlob, putAsset } from '../../assets/assetStore';
import type { AssetMeta, CutToolId, EnvironmentId, GlueTypeId, ImageLayer, Layer, LookOverrides, PaperTypeId, PrintModeId, Project, SceneRig, SurfaceKind } from '../../model/types';
import { ENVIRONMENTS } from '../../model/sceneData';
import { isScenePresetId, legacyWarmth, presetLighting, rigFromLegacy } from '../../model/scene';
import { PAPER_TYPES, getPaperType } from '../../model/papers';
import { engine } from '../../engine/Engine';
import { GLKit } from '../../render/glkit';
import { Renderer } from '../../render/Renderer';
import { createGluePass } from '../../glue/gluePass';

const DPI = 300;
const mm = (v: number) => Math.round((v * DPI) / 25.4);

function smallProject(wMm: number, hMm: number, styleId = 'diorama'): Project {
  const p = createProject({ styleId });
  p.canvas = { widthPx: mm(wMm), heightPx: mm(hMm), dpi: DPI, presetId: 'custom' };
  p.id = `scene_${styleId}_${wMm}x${hMm}`;
  return p;
}

let corgiP: Promise<{ image: AssetMeta; head: AssetMeta; w: number; h: number }> | null = null;
/** Corgi sample photo + an elliptical mask around the head/chest. */
function corgi() {
  if (!corgiP) {
    corgiP = (async () => {
      const s = await samplePhoto('dog-corgi.jpg');
      if (!s) throw new Error('missing /samples/dog-corgi.jpg');
      const w = s.image.width || 1335;
      const h = s.image.height || 2000;
      const c = new OffscreenCanvas(w, h);
      const g = c.getContext('2d')!;
      g.fillStyle = '#000';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#fff';
      g.beginPath();
      g.ellipse(w * 0.44, h * 0.4, w * 0.2, h * 0.17, -0.1, 0, Math.PI * 2);
      g.fill();
      const px = g.getImageData(0, 0, w, h).data;
      const data = new Uint8Array(w * h);
      for (let i = 0; i < data.length; i++) data[i] = px[i * 4];
      const head = await putAsset(await maskToPngBlob({ width: w, height: h, data }), 'mask', 'corgi-head.png', { parentId: s.image.id });
      return { image: s.image, head, w, h };
    })();
  }
  return corgiP;
}

function setLook(l: Layer, o: LookOverrides): void {
  l.look = { cut: { ...l.look.cut, ...o.cut }, paper: { ...l.look.paper, ...o.paper }, glue: { ...l.look.glue, ...o.glue } };
}

function num(params: URLSearchParams, k: string, d: number): number {
  const v = params.get(k);
  return v === null ? d : parseFloat(v);
}

async function corgiLayer(p: Project, opts: { masked: boolean; fit: number; crop?: { x: number; y: number; w: number; h: number } }): Promise<ImageLayer> {
  const c = await corgi();
  p.assets[c.image.id] = c.image;
  p.assets[c.head.id] = c.head;
  const crop = opts.crop ?? { x: Math.round(c.w * 0.2), y: Math.round(c.h * 0.2), w: Math.round(c.w * 0.5), h: Math.round(c.h * 0.4) };
  const l = createImageLayer(p, { sourceAssetId: c.image.id, maskAssetId: opts.masked ? c.head.id : null, crop, fitFraction: opts.fit });
  l.transform = { ...l.transform, rotation: 0 };
  return l;
}

const PRINTS: { mode: PrintModeId; paper: PaperTypeId }[] = [
  { mode: 'photo', paper: 'glossy-photo' },
  { mode: 'inkjet', paper: 'printer' },
  { mode: 'halftone', paper: 'magazine' },
  { mode: 'newsprint', paper: 'newspaper' },
  { mode: 'photocopy', paper: 'printer' },
  { mode: 'riso', paper: 'printer' },
  { mode: 'posterize', paper: 'construction' },
  { mode: 'none', paper: 'cardstock' },
];

const TOOLS: CutToolId[] = ['scissors', 'knife', 'torn', 'burned', 'folded', 'pinking', 'deckle', 'laser'];

function flatLight(p: Project): void {
  p.finish = { mode: 'clean', vignette: 0, grain: 0, showSurface: false };
}

/** A layered card used by depth / lighting / finish / perf. */
async function layeredCard(styleId: string, opts: { extraPieces?: number } = {}): Promise<Project> {
  const p = createProject({ styleId });
  p.id = `scene_layered_${styleId}`;
  const W = p.canvas.widthPx;
  const H = p.canvas.heightPx;
  const tree = await treePhoto();
  p.assets[tree.image.id] = tree.image;
  p.assets[tree.mask.id] = tree.mask;
  const orn = await ornamentPhoto();
  p.assets[orn.image.id] = orn.image;
  p.assets[orn.mask.id] = orn.mask;
  // back row: hills (big circles) and small trees
  const hill = createShapeLayer(p, 'circle', '#e9eef2');
  hill.width = Math.round(W * 1.6);
  hill.height = Math.round(W * 0.9);
  hill.transform = { ...hill.transform, x: W * 0.35, y: H * 1.0, rotation: 0 };
  hill.elevationMm = 0.3;
  p.layers.push(hill);
  for (let i = 0; i < 3; i++) {
    const t = createImageLayer(p, { sourceAssetId: tree.image.id, maskAssetId: tree.mask.id, crop: { x: 0, y: 0, w: 900, h: 900 }, fitFraction: 0.32 });
    t.transform = { ...t.transform, x: W * (0.2 + 0.3 * i), y: H * 0.5, rotation: (i - 1) * 0.05 };
    t.seed = 100 + i;
    p.layers.push(t);
  }
  const star = createShapeLayer(p, 'star', '#e8b23a');
  star.transform = { ...star.transform, x: W * 0.78, y: H * 0.16, scale: 0.55, rotation: 0.15 };
  p.layers.push(star);
  const big = createImageLayer(p, { sourceAssetId: tree.image.id, maskAssetId: tree.mask.id, crop: { x: 0, y: 0, w: 900, h: 900 }, fitFraction: 0.62 });
  big.transform = { ...big.transform, x: W * 0.42, y: H * 0.6, rotation: -0.03 };
  p.layers.push(big);
  const o = createImageLayer(p, { sourceAssetId: orn.image.id, maskAssetId: orn.mask.id, crop: { x: 0, y: 0, w: 900, h: 900 }, fitFraction: 0.28 });
  o.transform = { ...o.transform, x: W * 0.72, y: H * 0.62, rotation: 0.2 };
  p.layers.push(o);
  const extra = opts.extraPieces ?? 0;
  for (let i = 0; i < extra; i++) {
    const s = createShapeLayer(p, i % 2 ? 'star' : 'circle', ['#b3202a', '#e8b23a', '#f4efe2'][i % 3]);
    s.width = s.height = Math.round(W * 0.06);
    s.transform = { ...s.transform, x: W * (0.1 + 0.8 * ((i * 37) % 17) / 17), y: H * (0.08 + 0.3 * ((i * 53) % 11) / 11), rotation: i * 0.4 };
    s.elevationMm = 0.5;
    p.layers.push(s);
  }
  const txt = createTextLayer(p, 'MERRY XMAS');
  txt.transform = { ...txt.transform, y: H * 0.88, rotation: 0 };
  p.layers.push(txt);
  return p;
}

function applyCommon(p: Project, params: URLSearchParams): Project {
  const tool = params.get('tool') as CutToolId | null;
  const skill = params.get('skill');
  const paper = params.get('paper') as PaperTypeId | null;
  const print = params.get('print') as PrintModeId | null;
  const glue = params.get('glue') as GlueTypeId | null;
  const wrinkle = params.get('wrinkle');
  const aging = params.get('aging');
  for (const l of p.layers) {
    if (glue) setLook(l, { glue: { type: glue } });
    if (wrinkle) setLook(l, { paper: { wrinkle: parseFloat(wrinkle) } });
    if (aging) setLook(l, { paper: { aging: parseFloat(aging) } });
    if (tool) setLook(l, { cut: { tool } });
    if (skill) setLook(l, { cut: { skill: parseFloat(skill) } });
    if (paper) setLook(l, { paper: { type: paper } });
    if (print) setLook(l, { paper: { printMode: print } });
  }
  const finish = params.get('finish') as Project['finish']['mode'] | null;
  if (finish) p.finish = { ...p.finish, mode: finish };
  if (params.get('surface')) p.finish = { ...p.finish, showSurface: params.get('surface') !== 'none' };
  if (params.get('surface') && params.get('surface') !== 'none') p.background = { ...p.background, surface: params.get('surface') as SurfaceKind };
  applySceneParams(p, params);
  return p;
}

/** A finite number param, or null when absent / not a number. */
function numParam(params: URLSearchParams, k: string): number | null {
  const v = params.get(k);
  if (v === null || v === '') return null;
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : null;
}

/** Render environment + paper look + determinism params (CONTRACT v1 section 5). */
function applySceneParams(p: Project, params: URLSearchParams): void {
  const preset = params.get('preset');
  if (preset) {
    if (isScenePresetId(preset)) p.lighting = presetLighting(preset);
    else console.warn(`harness: unknown preset "${preset}" ignored`);
  }
  const patch: Partial<SceneRig> = {};
  const env = params.get('env');
  if (env) {
    if (ENVIRONMENTS.some((e) => e.id === env)) patch.environmentId = env as EnvironmentId;
    else console.warn(`harness: unknown env "${env}" ignored`);
  }
  const grade = numParam(params, 'grade');
  if (grade !== null) patch.grade = grade;
  const uneven = numParam(params, 'uneven');
  if (uneven !== null) patch.unevenness = uneven;
  const refl = numParam(params, 'refl');
  if (refl !== null) patch.reflection = refl;
  const ev = numParam(params, 'ev');
  if (ev !== null) patch.exposureEv = ev;
  if (Object.keys(patch).length) {
    // new objects throughout: a style's rig may be shared by reference between projects
    const rig: SceneRig = { ...(p.lighting.rig ?? rigFromLegacy(p.lighting)), ...patch };
    p.lighting = { ...p.lighting, rig, warmth: legacyWarmth(rig) };
  }
  if (params.get('rig') === '0' && p.lighting.rig) {
    const { rig: _rig, ...classic } = p.lighting;
    p.lighting = classic;
  }
  const handling = numParam(params, 'handling');
  if (handling !== null) p.finish = { ...p.finish, handling };
  const ptex = numParam(params, 'ptex');
  if (ptex !== null) p.finish = { ...p.finish, paperTexture: ptex };
  Renderer.debugFlags.noSss = params.get('sss') === '0';
  if (params.get('ids') === 'fixed') {
    p.id = 'p0';
    p.layers.forEach((l, i) => {
      l.id = `l${i}`;
      l.seed = i;
    });
  }
}

export const scenes: Record<string, SceneFn> = {
  async papers(params) {
    const out: { label: string; project: Project }[] = [];
    const only = params.get('only');
    for (const pt of PAPER_TYPES) {
      if (only && !only.split(',').includes(pt.id)) continue;
      const p = smallProject(52, 64, 'cartoon');
      p.id = `scene_paper_${pt.id}`;
      p.background = { ...p.background, color: params.get('bg') ?? '#33415c', paper: { ...p.background.paper, type: 'cardstock', tint: null } };
      p.lighting = { ...p.lighting, azimuthDeg: 125, elevationDeg: 45, softness: 0.5, ambient: 0.4, intensity: 1 };
      p.finish = { mode: 'clean', vignette: 0, grain: 0, showSurface: false };
      const img = await corgiLayer(p, { masked: true, fit: 0.95 });
      img.transform = { ...img.transform, x: p.canvas.widthPx * 0.5, y: p.canvas.heightPx * 0.4 };
      img.elevationMm = 0.3;
      setLook(img, { cut: { tool: 'scissors', skill: 0.6, marginMm: 1.5, marginFill: 'source' }, paper: { type: pt.id, printMode: 'auto', wrinkle: num(params, 'wrinkle', 0.15), aging: num(params, 'aging', 0) }, glue: { type: 'glue-stick', amount: 0.6, mess: 0.2, lift: 0.2 } });
      p.layers.push(img);
      const star = createShapeLayer(p, 'star', pt.dyedThrough || pt.metallic || pt.sparkle ? pt.baseColor : '#c8302c');
      star.width = star.height = mm(22);
      star.transform = { ...star.transform, x: p.canvas.widthPx * 0.28, y: p.canvas.heightPx * 0.8, rotation: 0.2 };
      setLook(star, { cut: { tool: 'scissors', skill: 0.6, marginMm: 0 }, paper: { type: pt.id, printMode: 'auto', wrinkle: num(params, 'wrinkle', 0.15) }, glue: { type: 'glue-stick', amount: 0.6, mess: 0.1, lift: 0.3 } });
      p.layers.push(star);
      const t = createTextLayer(p, 'A');
      t.sizeMm = 18;
      t.colorMode = 'single';
      t.palette = [pt.dyedThrough ? pt.baseColor : '#1f6b3a'];
      t.backing = 'none';
      t.transform = { ...t.transform, x: p.canvas.widthPx * 0.72, y: p.canvas.heightPx * 0.8, rotation: -0.1 };
      setLook(t, { cut: { tool: 'scissors', skill: 0.6, marginMm: 0 }, paper: { type: pt.id, printMode: 'auto' }, glue: { type: 'glue-stick', amount: 0.6, mess: 0.1, lift: 0.1 } });
      p.layers.push(t);
      out.push({ label: pt.name, project: applyCommon(p, params) });
    }
    return out;
  },

  async 'print-modes'(params) {
    const out: { label: string; project: Project }[] = [];
    const c = await corgi();
    const size = num(params, 'size', 34);
    for (const pr of PRINTS) {
      const p = smallProject(size, size, 'cartoon');
      p.id = `scene_print_${pr.mode}`;
      p.background = { ...p.background, color: '#2c3440' };
      p.finish = { mode: 'clean', vignette: 0, grain: 0, showSurface: false };
      p.lighting = { ...p.lighting, azimuthDeg: 125, elevationDeg: 55, softness: 0.5, ambient: 0.45 };
      const crop = { x: Math.round(c.w * 0.3), y: Math.round(c.h * 0.25), w: Math.round(c.w * 0.32), h: Math.round(c.w * 0.32) };
      const img = await corgiLayer(p, { masked: false, fit: 0.85, crop });
      img.transform = { ...img.transform, x: p.canvas.widthPx / 2, y: p.canvas.heightPx / 2, rotation: 0.03 };
      setLook(img, { cut: { tool: 'knife', skill: 0.9, marginMm: 0, roughness: 0 }, paper: { type: pr.paper, printMode: pr.mode, halftoneLpi: num(params, 'lpi', 65), wrinkle: 0, aging: 0 }, glue: { type: 'glue-stick', amount: 0.5, mess: 0, lift: 0 } });
      p.layers.push(img);
      out.push({ label: `${pr.mode} on ${getPaperType(pr.paper).name}`, project: applyCommon(p, params) });
    }
    return out;
  },

  /**
   * Silhouette print (Scherenschnitt): plain paper cut to the subject's outline. Black on cream,
   * black stacked on black (the cut lips must keep overlapping pieces readable), white on black.
   */
  async silhouette(params) {
    const out: { label: string; project: Project }[] = [];
    const variants: [string, string, string, number][] = [
      ['black on cream', '#141312', '#efe6d2', 0],
      ['black on black, stacked', '#141312', '#1b1a19', 1],
      ['white on black', '#f4f1ea', '#161616', 0],
      ['red on green, stacked', '#b3202a', '#1f4a33', 1],
    ];
    const tree = await treePhoto();
    const orn = await ornamentPhoto();
    for (const [label, paperCol, cardCol, stacked] of variants) {
      const p = smallProject(num(params, 'size', 60), num(params, 'size', 60), 'silhouette');
      p.id = `scene_silhouette_${label}`;
      p.background = { ...p.background, color: cardCol, paper: { ...p.background.paper, type: 'cardstock', tint: null } };
      p.finish = { mode: 'clean', vignette: 0, grain: 0, showSurface: false };
      const n = stacked ? 3 : 1;
      for (let i = 0; i < n; i++) {
        const src = i % 2 ? orn : tree;
        p.assets[src.image.id] = src.image;
        p.assets[src.mask.id] = src.mask;
        const img = createImageLayer(p, { sourceAssetId: src.image.id, maskAssetId: src.mask.id, crop: { x: 0, y: 0, w: 900, h: 900 }, fitFraction: stacked ? 0.6 : 0.85 });
        img.transform = { ...img.transform, x: p.canvas.widthPx * (stacked ? 0.36 + 0.14 * i : 0.5), y: p.canvas.heightPx * (stacked ? 0.42 + 0.08 * i : 0.45), rotation: stacked ? (i - 1) * 0.25 : 0 };
        img.elevationMm = 0.2 + 0.3 * i;
        img.seed = 7 + i;
        setLook(img, { cut: { tool: 'knife', skill: 0.9, marginMm: 0, roughness: 0.1 }, paper: { type: 'construction', tint: paperCol, printMode: 'silhouette', wrinkle: 0.03, aging: 0 }, glue: { type: 'glue-stick', amount: 0.5, mess: 0, lift: 0.15 } });
        p.layers.push(img);
      }
      out.push({ label, project: applyCommon(p, params) });
    }
    return out;
  },

  /**
   * Posterize print (construction-paper cartoon): the same photos posterized, on construction
   * paper and on cardstock, plus the original photo print for comparison.
   */
  async posterize(params) {
    const out: { label: string; project: Project }[] = [];
    const c = await corgi();
    const tree = await treePhoto();
    const orn = await ornamentPhoto();
    const subjects: [string, AssetMeta, AssetMeta | null, { x: number; y: number; w: number; h: number }][] = [
      ['corgi', c.image, null, { x: Math.round(c.w * 0.22), y: Math.round(c.h * 0.18), w: Math.round(c.w * 0.5), h: Math.round(c.w * 0.5) }],
      ['ornament', orn.image, orn.mask, { x: 0, y: 0, w: 900, h: 900 }],
      ['tree', tree.image, tree.mask, { x: 0, y: 0, w: 900, h: 900 }],
    ];
    const modes: [string, PrintModeId, PaperTypeId][] = [
      ['posterize, construction', 'posterize', 'construction'],
      ['posterize, cardstock', 'posterize', 'cardstock'],
      ['photo print', 'photo', 'glossy-photo'],
    ];
    for (const [sname, image, mask, crop] of subjects) {
      for (const [mlabel, mode, paper] of modes) {
        const size = num(params, 'size', 46);
        const p = smallProject(size, size, 'cartoon');
        p.id = `scene_posterize_${sname}_${mode}_${paper}`;
        p.background = { ...p.background, color: '#e9e3d6' };
        p.finish = { mode: 'clean', vignette: 0, grain: 0, showSurface: false };
        p.assets[image.id] = image;
        if (mask) p.assets[mask.id] = mask;
        const img = createImageLayer(p, { sourceAssetId: image.id, maskAssetId: mask ? mask.id : null, crop, fitFraction: 0.86 });
        img.transform = { ...img.transform, x: p.canvas.widthPx / 2, y: p.canvas.heightPx / 2, rotation: 0.02 };
        setLook(img, { cut: { tool: 'scissors', skill: 0.8, marginMm: 0, roughness: 0.1 }, paper: { type: paper, printMode: mode, halftoneLpi: num(params, 'lpi', 85), wrinkle: 0.03, aging: 0 }, glue: { type: 'glue-stick', amount: 0.5, mess: 0, lift: 0.1 } });
        p.layers.push(img);
        out.push({ label: `${sname}: ${mlabel}`, project: applyCommon(p, params) });
      }
    }
    return out;
  },

  async edges(params) {
    const out: { label: string; project: Project }[] = [];
    const tools = params.get('tools') ? (params.get('tools')!.split(',') as CutToolId[]) : TOOLS;
    const paper = (params.get('paper') as PaperTypeId) ?? 'printer';
    const size = num(params, 'size', 36);
    for (const tool of tools) {
      const p = smallProject(size, size, 'cartoon');
      p.id = `scene_edge_${tool}`;
      p.background = { ...p.background, color: params.get('bg') ?? '#24423a', paper: { ...p.background.paper, type: 'construction' } };
      p.finish = { mode: 'clean', vignette: 0, grain: 0, showSurface: false };
      p.lighting = { ...p.lighting, azimuthDeg: 125, elevationDeg: 50, softness: 0.5, ambient: 0.4 };
      const img = await corgiLayer(p, { masked: true, fit: num(params, 'fit', 1.15) });
      img.transform = { ...img.transform, x: p.canvas.widthPx * 0.5, y: p.canvas.heightPx * 0.62 };
      img.elevationMm = 0.2;
      setLook(img, { cut: { tool, skill: num(params, 'skill', 0.5), marginMm: num(params, 'margin', 2), marginFill: 'source', roughness: num(params, 'rough', 0.2) }, paper: { type: paper, printMode: 'auto', wrinkle: 0.05, aging: 0 }, glue: { type: 'glue-stick', amount: 0.5, mess: 0, lift: num(params, 'lift', 0.2) } });
      p.layers.push(img);
      out.push({ label: `${tool} (skill ${num(params, 'skill', 0.5)})`, project: applyCommon(p, params) });
    }
    return out;
  },

  async depth(params) {
    const styles = (params.get('styles') ?? 'diorama,cartoon,kindergarten,scrapbook').split(',');
    const out: { label: string; project: Project }[] = [];
    for (const s of styles) out.push({ label: s, project: applyCommon(await layeredCard(s), params) });
    return out;
  },

  async lighting(params) {
    const variants: [string, Partial<Project['lighting']>][] = [
      ['default', {}],
      ['low sun from left (az 200, el 20)', { azimuthDeg: 200, elevationDeg: 20, softness: 0.3 }],
      ['overhead soft (el 80, soft 0.9)', { elevationDeg: 80, softness: 0.9 }],
      ['hard (soft 0.05)', { softness: 0.05 }],
      ['warm candle (warmth 1)', { warmth: 1, intensity: 1.1, ambient: 0.25 }],
      ['cool daylight (warmth -1)', { warmth: -1 }],
    ];
    const out: { label: string; project: Project }[] = [];
    for (const [label, l] of variants) {
      const p = await layeredCard(params.get('style') ?? 'diorama');
      p.lighting = { ...p.lighting, ...l };
      flatLight(p);
      out.push({ label, project: applyCommon(p, params) });
    }
    return out;
  },

  async finish(params) {
    const variants: [string, Partial<Project['finish']>, SurfaceKind | null][] = [
      ['clean', { mode: 'clean', vignette: 0, grain: 0, showSurface: false }, null],
      ['scan', { mode: 'scan', vignette: 0.1, grain: 0.3, showSurface: false }, null],
      ['photo', { mode: 'photo', vignette: 0.35, grain: 0.2, showSurface: false }, null],
      ['photo on wood', { mode: 'photo', vignette: 0.35, grain: 0.2, showSurface: true }, 'wood'],
      ['photo on cutting mat', { mode: 'photo', vignette: 0.3, grain: 0.2, showSurface: true }, 'cutting-mat'],
      ['photo on linen', { mode: 'photo', vignette: 0.3, grain: 0.2, showSurface: true }, 'linen'],
      ['photo on kraft', { mode: 'photo', vignette: 0.3, grain: 0.2, showSurface: true }, 'kraft-desk'],
      ['photo on felt', { mode: 'photo', vignette: 0.3, grain: 0.2, showSurface: true }, 'felt'],
    ];
    const only = params.get('only');
    const out: { label: string; project: Project }[] = [];
    for (const [label, f, surf] of variants) {
      if (only && !label.includes(only)) continue;
      const p = await layeredCard(params.get('style') ?? 'diorama');
      p.finish = { ...p.finish, ...f };
      if (surf) p.background = { ...p.background, surface: surf, edge: (params.get('edge') as CutToolId) ?? p.background.edge };
      applySceneParams(p, params);
      out.push({ label, project: p });
    }
    return out;
  },

  async aging(params) {
    const out: { label: string; project: Project }[] = [];
    const vars: [string, number, number][] = [['new', 0, 0], ['aged 0.5', 0.5, 0.1], ['aged 1', 1, 0.2], ['crumpled 0.6', 0, 0.6], ['crumpled 1', 0.2, 1]];
    for (const [label, aging, wrinkle] of vars) {
      const p = smallProject(50, 50, 'cartoon');
      p.id = `scene_aging_${label}`;
      p.background = { ...p.background, color: '#3a3f47' };
      p.finish = { mode: 'clean', vignette: 0, grain: 0, showSurface: false };
      const img = await corgiLayer(p, { masked: false, fit: 0.8 });
      img.transform = { ...img.transform, x: p.canvas.widthPx / 2, y: p.canvas.heightPx / 2 };
      setLook(img, { cut: { tool: 'torn', skill: 0.6, marginMm: 0 }, paper: { type: (params.get('paper') as PaperTypeId) ?? 'printer', printMode: 'auto', aging, wrinkle }, glue: { type: 'glue-stick', amount: 0.5, mess: 0, lift: 0.1 } });
      p.layers.push(img);
      applySceneParams(p, params);
      out.push({ label, project: p });
    }
    return out;
  },

  /** A bare 5x7 card (no pieces): the flat-white checks of the light rig (lightNorm, unevenness). */
  async flat(params) {
    const p = smallProject(num(params, 'w', 127), num(params, 'h', 178), params.get('style') ?? 'cartoon');
    p.id = 'scene_flat';
    p.background = { ...p.background, color: params.get('bg') ?? '#e0e0e0', paper: { ...p.background.paper, type: 'cardstock', tint: null } };
    p.finish = { ...p.finish, mode: (params.get('finish') as Project['finish']['mode']) ?? 'clean', vignette: 0, grain: 0, showSurface: false };
    // piece=<mm>: one raised square (elev=<mm>, default 6) of plain cardstock at the centre: shadow colour checks
    const pieceMm = num(params, 'piece', 0);
    if (pieceMm > 0) {
      const sq = createShapeLayer(p, 'rect', params.get('pcolor') ?? '#d8d8d8');
      sq.width = sq.height = mm(pieceMm);
      sq.transform = { ...sq.transform, x: p.canvas.widthPx / 2, y: p.canvas.heightPx / 2, rotation: 0, scale: 1 };
      sq.elevationMm = num(params, 'elev', 6);
      setLook(sq, { cut: { tool: 'knife', skill: 1, marginMm: 0, roughness: 0 }, paper: { type: (params.get('ppaper') ?? 'cardstock') as PaperTypeId, printMode: 'auto', wrinkle: 0, aging: 0 }, glue: { type: 'foam-pads', amount: 0.5, mess: 0, lift: 0 } });
      p.layers.push(sq);
    }
    applySceneParams(p, params);
    return [{ label: 'flat card', project: p }];
  },

  async perf(params) {
    const p = await layeredCard(params.get('style') ?? 'diorama', { extraPieces: 14 });
    applySceneParams(p, params);
    engine.setProject(p);
    await engine.whenIdle();
    const input = engine.renderInput(p);
    const pieces = input.layers.reduce((n, l) => n + (l.built?.pieces.length ?? 0), 0);
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: true })!;
    const kit = new GLKit(gl);
    const r = new Renderer(kit, createGluePass(kit));
    const sync = (tex: WebGLTexture) => {
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      const px = new Uint8Array(4);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteFramebuffer(fb);
    };
    const scale = num(params, 'pscale', 1);
    let t0 = performance.now();
    sync(r.render(input, scale).texture);
    const first = performance.now() - t0;
    const times: number[] = [];
    for (let i = 0; i < 12; i++) {
      r.invalidate();
      t0 = performance.now();
      sync(r.render(input, scale).texture);
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    const med = times[times.length >> 1];
    const label = `${pieces} pieces @ scale ${scale}: first ${first.toFixed(0)} ms (upload+compile), median ${med.toFixed(1)} ms, min ${times[0].toFixed(1)} ms`;
    console.log('PERF ' + label);
    (window as unknown as { __perf?: string }).__perf = label;
    r.dispose();
    return [{ label, project: p }];
  },

  /**
   * Tiled export check: renders the layered card big enough to be tiled (escale, default 2.4) and
   * shows 1:1 crops centred on the tile seams (vertical, horizontal, corner). Seams must be invisible.
   * Params: style, finish (default photo), escale, crop (px, default 360).
   */
  async tiles(params) {
    const p = await layeredCard(params.get('style') ?? 'diorama');
    p.finish = { ...p.finish, mode: (params.get('finish') as Project['finish']['mode']) ?? 'photo', vignette: 0.35, grain: 0.2 };
    applyCommon(p, params);
    engine.setProject(p);
    await engine.whenIdle();
    const input = engine.renderInput(p);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 16;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: true })!;
    const kit = new GLKit(gl);
    const r = new Renderer(kit, createGluePass(kit));
    const es = num(params, 'escale', 2.4);
    const t0 = performance.now();
    const px = r.renderToPixels(input, es);
    const ms = performance.now() - t0;
    r.dispose();
    // same tiling arithmetic as Renderer.renderToPixels
    const sx = es;
    const apron = Math.min(256, Math.ceil(3.5 * (p.canvas.dpi / 25.4) * sx) + 8);
    const tile = Math.min(4096, Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE) as number, 8192)) - 2 * apron;
    const tiled = px.width * px.height > 4096 * 4096 || px.width > 4096 || px.height > 4096;
    const c = num(params, 'crop', 360);
    const stage = document.getElementById('stage')!;
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:10px;padding:10px;color:#fff;font:13px sans-serif;flex-wrap:wrap';
    stage.appendChild(row);
    const spots: [string, number, number][] = [
      ['vertical seam', tile, Math.min(px.height - c, Math.round(px.height * 0.55))],
      ['horizontal seam', Math.round(px.width * 0.4), tile],
      ['corner', tile, tile],
    ];
    for (const [label, cx, cy] of spots) {
      if (!tiled || cx >= px.width || cy >= px.height) continue;
      const x0 = Math.max(0, Math.min(px.width - c, cx - c / 2));
      const y0 = Math.max(0, Math.min(px.height - c, cy - c / 2));
      const cv = document.createElement('canvas');
      cv.width = cv.height = c;
      const g = cv.getContext('2d')!;
      const im = g.createImageData(c, c);
      for (let y = 0; y < c; y++) {
        const sy = y0 + y; // rows are top-down (same as Engine.exportPng)
        im.data.set(px.data.subarray((sy * px.width + x0) * 4, (sy * px.width + x0 + c) * 4), y * c * 4);
      }
      g.putImageData(im, 0, 0);
      const fig = document.createElement('figure');
      fig.style.margin = '0';
      fig.appendChild(cv);
      const cap = document.createElement('figcaption');
      cap.textContent = `${label} @ (${cx}, ${cy})`;
      fig.appendChild(cap);
      row.appendChild(fig);
    }
    const label = `TILES ${px.width}x${px.height} tiled=${tiled} tile=${tile} apron=${apron} in ${ms.toFixed(0)} ms`;
    console.log(label);
    const cap = document.createElement('div');
    cap.style.cssText = 'color:#fff;font:13px sans-serif;padding:0 10px';
    cap.textContent = label;
    stage.appendChild(cap);
    return [];
  },
};
