/**
 * Renderer test scenes. OWNER: renderer agent.
 *   papers       every paper type: printed photo cut-out + solid shape + letter
 *   print-modes  every print model on the same photo (use scale=1 to see dots/grain)
 *   silhouette   plain-paper silhouettes: black on cream, black stacked on black, white on black
 *   posterize    posterized photos (construction paper / cardstock) next to the photo print
 *   edges        every cut tool, close-up (scale=1)
 *   depth        layered diorama vs flat styles
 *   lighting     light direction / elevation / softness / warmth variants
 *   finish       clean / scan / photo, table surfaces (capture=legacy: capture-less files, the gate P set)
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
 *   handling=<n>, ptex=<n>, eao=<n>, efib=<n>            patch p.finish (handling, paperTexture, edgeOcclusion = the Edge shadow, edgeFibres = the Edge fibres)
 *   ids=fixed        project.id 'p0', layer ids 'l0', 'l1'.., layer seeds 0, 1.. in order. Without it every
 *                    scene is still deterministic (harness/determinism.ts); harness main applies ids=fixed
 *                    to every scene too
 *   sss=0            Renderer.debugFlags.noSss: sheet optics off (no transmission, diffusion, wrap, edge glow)
 * Capture params (CAPTURE CONTRACT, brief section 6; any harness scene):
 *   tile=<px>        force the export tile size (Renderer.debugFlags.maxTile): seam checks against the default
 *   export=<k>       `tiles` scene: render through renderToPixels at that scale (alias of escale)
 *   capmask=1       the gate P masks instead of the picture: r highlight (acc > 1), g scanner depth > 0.25 mm,
 *                    b frame radius > 0.85
 *   stack=box        Engine.debugFlags.boxStacking: the pre-R2 layer stacking by bounding boxes (A/B vs old images)
 *   capture-edit     scene: capture-only edits on a cached scene; label = draw counters + capture-only ms
 *                    (mode=camera|clean|scanner, dof, glow, style, pscale, n, bed=1, lid=open|closed)
 */
import type { SceneFn } from '../main';
import { createImageLayer, createProject, createShapeLayer, createTextLayer } from '../../model/factory';
import { ornamentPhoto, samplePhoto, treePhoto } from '../testImages';
import { maskToPngBlob, putAsset } from '../../assets/assetStore';
import type {
  AssetMeta, CameraBody, CaptureMode, CaptureSettings, CutToolId, EnvironmentId, FillLight, FilmStock, GlueTypeId, ImageLayer, Layer, LookOverrides,
  PaperTypeId, PrintModeId, Project, ScannerCapture, SceneRig, SurfaceKind,
} from '../../model/types';
import { CAPTURE_MODES } from '../../model/types';
import {
  CAMERA_BODY_PRESETS, DEFAULT_CAPTURE, FILM_STOCK_PRESETS, captureFromLegacy, normalizeCapture, resolveCapture, whiteBalancePatch, withCapture,
  type WhiteBalanceChoice,
} from '../../model/capture';
import { ENVIRONMENTS } from '../../model/sceneData';
import { isScenePresetId, legacyWarmth, presetLighting, rigFromLegacy } from '../../model/scene';
import { PAPER_TYPES, getPaperType } from '../../model/papers';
import { Engine, engine } from '../../engine/Engine';
import { GLKit } from '../../render/glkit';
import { Renderer } from '../../render/Renderer';
import { SHIPPED_FEATURES, exportSize, renderedCapture } from '../../render/capture/caps';
import type { CaptureFeature } from '../../model/capture';
import { createGluePass } from '../../glue/gluePass';

const DPI = 300;
const mm = (v: number) => Math.round((v * DPI) / 25.4);

// tile=<px>: every harness scene's exports use that tile size (harness main imports the scene modules eagerly);
// capmask=1: the gate P masks (Renderer.debugFlags)
if (typeof location !== 'undefined' && typeof location.search === 'string') {
  const q = new URLSearchParams(location.search);
  const t = parseInt(q.get('tile') ?? '', 10);
  if (t > 0) Renderer.debugFlags.maxTile = t;
  Renderer.debugFlags.captureMask = q.get('capmask') === '1';
  // stack=box: the pre-R2 layer stacking (world bounding boxes), for A/B renders against older images
  Engine.debugFlags.boxStacking = q.get('stack') === 'box';
}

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

/** [A10] Every mode / sub-type look of phases A-C (`capture` scene); the scene keeps those this build ships. */
const SHIPPED_LOOKS = [
  'clean', 'camera.dslr', 'camera.compact', 'phone',
  'film.colour', 'film.tungsten', 'film.bw', 'film.highspeed', 'film.disposable', 'film.instant',
  'scanner.colour', 'scanner.photocopy-bw', 'scanner.photocopy-colour',
];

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
  if (finish) {
    // [A10] legacy finish=photo|scan|clean: a file with a capture block gets captureFromLegacy (a capture-less one
    // resolves the same way through resolveCapture)
    const f = { ...p.finish, mode: finish };
    p.finish = f.capture ? withCapture(f, captureFromLegacy(f)) : f;
  }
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

/**
 * A capture look by name: '<mode>' or '<mode>.<sub-type>' (film stock / camera body / scanner kind, with that
 * chip's preset, as the UI applies it). Starts from the project's current capture (seed, white balance kept).
 */
function captureLook(cur: CaptureSettings, look: string): CaptureSettings {
  const [mode, sub] = look.split('.') as [CaptureMode, string | undefined];
  if (!CAPTURE_MODES.includes(mode)) {
    console.warn(`harness: unknown capture "${look}" ignored`);
    return cur;
  }
  let c: CaptureSettings = { ...cur, mode };
  if (mode === 'film' && sub) c = { ...c, film: { ...c.film, ...FILM_STOCK_PRESETS[sub as FilmStock], stock: sub as FilmStock } };
  if (mode === 'camera' && sub) c = { ...c, camera: { ...c.camera, ...CAMERA_BODY_PRESETS[sub as CameraBody], body: sub as CameraBody } };
  if (mode === 'scanner' && sub) {
    // [A10] 'photocopy-bw' / 'photocopy-colour': the copier chip too
    const [kind, copier] = sub.split('-') as [ScannerCapture['kind'], ScannerCapture['copier'] | undefined];
    c = { ...c, scanner: { ...c.scanner, kind, ...(copier ? { copier } : {}) } };
  }
  return normalizeCapture(c, DEFAULT_CAPTURE);
}

/**
 * Capture params (any scene; applied after the scene's own finish):
 *   capture=<mode>[.<sub>]   the capture look (not 'legacy': the finish scene's own switch)
 *   c.<block>.<field>=<v>    one capture field (number, true / false, or text), e.g. c.film.grain=1
 *   wb=mood|device|manual    the Mood white-balance choice (capture.whiteBalance + rig.autoWhiteBalance)
 *   cseed=<n>                capture.seed
 */
function applyCaptureParams(p: Project, params: URLSearchParams): void {
  const look = params.get('capture');
  const fields = [...params.keys()].filter((k) => k.startsWith('c.'));
  const wb = params.get('wb') as WhiteBalanceChoice | null;
  const cseed = numParam(params, 'cseed');
  const framing = params.get('framing');
  if ((!look || look === 'legacy') && !fields.length && !wb && cseed === null && !framing) return;
  let c = resolveCapture(p.finish);
  if (look && look !== 'legacy') c = captureLook(c, look);
  if (framing) {
    // [A10] framing=card|frame: the active mode's framing (VHS, CRT, 90s art; phase A modes always frame the card)
    const b = (c as unknown as Record<string, unknown>)[c.mode];
    if (b && typeof b === 'object' && 'framing' in b) c = normalizeCapture({ ...c, [c.mode]: { ...(b as object), framing } }, DEFAULT_CAPTURE);
    else console.warn(`harness: framing= has no effect on capture mode "${c.mode}"`);
  }
  for (const k of fields) {
    const [, block, field] = k.split('.');
    const raw = params.get(k)!;
    const b = (c as unknown as Record<string, unknown>)[block];
    // (a text field stays text: film format '120')
    const cur = b && typeof b === 'object' && field ? (b as Record<string, unknown>)[field] : undefined;
    const v: unknown = typeof cur === 'string' ? raw : raw === 'true' ? true : raw === 'false' ? false : raw !== '' && Number.isFinite(Number(raw)) ? Number(raw) : raw;
    if (b && typeof b === 'object' && field) c = normalizeCapture({ ...c, [block]: { ...(b as object), [field]: v } }, DEFAULT_CAPTURE);
    else console.warn(`harness: unknown capture field "${k}" ignored`);
  }
  if (cseed !== null) c = { ...c, seed: cseed };
  if (wb) {
    const w = whiteBalancePatch(wb);
    c = { ...c, whiteBalance: w.captureWhiteBalance };
    const r0 = p.lighting.rig;
    if (r0) p.lighting = { ...p.lighting, rig: { ...r0, autoWhiteBalance: w.autoWhiteBalance } };
  }
  p.finish = withCapture(p.finish, c);
}

/** Render environment + paper look + determinism params (CONTRACT v1 section 5). */
export function applySceneParams(p: Project, params: URLSearchParams): void {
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
  // kelvin=<K>: every rig light at K (key + fills). With env=plain the ambient dome is NOT at K (light.ts: the sky
  // complement of the key, ~10 000 K for a 3200 K key): add amb=0 for a one-colour room (no ambient light at all)
  const kelvin = numParam(params, 'kelvin');
  if (kelvin !== null) {
    const r0 = p.lighting.rig ?? rigFromLegacy(p.lighting);
    const rig: SceneRig = { ...r0, key: { ...r0.key, kelvin }, fills: r0.fills.map((f) => ({ ...f, kelvin })) };
    p.lighting = { ...p.lighting, rig };
  }
  const amb = numParam(params, 'amb');
  if (amb !== null) p.lighting = { ...p.lighting, ambient: amb };
  // fill4=1: the rig gets 3 fills (4 lights: the RIG_N bound; a capture flash then replaces the dimmest fill)
  if (params.get('fill4') === '1') {
    const r0 = p.lighting.rig ?? rigFromLegacy(p.lighting);
    const extra: FillLight[] = [
      { id: 'f_h1', kind: 'lamp', on: true, kelvin: 2900, intensity: 0.3, softness: 0.6, azimuthDeg: 320, elevationDeg: 40, distanceMm: 2200 },
      { id: 'f_h2', kind: 'window', on: true, kelvin: 6500, intensity: 0.18, softness: 0.9, azimuthDeg: 220, elevationDeg: 30, distanceMm: 3000 },
      { id: 'f_h3', kind: 'candle', on: true, kelvin: 1850, intensity: 0.08, softness: 0.35, azimuthDeg: 40, elevationDeg: 25, distanceMm: 900 },
    ];
    const fills = [...r0.fills.filter((f) => f.on)];
    for (const f of extra) if (fills.length < 3) fills.push(f);
    p.lighting = { ...p.lighting, rig: { ...r0, fills } };
  }
  applyCaptureParams(p, params);
  const handling = numParam(params, 'handling');
  if (handling !== null) p.finish = { ...p.finish, handling };
  const ptex = numParam(params, 'ptex');
  if (ptex !== null) p.finish = { ...p.finish, paperTexture: ptex };
  const eao = numParam(params, 'eao');
  if (eao !== null) p.finish = { ...p.finish, edgeOcclusion: eao };
  const efib = numParam(params, 'efib');
  if (efib !== null) p.finish = { ...p.finish, edgeFibres: efib };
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
    // capture=legacy: no capture block (a file saved before capture modes: gate P); default: the style's capture
    // block with the variant's legacy fields written over it (a legacy slider edit)
    const legacy = params.get('capture') === 'legacy';
    const out: { label: string; project: Project }[] = [];
    for (const [label, f, surf] of variants) {
      if (only && !label.includes(only)) continue;
      const p = await layeredCard(params.get('style') ?? 'diorama');
      if (legacy) {
        const { capture: _c, ...rest } = p.finish;
        void _c;
        p.finish = rest;
      }
      p.finish = { ...p.finish, ...f };
      if (surf) p.background = { ...p.background, surface: surf, edge: (params.get('edge') as CutToolId) ?? p.background.edge };
      applySceneParams(p, params);
      out.push({ label, project: p });
    }
    return out;
  },

  /**
   * [A4-A6] Capture looks side by side. looks=<list of capture=... values> (default: every phase-A optical look);
   * card=layered (default, the layered diorama card) | steps (8 flat grey bands, encoded 0.06..0.94: grain / noise
   * vs luma; add ptex=0 to take the paper texture out). Every capture param (wb=, c.*=, cseed=) applies to each.
   */
  async capture(params) {
    // [A10] one tile per shipped mode and sub-type (labels 'film/highspeed', 'scanner/photocopy-colour'); only=<label
    // substrings, comma-separated>; capture=<look> renders just that look (with any c.* / wb / cseed params)
    const all = SHIPPED_LOOKS.filter((l) => SHIPPED_FEATURES.has(l.replace(/-.*/, '') as CaptureFeature) || SHIPPED_FEATURES.has(l as CaptureFeature));
    const one = params.get('capture');
    const looks = (params.get('looks') ?? (one && one !== 'legacy' ? one : all.join(','))).split(',');
    const only = params.get('only')?.split(',') ?? null;
    const out: { label: string; project: Project }[] = [];
    for (const look of looks) {
      const label = look.replace('.', '/');
      if (only && !only.some((s) => label.includes(s))) continue;
      let p: Project;
      if (params.get('card') === 'steps') {
        p = smallProject(127, 178, params.get('style') ?? 'cartoon');
        p.id = 'scene_capture_steps';
        p.background = { ...p.background, color: '#808080', paper: { ...p.background.paper, type: 'cardstock', tint: null } };
        const W = p.canvas.widthPx;
        const H = p.canvas.heightPx;
        for (let i = 0; i < 8; i++) {
          const e = 0.06 + (0.88 * i) / 7;
          const hex = '#' + Math.round(e * 255).toString(16).padStart(2, '0').repeat(3);
          const band = createShapeLayer(p, 'rect', hex);
          band.width = W;
          band.height = Math.ceil(H / 8) + 2;
          band.transform = { ...band.transform, x: W / 2, y: (H * (i + 0.5)) / 8, rotation: 0, scale: 1 };
          band.elevationMm = 0;
          setLook(band, { cut: { tool: 'knife', skill: 1, marginMm: 0, roughness: 0 }, paper: { type: 'cardstock', printMode: 'auto', wrinkle: 0, aging: 0 }, glue: { type: 'glue-stick', amount: 0.5, mess: 0, lift: 0 } });
          p.layers.push(band);
        }
        p.finish = { ...p.finish, showSurface: false };
      } else {
        p = await layeredCard(params.get('style') ?? 'diorama');
      }
      const q = new URLSearchParams(params);
      // look 'style': the style's own new-card capture (STYLE_CAPTURE; e.g. style=zine -> colour photocopy)
      if (look === 'style') q.delete('capture');
      else q.set('capture', look);
      applySceneParams(p, q);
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
    // paper=<PaperTypeId>: the card's paper (default cardstock)
    p.background = { ...p.background, color: params.get('bg') ?? '#e0e0e0', paper: { ...p.background.paper, type: (params.get('paper') as PaperTypeId) ?? 'cardstock', tint: null } };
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
    // [A10] the capture's idle programs (native raster, marks) compiled up front: the frames below draw them
    if (params.get('capture')) r.compileIdleNow();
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
    // [A10] capture-only: 12 frames re-running only the capture passes (GPU-synced), the scene kept
    const rc = renderedCapture(p);
    const sub = rc.mode === 'camera' ? `/${rc.camera.body}` : rc.mode === 'film' ? `/${rc.film.stock}` : rc.mode === 'scanner' ? `/${rc.scanner.kind}` : '';
    if (r.settle()) sync(r.render(input, scale).texture);
    const ct: number[] = [];
    for (let i = 0; i < 12; i++) {
      r.invalidateCapture();
      t0 = performance.now();
      sync(r.render(input, scale).texture);
      ct.push(performance.now() - t0);
    }
    ct.sort((a, b) => a - b);
    const cmed = ct[ct.length >> 1];
    const capLine = `CAPTURE ${rc.mode}${sub} median ${cmed.toFixed(2)} ms (min ${ct[0].toFixed(2)} ms, native VRAM ${(r.nativeBytes() / 1048576).toFixed(1)} MB)`;
    console.log(capLine);
    (window as unknown as { __perf?: string }).__perf = `${label} | ${capLine}`;
    r.dispose();
    return [{ label: `${label} | ${capLine}`, project: p }];
  },

  /**
   * [A8] Native raster checks (G8, C8, G5): the layered card with capture= (default camera.compact), then in ONE label
   *   VP     the settled viewport frame at scale 1 vs the k = 1 export: differing px / max channel delta
   *   DET    a second Renderer's export vs the first: differing px
   *   TILE   the export at tile=1000 vs the default tiling: differing px
   *   BLOCK  JPEG grid phase on the native image: mean |luma step| across columns / rows at x % 8 == 0 over the mean
   *          elsewhere (> 1 = blocks on the native grid's origin), and the best phase 0..7 (0 = aligned)
   * Params: style, capture, c.*, k (export scale, default 1).
   */
  async 'native-check'(params) {
    const p = await layeredCard(params.get('style') ?? 'diorama');
    const q = new URLSearchParams(params);
    if (!q.get('capture')) q.set('capture', 'camera.compact');
    applySceneParams(p, q);
    engine.setProject(p);
    await engine.whenIdle();
    const input = engine.renderInput(p);
    const make = () => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 16;
      const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: true })!;
      const kit = new GLKit(gl);
      return { gl, r: new Renderer(kit, createGluePass(kit)) };
    };
    const diff = (a: Uint8Array, b: Uint8Array) => {
      let n = 0;
      let mx = 0;
      for (let i = 0; i < a.length; i++) {
        const d = Math.abs(a[i] - b[i]);
        if (d) {
          if ((i & 3) !== 3) n++;
          if (d > mx) mx = d;
        }
      }
      return `${n} px max ${mx}`;
    };
    const A = make();
    A.r.compileIdleNow();
    // viewport: the draft, then the settled full-supersample frame
    let res = A.r.render(input, 1);
    if (A.r.settle()) res = A.r.render(input, 1);
    const k = num(params, 'k', 1);
    const ex = A.r.renderToPixels(input, k);
    let vp = 'n/a';
    if (k === 1) {
      const gl = A.gl;
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, res.texture, 0);
      const px = new Uint8Array(ex.width * ex.height * 4);
      gl.readPixels(0, 0, ex.width, ex.height, gl.RGBA, gl.UNSIGNED_BYTE, px);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteFramebuffer(fb);
      vp = `${res.width}x${res.height} frame vs ${ex.width}x${ex.height}: ${diff(px, ex.data)}`;
    }
    // JPEG grid phase on the native image
    let block = 'n/a';
    const nat = A.r.readNative();
    if (nat) {
      const { width: w, height: h, data } = nat;
      const Y = (x: number, y: number) => {
        const i = (y * w + x) * 4;
        return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      };
      // chroma (B - Y): 16 x 16 px blocks of the half-res plane
      const C = (x: number, y: number) => data[(y * w + x) * 4 + 2] - Y(x, y);
      const colE = new Float64Array(8);
      const rowE = new Float64Array(8);
      const cE = new Float64Array(16);
      for (let y = 1; y < h; y++) for (let x = 1; x < w; x++) {
        colE[x & 7] += Math.abs(Y(x, y) - Y(x - 1, y));
        rowE[y & 7] += Math.abs(Y(x, y) - Y(x, y - 1));
        cE[x & 15] += Math.abs(C(x, y) - C(x - 1, y));
      }
      const ratio = (e: Float64Array) => {
        let best = 0;
        for (let i = 1; i < e.length; i++) if (e[i] > e[best]) best = i;
        const others = (e.reduce((s, v) => s + v, 0) - e[0]) / (e.length - 1);
        return `${(e[0] / others).toFixed(2)} (best phase ${best})`;
      };
      block = `${w}x${h} luma cols ${ratio(colE)} rows ${ratio(rowE)}; chroma cols /16 ${ratio(cE)}`;
    }
    const B = make();
    const ex2 = B.r.renderToPixels(input, k);
    const det = diff(ex.data, ex2.data);
    Renderer.debugFlags.maxTile = 1000;
    let tile = '';
    try {
      const ex3 = B.r.renderToPixels(input, k);
      tile = `${B.r.lastExport?.tiles.length ?? '?'} tiles: ${diff(ex.data, ex3.data)}`;
    } finally {
      Renderer.debugFlags.maxTile = 0;
    }
    const label = `VP ${vp} | DET ${det} | TILE ${tile} | BLOCK ${block} | native VRAM ${(A.r.nativeBytes() / 1048576).toFixed(1)} MB`;
    console.log('NATIVE ' + label);
    A.r.dispose();
    B.r.dispose();
    return [{ label, project: p }];
  },

  /**
   * [A3] Capture-only edits re-run only the capture passes: renders the layered card once, then `n` capture edits
   * (vignette steps) through the same project object chain the store produces (withCapture). Label: the draw
   * counters before / after (scene renders and piece draws must not move) and the median GPU-synced ms of one
   * capture-only re-render. Params: mode=camera|clean|scanner, dof, glow, style, pscale (viewport scale), n.
   */
  async 'capture-edit'(params) {
    const mode = (params.get('mode') ?? 'camera') as 'camera' | 'clean' | 'scanner';
    const p = await layeredCard(params.get('style') ?? 'diorama');
    applySceneParams(p, params);
    // capture=<look> (+ wb=, c.*=): that capture instead of mode=; edit=stock: the edits switch the film stock
    // (colour / tungsten / B&W / lots of grain, with their presets) instead of a vignette step
    const editStock = params.get('edit') === 'stock';
    const look = params.get('capture');
    const base = look && look !== 'legacy' ? { ...resolveCapture(p.finish) } : ({ ...DEFAULT_CAPTURE, mode } as CaptureSettings);
    if (!look) {
      if (mode === 'camera') base.camera = { ...base.camera, depthOfField: num(params, 'dof', 0.3), glow: num(params, 'glow', 0.35) };
      if (mode === 'clean') base.clean = { vignette: 0.1, grain: 0.05 };
      // bed=1 [lid=open|closed]: the scanner bed surround (lid / void around the card)
      if (mode === 'scanner' && params.get('bed') === '1') base.scanner = { ...base.scanner, showBed: true, lid: params.get('lid') === 'open' ? 'open' : 'closed' };
    }
    p.finish = withCapture(p.finish, base);
    engine.setProject(p);
    await engine.whenIdle();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 16;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: true })!;
    // GPU time of each capture-only edit, when the browser exposes timer queries (asked before any compile)
    const tq = gl.getExtension('EXT_disjoint_timer_query_webgl2') as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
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
    let proj = p;
    sync(r.render(engine.renderInput(proj), scale).texture);
    // warm the capture path once (first-draw driver work), then count
    const STOCKS: FilmStock[] = ['colour', 'tungsten', 'bw', 'highspeed'];
    const vig = (k: number) => {
      const c = resolveCapture(proj.finish);
      const v = 0.1 + 0.02 * (k % 10);
      let next: CaptureSettings;
      if (editStock) {
        const s = STOCKS[k % STOCKS.length];
        next = { ...c, mode: 'film', film: { ...c.film, ...FILM_STOCK_PRESETS[s], stock: s } };
      } else if (c.mode === 'camera') next = { ...c, camera: { ...c.camera, vignette: v } };
      else if (c.mode === 'clean') next = { ...c, clean: { ...c.clean, vignette: v } };
      else if (c.mode === 'film') next = { ...c, film: { ...c.film, vignette: v } };
      else if (c.mode === 'phone') next = { ...c, phone: { ...c.phone, vignette: v } };
      else next = { ...c, scanner: { ...c.scanner, noise: v } };
      proj = { ...proj, finish: withCapture(proj.finish, next), updatedAt: proj.updatedAt + 1 };
    };
    // (10 uncounted edits: first-draw driver work, GPU clocks up)
    for (let i = 0; i < 10; i++) {
      vig(90 + i);
      sync(r.render(engine.renderInput(proj), scale).texture);
    }
    const before = { ...r.stats };
    const n = num(params, 'n', 12);
    const times: number[] = [];
    const cpu: number[] = [];
    const queries: WebGLQuery[] = [];
    for (let i = 0; i < n; i++) {
      vig(i);
      const input = engine.renderInput(proj);
      const q = tq ? gl.createQuery() : null;
      if (q && tq) gl.beginQuery(tq.TIME_ELAPSED_EXT, q);
      const t0 = performance.now();
      const tex = r.render(input, scale).texture;
      cpu.push(performance.now() - t0);
      if (q && tq) {
        gl.endQuery(tq.TIME_ELAPSED_EXT);
        queries.push(q);
      }
      sync(tex);
      times.push(performance.now() - t0);
    }
    cpu.sort((a, b) => a - b);
    // query results become available only after control returns to the event loop
    const gpu: number[] = [];
    if (tq && queries.length) {
      for (let k = 0; k < 40 && !gl.getQueryParameter(queries[queries.length - 1], gl.QUERY_RESULT_AVAILABLE); k++) await new Promise((res) => setTimeout(res, 25));
      const disjoint = gl.getParameter(tq.GPU_DISJOINT_EXT);
      for (const q of queries) {
        if (!disjoint && gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
        gl.deleteQuery(q);
      }
      gpu.sort((a, b) => a - b);
    }
    const after = { ...r.stats };
    // the sync round trip alone (nothing changed: render() returns the cached frame)
    const noop: number[] = [];
    for (let i = 0; i < n; i++) {
      const input = engine.renderInput(proj);
      const t0 = performance.now();
      sync(r.render(input, scale).texture);
      noop.push(performance.now() - t0);
    }
    noop.sort((a, b) => a - b);
    // throughput: n edits back to back, ONE sync at the end (no per-edit round trip): ms per edit
    const tb = performance.now();
    let last: WebGLTexture | null = null;
    for (let i = 0; i < n; i++) {
      vig(i + 20);
      last = r.render(engine.renderInput(proj), scale).texture;
    }
    sync(last!);
    const perEdit = (performance.now() - tb - noop[noop.length >> 1]) / n;
    // the same edit with the scene invalidated: what a capture edit would cost without the split
    const full: number[] = [];
    for (let i = 0; i < 4; i++) {
      vig(i + 50);
      r.invalidate();
      const input = engine.renderInput(proj);
      const t0 = performance.now();
      sync(r.render(input, scale).texture);
      full.push(performance.now() - t0);
    }
    r.dispose();
    times.sort((a, b) => a - b);
    full.sort((a, b) => a - b);
    const d = (k: 'sceneRenders' | 'pieceDraws' | 'capturePasses' | 'captureDraws') => after[k] - before[k];
    const label =
      `CAPEDIT ${look && look !== 'legacy' ? look : mode}${editStock ? ' (stock switches)' : ''} wb ${resolveCapture(proj.finish).whiteBalance} @ ${scale}: ${n} edits -> sceneRenders +${d('sceneRenders')} pieceDraws +${d('pieceDraws')} capturePasses +${d('capturePasses')} ` +
      `captureDraws +${d('captureDraws')}; capture-only median ${times[times.length >> 1].toFixed(2)} ms (min ${times[0].toFixed(2)}; ` +
      `render() call ${cpu[cpu.length >> 1].toFixed(2)} ms of it), ` +
      `GPU ${gpu.length ? `median ${gpu[gpu.length >> 1].toFixed(3)} ms (max ${gpu[gpu.length - 1].toFixed(3)}, ${gpu.length} queries)` : tq ? 'no results' : 'n/a (no timer query)'}, ` +
      `no-change sync median ${noop[noop.length >> 1].toFixed(2)} ms, batched ${perEdit.toFixed(2)} ms per edit, ` +
      `with scene re-render median ${full[full.length >> 1].toFixed(1)} ms`;
    console.log(label);
    (window as unknown as { __perf?: string }).__perf = label;
    return [{ label, project: proj }];
  },

  /**
   * Tiled export check: renders the layered card big enough to be tiled (escale, default 2.4) and
   * shows 1:1 crops centred on the tile seams (vertical, horizontal, corner). Seams must be invisible.
   * Params: style, finish (default photo), escale, crop (px, default 360).
   */
  async tiles(params) {
    const p = await layeredCard(params.get('style') ?? 'diorama');
    // [A10] the legacy look through captureFromLegacy (default photo); capture= / c.*= apply on top (applyCommon)
    const lf = { ...p.finish, mode: (params.get('finish') as Project['finish']['mode']) ?? 'photo', vignette: 0.35, grain: 0.2 };
    p.finish = lf.capture ? withCapture(lf, captureFromLegacy(lf)) : lf;
    applyCommon(p, params);
    engine.setProject(p);
    await engine.whenIdle();
    const input = engine.renderInput(p);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 16;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: true })!;
    const kit = new GLKit(gl);
    const r = new Renderer(kit, createGluePass(kit));
    const es = num(params, 'export', num(params, 'escale', 2.4));
    const t0 = performance.now();
    const px = r.renderToPixels(input, es);
    const ms = performance.now() - t0;
    const ex = r.lastExport!;
    r.dispose();
    // the tile grid Renderer.renderToPixels used (render/capture/plan.ts tileGrid)
    const apron = ex.apronPx;
    const tiled = ex.tiles.length > 1;
    const tile = ex.tiles.find((t) => t.x > 0)?.x ?? ex.tiles.find((t) => t.y > 0)?.y ?? px.width;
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
    const rendered = ex.tiles.reduce((n, t) => n + t.rw * t.rh, 0);
    // [A3] the export is exactly captureLayout's outputSize (what the Export dialog shows)
    const os = exportSize(p, es);
    const osOk = os.w === px.width && os.h === px.height;
    const label =
      `TILES ${px.width}x${px.height} tiles=${ex.tiles.length} step=${tile} apron=${apron} overdraw=${(rendered / (px.width * px.height)).toFixed(2)} in ${ms.toFixed(0)} ms; ` +
      `outputSize ${os.w}x${os.h} ${osOk ? 'match' : 'MISMATCH'}`;
    console.log(label);
    const cap = document.createElement('div');
    cap.style.cssText = 'color:#fff;font:13px sans-serif;padding:0 10px';
    cap.textContent = label;
    stage.appendChild(cap);
    return [];
  },
};
