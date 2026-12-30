/**
 * Glue & tape test scenes (real renderer). OWNER: glue agent.
 *   glue         glue types x mess levels (default construction paper; &bg=printer for white)
 *                &glue=pva to show one type only, &mess=0,0.5,1 to choose levels, &amount=0.7
 *   tape         every tape kind (3 colours each) over pieces and across a raised piece's edge
 *   tape-corners automatic tape corners in every style (clear / masking / washi)
 *   glue-brush   painted glue layers (GlueLayer strokes) of every glue type
 *   glue-card    a small composed card mixing glues and tapes
 *   glue-demo    replica of the editor's demo card (ui/panels/demo.ts); &tseed=<n> fixes the tape,
 *                &tdebug=<n> tape debug views, &across=<slope> tape stiffness across the width
 *   glue-perf    GPU cost of a busy card; &warm=1 runs Renderer.warmUp() (glue programs) first
 *   glue-word    multi-piece lettering vs one piece of the same size (mess scaling)
 * Common params: scale, bg (construction|printer|kraft|cardstock), bgc (#hex), style.
 */
import type { SceneFn } from '../main';
import { createGlueLayer, createImageLayer, createProject, createShapeLayer, createTapeLayer, createTextLayer, fitLetteringSize } from '../../model/factory';
import { getPaperType } from '../../model/papers';
import { captureFinish, captureFor } from '../../model/capture';
import { skillName } from '../../model/skill';
import type { GlueTypeId, Layer, LookOverrides, PaperTypeId, Project, ShapeKind, TapeKind, Vec2 } from '../../model/types';
import { ornamentPhoto, treePhoto } from '../testImages';
import { clearHotSim, laySlow, layWorkers, quickShape, setHotSimOff } from '../../glue/hotSim/cache';
import { solveStrokeQuick, strokeJob, type StrokeJob } from '../../glue/hotSim/stroke';

const DPI = 300;
const mm = (v: number) => Math.round((v * DPI) / 25.4);

const GLUES: GlueTypeId[] = ['glue-stick', 'pva', 'rubber-cement', 'spray', 'glitter-glue', 'hot-glue', 'foam-pads', 'tape-corners'];
const SHAPES: ShapeKind[] = ['star', 'tree', 'heart', 'rect', 'circle', 'ornament', 'gift', 'bell'];
const COLORS = ['#c8302c', '#e8b23a', '#2a4d8f', '#f4efe2', '#1f6b3a', '#7a1c22'];

function setLook(l: Layer, o: LookOverrides): void {
  l.look = { cut: { ...l.look.cut, ...o.cut }, paper: { ...l.look.paper, ...o.paper }, glue: { ...l.look.glue, ...o.glue } };
}

const HOT_SKILLS: [string, number][] = [0, 0.5, 1].map((v) => [skillName(v), v]);
/** The strokes of the hot-glue comparison: three dots, a line, a crossing and a bend, laid at `skill`. */
function hotCard(params: URLSearchParams, skill: number): Project {
  const p = card(params, 110, 46, `hotnew_${skill}`);
  const l = createGlueLayer(p);
  l.glue = 'hot-glue';
  l.seed = 46;
  l.laid = { v: 1, skill };
  const pt = (x: number, y: number): Vec2 => [mm(x), mm(y)];
  l.strokes = [
    { points: [pt(10, 10)], widthMm: 4 }, { points: [pt(22, 10)], widthMm: 4 }, { points: [pt(34, 10)], widthMm: 4 },
    { points: [pt(46, 10), pt(100, 10)], widthMm: 4 },
    { points: [pt(10, 30), pt(45, 30)], widthMm: 4 }, { points: [pt(28, 20), pt(28, 40)], widthMm: 4 },
    { points: [pt(56, 24), pt(74, 24), pt(74, 38), pt(100, 38)], widthMm: 5 },
  ];
  p.layers.push(l);
  return p;
}

function num(params: URLSearchParams, k: string, d: number): number {
  const v = params.get(k);
  return v === null ? d : parseFloat(v);
}

function card(params: URLSearchParams, wMm: number, hMm: number, id: string): Project {
  // &tdebug=1..12: tape height-model debug views (see the end of tapeFS, TAPE_DEBUG)
  (globalThis as { __glueTapeDebug?: number }).__glueTapeDebug = num(params, 'tdebug', 0);
  // &across=<slope>: tape tent stiffness across the width (debug; 10 = no stiffness)
  (globalThis as { __glueTentAcross?: number }).__glueTentAcross = params.get('across') ? num(params, 'across', 0.06) : undefined;
  const p = createProject({ styleId: params.get('style') ?? 'kindergarten' });
  p.canvas = { widthPx: mm(wMm), heightPx: mm(hMm), dpi: DPI, presetId: 'custom' };
  p.id = `scene_glue_${id}`;
  const bg = (params.get('bg') ?? 'construction') as PaperTypeId;
  const defaultColor = bg === 'construction' ? '#2f6d3f' : getPaperType(bg).baseColor;
  p.background = { ...p.background, color: params.get('bgc') ?? defaultColor, imageAssetId: null, paper: { ...p.background.paper, type: bg, tint: null } };
  // &surface=1 shows the table around the card (glue and tape must stay clipped to the card)
  p.finish = captureFinish(captureFor('clean'), params.get('surface') === '1');
  p.lighting = { ...p.lighting, azimuthDeg: num(params, 'az', 125), elevationDeg: num(params, 'el', 50), softness: num(params, 'soft', 0.5), ambient: 0.4, intensity: 1 };
  return p;
}

function shapePiece(p: Project, shape: ShapeKind, color: string, sizeMm: number, x: number, y: number, rot: number, seed: number) {
  const s = createShapeLayer(p, shape, color);
  s.width = s.height = mm(sizeMm);
  s.transform = { ...s.transform, x: mm(x), y: mm(y), rotation: rot };
  s.seed = seed;
  setLook(s, { cut: { tool: 'scissors', skill: 0.6, marginMm: 0 }, paper: { type: 'construction', printMode: 'auto', wrinkle: 0.05, aging: 0 } });
  return s;
}

function strokePts(x0: number, y0: number, x1: number, y1: number, wav: number, n = 40): Vec2[] {
  const pts: Vec2[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push([mm(x0 + (x1 - x0) * t), mm(y0 + (y1 - y0) * t + Math.sin(t * 6.3) * wav)]);
  }
  return pts;
}

export const scenes: Record<string, SceneFn> = {
  glue(params) {
    const only = params.get('glue');
    const glues = only ? (only.split(',') as GlueTypeId[]) : GLUES;
    const messes = (params.get('mess') ?? '0,0.5,1').split(',').map(parseFloat);
    const amount = num(params, 'amount', 0.7);
    const size = num(params, 'size', 46);
    const out: { label: string; project: Project }[] = [];
    glues.forEach((g, gi) => {
      messes.forEach((m, mi) => {
        const p = card(params, size, size, `${g}_${m}`);
        // &gi=<n> reproduces a cell of the full grid when only one glue type is selected
        const gix = only ? num(params, 'gi', gi) : gi;
        const seed = 500 + gix * 31 + mi * 7;
        const shape = (params.get('shape') as (typeof SHAPES)[number] | null) ?? SHAPES[(gix + mi) % SHAPES.length];
        const s = shapePiece(p, shape, COLORS[(gi + mi) % COLORS.length], size * 0.55, size / 2, size / 2, (mi - 1) * 0.08, seed);
        setLook(s, { glue: { type: g, amount, mess: m, lift: num(params, 'lift', 0.3) } });
        s.elevationMm = 0;
        p.layers.push(s);
        out.push({ label: `${g}, mess ${m}`, project: p });
      });
    });
    return out;
  },

  tape(params) {
    const kinds: TapeKind[] = params.get('kinds') ? (params.get('kinds')!.split(',') as TapeKind[]) : ['clear', 'masking', 'washi', 'duct', 'electrical'];
    const colors: Record<TapeKind, string[]> = {
      clear: ['#f4f1e6', '#f4f1e6', '#f4f1e6'],
      masking: ['#e6d9b3', '#ddcfa6', '#efe4c4'],
      washi: ['#f2b8c0', '#b9dcc8', '#a9c4ea'],
      duct: ['#a7abb0', '#c0392b', '#2b2b2e'],
      electrical: ['#1c1c1e', '#c0392b', '#2a5fbf'],
      glitter: ['#57b6cc', '#d9b25a', '#c4518f'],
    };
    const out: { label: string; project: Project }[] = [];
    kinds.forEach((k, ki) => {
      for (let c = 0; c < 3; c++) {
        const p = card(params, 64, 44, `tape_${k}_${c}`);
        const seed = 900 + ki * 13 + c * 5;
        const base = shapePiece(p, c === 1 ? 'circle' : 'rect', COLORS[(ki + c) % COLORS.length], 30, 26, 24, -0.06 + 0.05 * c, seed);
        setLook(base, { glue: { type: 'glue-stick', amount: 0.6, mess: 0, lift: 0.1 } });
        // the right-hand piece is on foam: the tape has to bridge a real step
        if (c === 2) base.elevationMm = 1.5;
        p.layers.push(base);
        const t = createTapeLayer(p, mm(38), mm(18), -0.35 + c * 0.3);
        t.tape = k;
        t.lengthMm = 44;
        t.widthMm = k === 'washi' ? 15 : k === 'duct' ? 24 : k === 'electrical' ? 19 : 19;
        t.color = colors[k][c];
        t.pattern = c + ki;
        t.seed = seed;
        p.layers.push(t);
        out.push({ label: `${k} ${c}${c === 2 ? ' (over raised piece)' : ''}`, project: p });
      }
      if (params.get('along')) {
        // tape laid lengthwise along the top edge of a raised piece (&along=<elevation mm>): half on
        // the piece, half pressed down onto the card
        const p = card(params, 64, 44, `tape_${k}_along`);
        const base = shapePiece(p, 'rect', COLORS[ki % COLORS.length], 30, 32, 28, 0, 977 + ki);
        base.width = mm(40);
        setLook(base, { glue: { type: 'glue-stick', amount: 0.6, mess: 0, lift: 0.1 } });
        base.elevationMm = num(params, 'along', 2);
        p.layers.push(base);
        const t = createTapeLayer(p, mm(32), mm(13), 0);
        t.tape = k;
        t.lengthMm = 36;
        t.widthMm = k === 'washi' ? 15 : 19;
        t.color = colors[k][0];
        t.seed = 950 + ki;
        p.layers.push(t);
        out.push({ label: `${k} along a raised edge (${base.elevationMm} mm)`, project: p });
      }
    });
    return out;
  },

  'tape-corners'(params) {
    const styles = (params.get('styles') ?? 'kindergarten,zine,scrapbook,rustic').split(',');
    const out: { label: string; project: Project }[] = [];
    styles.forEach((st, si) => {
      for (let i = 0; i < 2; i++) {
        const q = new URLSearchParams(params);
        q.set('style', st);
        const p = card(q, 80, 70, `corners_${st}_${i}`);
        const s = shapePiece(p, i ? 'rect' : 'star', COLORS[(si + i) % COLORS.length], i ? 46 : 40, 40, 35, 0.05 - 0.1 * i, 700 + si * 9 + i);
        if (i) {
          s.width = mm(52);
          s.height = mm(38);
        }
        setLook(s, { glue: { type: 'tape-corners', amount: 0.6, mess: 0.3, lift: num(params, 'lift', 0.4) } });
        p.layers.push(s);
        out.push({ label: `${st} ${i ? 'rect' : 'star'}`, project: p });
      }
    });
    return out;
  },

  /** &glue=<type,...> only these glues; &mess=<m,...> one row per mess level (the brush layer's look). */
  'glue-brush'(params) {
    const all: GlueTypeId[] = ['glue-stick', 'pva', 'rubber-cement', 'spray', 'glitter-glue', 'hot-glue', 'foam-pads'];
    const glues = params.get('glue') ? (params.get('glue')!.split(',') as GlueTypeId[]) : all;
    const messes = params.get('mess') ? params.get('mess')!.split(',').map(Number) : [NaN];
    const out: { label: string; project: Project }[] = [];
    for (const mess of messes)
      for (const g of glues) {
        const p = card(params, 80, 36, `brush_${g}`);
        const l = createGlueLayer(p);
        l.glue = g;
        l.seed = 40 + all.indexOf(g);
        if (Number.isFinite(mess)) l.look = { ...l.look, glue: { ...l.look.glue, mess } };
        const w = g === 'glue-stick' ? 16 : g === 'spray' ? 12 : g === 'foam-pads' ? 8 : 4;
        l.strokes = [{ points: strokePts(10, 18, 70, 18, 5), widthMm: w }];
        p.layers.push(l);
        out.push({ label: Number.isFinite(mess) ? `${g}, mess ${mess}` : g, project: p });
      }
    return out;
  },

  /**
   * Hot glue from the glue gun study (glue/hotSim) against today's, the same strokes: dots, a line, a crossing and a bend,
   * at Daycare, Weekend crafter and God-like. &hot=today shows today's glue, anything else the new one; &bg, &bgc as usual.
   */
  'hot-glue-new'(params) {
    const today = params.get('hot') === 'today';
    setHotSimOff(today);
    return HOT_SKILLS.map(([name, skill]) => ({ label: `${today ? "TODAY'S hot glue" : 'NEW hot glue (glue gun study, quick)'}: ${name}`, project: hotCard(params, skill) }));
  },

  /**
   * The same strokes as a photo (the 'Only the card' angle, straight down): &skill=0|0.5|1, &hot=today|new, &samples=64,
   * &px=1650 (the long side). The new glue is laid by the slow solver first; the lines under the picture say what was told
   * meanwhile and how long it took. Draws its own picture (a photo is not a render of the harness engine).
   */
  async 'hot-glue-photo'(params) {
    const today = params.get('hot') === 'today', skill = num(params, 'skill', 0.5), name = HOT_SKILLS.find((s) => s[1] === skill)?.[0] ?? `skill ${skill}`;
    setHotSimOff(today);
    const stage = document.getElementById('stage')!, say = document.createElement('div');
    say.style.cssText = 'color:#fff;font:13px sans-serif;padding:6px 10px;white-space:pre-wrap';
    const p = hotCard(params, skill), told: string[] = [], t0 = performance.now();
    let laidMs = 0;
    try {
      const { openStudio } = await import('../../raytrace/photo/session');
      const { ANGLES } = await import('../../raytrace/photo/camera');
      const studio = await openStudio(p);
      const width = Math.round(num(params, 'px', 1650)), height = Math.round((width * 46) / 110);
      const px = await studio.take(ANGLES.find((a) => a.id === 'card')!, { width, height, samples: Math.round(num(params, 'samples', 64)) }, {
        progress: (o) => {
          if (o.doing) { if (told[told.length - 1] !== o.doing) told.push(o.doing); laidMs = performance.now() - t0; }
        },
      });
      studio.close();
      const c = document.createElement('canvas');
      c.width = px.width;
      c.height = px.height;
      c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height), 0, 0);
      c.style.cssText = 'display:block;margin:10px';
      c.id = 'photo';
      stage.appendChild(c);
      // (&bare=1: the picture alone, for a comparison sheet)
      if (params.get('bare') === '1') return [];
      say.textContent = `PHOTO, ${today ? "TODAY'S hot glue" : 'NEW hot glue (glue gun study, slow solver)'}: ${name}. ` +
        (today ? '' : told.length ? `Told while laying: "${told[0]}" ... "${told[told.length - 1]}" (${told.length} lines); until the last of them ${(laidMs / 1000).toFixed(1)} s. ` : 'NOTHING WAS LAID SLOWLY (no line was told). ') +
        `All of it: ${((performance.now() - t0) / 1000).toFixed(1)} s.`;
    } catch (e) {
      say.textContent = `PHOTO NOT READY (${name}, ${today ? 'today' : 'new'}): ${e instanceof Error ? e.message : String(e)}`;
    }
    stage.appendChild(say);
    return [];
  },

  /**
   * Pieces pressed onto hot glue, as a photo from low and close: a letter (a dot under it and a line under its upper edge)
   * and a star (a ring inside its outline). &hot=today|new, &skill=0|0.5|1, &tilt=66 (degrees from straight down), &yaw,
   * &ax, &ay (what the camera looks at, 0..1 of the card), &span (how much of the card), &px, &samples, &bare=1.
   */
  async 'hot-glue-press'(params) {
    const today = params.get('hot') === 'today', skill = num(params, 'skill', 0.5), name = HOT_SKILLS.find((s) => s[1] === skill)?.[0] ?? `skill ${skill}`;
    setHotSimOff(today);
    const stage = document.getElementById('stage')!, say = document.createElement('div');
    say.style.cssText = 'color:#fff;font:13px sans-serif;padding:6px 10px;white-space:pre-wrap';
    (globalThis as { __gluePlain?: boolean }).__gluePlain = params.get('plain') === '1';
    // (&join=1: fronts of glue that come near each other run together, pressed.ts joinFronts; off in the program for now)
    (globalThis as { __hotJoin?: boolean }).__hotJoin = params.get('join') === '1';
    // (to find what draws something, by switching off: &strokes=0 no glue strokes, &pieces=0 no letter and star, &mess=0
    // the pieces' own glue without mess, &pglue=<type> their own glue type, &view=card straight down on the whole card)
    // (one id for all of them: the id is the seed of the paper, and switched-off pictures must differ in nothing else)
    const p = card(params, 70, 40, 'hotpress');
    const own = { ...(params.get('lift') !== null ? { lift: num(params, 'lift', 0) } : {}), ...(params.get('mess') !== null ? { mess: num(params, 'mess', 0) } : {}), ...(params.get('pglue') ? { type: params.get('pglue') as GlueTypeId } : {}) };
    const l = createGlueLayer(p);
    l.glue = 'hot-glue';
    l.seed = 46;
    l.laid = { v: 1, skill };
    const pt = (x: number, y: number): Vec2 => [mm(x), mm(y)];
    const ring: Vec2[] = Array.from({ length: 25 }, (_, i) => pt(52 + 5.2 * Math.cos((i * Math.PI) / 12), 21 + 5.2 * Math.sin((i * Math.PI) / 12)));
    l.strokes = [
      { points: [pt(20, 25)], widthMm: 2.5 },
      { points: [pt(13.5, 11.4), pt(26.5, 11.4)], widthMm: 2.5 },
      { points: ring, widthMm: 2.5 },
    ];
    l.id = 'press-glue'; // (fixed: every letter and every piece is cut its own way, by its id)
    if (params.get('strokes') !== '0') p.layers.push(l);
    const t = createTextLayer(p, 'T');
    t.sizeMm = 30;
    t.transform = { ...t.transform, x: mm(20), y: mm(20) };
    // (&lift: how much the piece's own look lets its loose edges stand up; 0 = it lies as the glue under it says)
    setLook(t, { paper: { type: 'cardstock', printMode: 'auto' }, glue: own });
    const star = shapePiece(p, 'star', '#e8b23a', 24, 52, 21, 0, 9);
    setLook(star, { paper: { type: 'cardstock', printMode: 'auto' }, glue: own });
    t.id = 'press-letter';
    star.id = 'press-star';
    if (params.get('pieces') !== '0') p.layers.push(t, star);
    // (&third=1: a strip of thin paper laid later across the roll beside the letter's stem and onto the letter)
    if (params.get('third') === '1') {
      const strip = shapePiece(p, 'rect', '#c8372d', 9, 13.5, 25, 0, 21);
      strip.height = mm(4);
      setLook(strip, { paper: { type: 'printer', printMode: 'auto' }, glue: own });
      p.layers.push(strip);
    }
    // (&wall=x,y0,y1: at ten places from card y0 to y1 mm, the piece's leftmost edge right of card x - 3 and the glue's mesh beside
    // it, as the meshes leave the scene builder; printed by the caller from window.__harnessTold)
    const wallAt = params.get('wall')?.split(',').map(Number);
    if (wallAt) (globalThis as { __sceneSeen?: unknown }).__sceneSeen = (sheets: { layerId: string; kind: string; mesh: { position: Float32Array }; material: { thicknessMm: number } }[], solids: { layerId: string; mesh: { position: Float32Array } }[]) => {
      const lines: string[] = [];
      const paper = sheets.filter((s) => s.layerId === t.id && s.kind === 'paper'), glue = solids.filter((s) => s.layerId === l.id);
      lines.push(`wall: ${paper.length} sheet(s) of the letter (material thickness ${paper.map((s) => s.material.thicknessMm.toFixed(2)).join(' ')} mm), ${glue.length} glue solid(s), card top z ${Math.max(...sheets.filter((s) => s.kind === 'card').map((s) => s.mesh.position.reduce((a, v, i) => (i % 3 === 2 ? Math.max(a, v) : a), -Infinity))).toFixed(2)}`);
      for (let n = 0; n < 10; n++) {
        const y = wallAt[1] + ((wallAt[2] - wallAt[1]) * n) / 9, Y = -y;
        let edge = NaN, lo = Infinity, hi = -Infinity;
        for (const s of paper) for (let k = 0; k < s.mesh.position.length; k += 3) if (Math.abs(s.mesh.position[k + 1] - Y) < 0.25 && s.mesh.position[k] > wallAt[0] - 3 && !(s.mesh.position[k] >= edge)) edge = s.mesh.position[k];
        for (const s of paper) for (let k = 0; k < s.mesh.position.length; k += 3) if (Math.abs(s.mesh.position[k + 1] - Y) < 0.25 && Math.abs(s.mesh.position[k] - edge) < 0.2) { lo = Math.min(lo, s.mesh.position[k + 2]); hi = Math.max(hi, s.mesh.position[k + 2]); }
        const top = (x0: number, x1: number): string => {
          let z = -Infinity;
          for (const s of glue) for (let k = 0; k < s.mesh.position.length; k += 3) if (Math.abs(s.mesh.position[k + 1] - Y) < 0.25 && s.mesh.position[k] >= edge + x0 && s.mesh.position[k] <= edge + x1) z = Math.max(z, s.mesh.position[k + 2]);
          return z > -Infinity ? z.toFixed(2) : '  - ';
        };
        lines.push(`y ${y.toFixed(1)}: edge x ${edge.toFixed(2)}, paper z ${lo.toFixed(2)}..${hi.toFixed(2)} | glue top at -2 ${top(-2.25, -1.75)}, -1.5 ${top(-1.75, -1.25)}, -1 ${top(-1.25, -0.75)}, -0.5 ${top(-0.75, -0.3)}, -0.2 ${top(-0.3, -0.1)}, 0 ${top(-0.1, 0.1)}, +0.2 ${top(0.1, 0.3)}, +0.5 ${top(0.3, 0.75)}, +1 ${top(0.75, 1.25)}`);
      }
      (globalThis as { __harnessTold?: string }).__harnessTold = lines.join('\n');
    };
    // (&cut=x,y0,y1: along card x from y0 to y1 mm in steps of 0.1 mm, the top of the glue's mesh and the letter's paper there)
    const cutAt = params.get('cut')?.split(',').map(Number);
    if (cutAt) (globalThis as { __sceneSeen?: unknown }).__sceneSeen = (sheets: { layerId: string; kind: string; mesh: { position: Float32Array } }[], solids: { layerId: string; mesh: { position: Float32Array } }[]) => {
      const lines: string[] = [`cut at x ${cutAt[0]}:`];
      const paper = sheets.filter((s) => s.layerId === t.id && s.kind === 'paper'), glue = solids.filter((s) => s.layerId === l.id);
      for (let y = cutAt[1]; y <= cutAt[2] + 1e-6; y += 0.1) {
        const range = (list: { mesh: { position: Float32Array } }[], rx: number, ry: number): string => {
          let lo = Infinity, hi = -Infinity;
          for (const s of list) for (let k = 0; k < s.mesh.position.length; k += 3) if (Math.abs(s.mesh.position[k] - cutAt[0]) < rx && Math.abs(s.mesh.position[k + 1] + y) < ry) { lo = Math.min(lo, s.mesh.position[k + 2]); hi = Math.max(hi, s.mesh.position[k + 2]); }
          return hi > -Infinity ? `${lo.toFixed(2)}..${hi.toFixed(2)}` : '   -   ';
        };
        lines.push(`y ${y.toFixed(1)}: glue z ${range(glue, 0.12, 0.05)} | paper z ${range(paper, 0.3, 0.15)}`);
      }
      (globalThis as { __harnessTold?: string }).__harnessTold = lines.join('\n');
    };
    // (&as=view: the same card drawn by the harness engine, Standard or with &mode=three the 3D view, instead of a photo)
    if (params.get('as') === 'view') return [{ label: `VIEW (${params.get('mode') ?? 'standard'}), pieces on ${today ? "TODAY'S" : 'NEW'} hot glue: ${name}`, project: p }];
    try {
      const { openStudio } = await import('../../raytrace/photo/session');
      const { ANGLES } = await import('../../raytrace/photo/camera');
      const studio = await openStudio(p);
      const whole = params.get('view') === 'card';
      const width = Math.round(num(params, 'px', 1400)), height = Math.round(width * (whole ? 40 / 70 : 0.5));
      const angle = whole ? ANGLES.find((a) => a.id === 'card')! : { ...ANGLES.find((a) => a.id === 'close')!, yaw: num(params, 'yaw', -14), tilt: num(params, 'tilt', 58), at: [num(params, 'ax', 0.36), num(params, 'ay', 0.5)] as [number, number], span: num(params, 'span', 0.7), blur: 0.0008 };
      const px = await studio.take(angle, { width, height, samples: Math.round(num(params, 'samples', 64)) }, {});
      studio.close();
      const c = document.createElement('canvas');
      c.width = px.width;
      c.height = px.height;
      c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height), 0, 0);
      c.style.cssText = 'display:block;margin:10px';
      c.id = 'photo';
      stage.appendChild(c);
      const told = (globalThis as { __hotPressTold?: { volumeIn: number; volumeOut: number; onTop: number; spared: number; joined?: number; rests: ({ gapLow: number; gapHigh: number; squeezed: number; onTop: number; force: number } | null)[] } }).__hotPressTold;
      say.textContent = `PHOTO, pieces pressed on ${today ? "TODAY'S hot glue" : 'NEW hot glue (slow solver, then the press)'}: ${name}. ` +
        (today ? '' : told ? `Glue ${told.volumeIn.toFixed(2)} mm3 before, ${told.volumeOut.toFixed(2)} mm3 after; ${told.spared.toFixed(2)} mm3 of the drawn glue not laid (the hand lays less under a piece); ${(told.joined ?? 0).toFixed(2)} mm3 filled gaps between fronts. ` + told.rests.map((r, i) => (r ? `Piece ${i + 1}: lies ${r.gapLow.toFixed(2)} to ${r.gapHigh.toFixed(2)} mm high, ${r.squeezed.toFixed(2)} mm3 squeezed out, ${r.force.toFixed(1)} N.` : `Piece ${i + 1}: no glue.`)).join(' ') + ((told as { by?: string }).by === 'quick' ? ' NOTE: made from the QUICK shapes (a photo of 700 px or less is not laid by the slow solver, RayRenderer takePhoto).' : '') : 'THE PRESS DID NOT RUN (not ready).');
      if (params.get('bare') === '1') { stage.dataset.told = say.textContent; return []; }
    } catch (e) {
      say.textContent = `PHOTO NOT READY (${name}, ${today ? 'today' : 'new'}): ${e instanceof Error ? e.message : String(e)}`;
    }
    stage.appendChild(say);
    return [];
  },

  /**
   * Clock time of laying a card of 30 hot-glue strokes with the slow solver, in the workers a photo uses (no picture):
   * 12 dots, 12 lines of 20 to 64 mm, 6 bends; &skill=0.5. Also the quick solver on the same strokes, one after the other.
   */
  async 'hot-glue-lay'(params) {
    const skill = num(params, 'skill', 0.5), jobs: StrokeJob[] = [];
    for (let i = 0; i < 12; i++) jobs.push(strokeJob([[0, 0]], 3 + (i % 3), skill, 100 + i).job);
    for (let i = 0; i < 12; i++) jobs.push(strokeJob([[0, 0], [20 + 4 * i, 3 * (i % 4)]], 3 + (i % 3), skill, 200 + i).job);
    for (let i = 0; i < 6; i++) jobs.push(strokeJob([[0, 0], [15 + 3 * i, 0], [15 + 3 * i, 12], [40 + 4 * i, 12]], 4 + (i % 2), skill, 300 + i).job);
    clearHotSim();
    // the live way: all 30 asked for at once (a project being opened), worked out in the worker; the page must stay free meanwhile
    const tl = performance.now();
    let gap = 0, last = tl, watching = true;
    const beat = (): void => { if (!watching) return; const now = performance.now(); gap = Math.max(gap, now - last); last = now; if (watching) setTimeout(beat, 0); };
    beat();
    const first = jobs.filter((j) => quickShape(j)).length;
    await new Promise<void>((done) => {
      const look = (): void => (jobs.every((j) => quickShape(j)) ? done() : void setTimeout(look, 5));
      look();
    });
    watching = false;
    const liveMs = performance.now() - tl;
    clearHotSim();
    const tq = performance.now();
    for (const j of jobs) solveStrokeQuick(j);
    const quickMs = performance.now() - tq, told: string[] = [], t0 = performance.now();
    const r = await laySlow(jobs, { progress: (p) => told.push(`${((performance.now() - t0) / 1000).toFixed(0)} s: ${p.text}`) });
    const say = document.createElement('div');
    say.style.cssText = 'color:#fff;font:13px monospace;padding:10px;white-space:pre-wrap';
    say.textContent = `30 strokes, skill ${skill}, ${layWorkers(navigator.hardwareConcurrency)} workers of ${navigator.hardwareConcurrency} cores\n` +
      `live (quick, in the worker, all asked at once): ${first} there at once, all 30 after ${liveMs.toFixed(0)} ms; longest the page did not answer: ${gap.toFixed(0)} ms\n` +
      `quick, one after the other on the page: ${quickMs.toFixed(0)} ms\nslow, clock time: ${((performance.now() - t0) / 1000).toFixed(1)} s; laid slowly ${r.slow}, fell back to quick ${r.quick}, stopped ${r.stopped}\n` + told.join('\n');
    document.getElementById('stage')!.appendChild(say);
    return [];
  },

  /** 30 pieces with every glue type + 6 tapes + 3 brush layers on a 5x7 card; label shows GPU ms per frame. */
  async 'glue-perf'(params) {
    const p = card(params, 127, 178, 'perf');
    for (let i = 0; i < 30; i++) {
      const g = GLUES[i % GLUES.length];
      const s = shapePiece(p, SHAPES[i % SHAPES.length], COLORS[i % COLORS.length], 16 + (i % 4) * 4, 14 + (i % 5) * 25, 16 + Math.floor(i / 5) * 28, (i % 7) * 0.1 - 0.3, 3000 + i);
      setLook(s, { glue: { type: g, amount: 0.7, mess: 0.4 + 0.1 * (i % 5), lift: 0.3 } });
      p.layers.push(s);
    }
    const kinds: TapeKind[] = ['clear', 'masking', 'washi', 'duct', 'electrical', 'clear'];
    kinds.forEach((k, i) => {
      const t = createTapeLayer(p, mm(20 + (i % 3) * 40), mm(30 + Math.floor(i / 3) * 90), 0.3 * i - 0.6);
      t.tape = k;
      t.seed = 70 + i;
      t.color = k === 'washi' ? '#f2b8c0' : k === 'duct' ? '#a7abb0' : k === 'electrical' ? '#1c1c1e' : k === 'masking' ? '#e6d9b3' : '#f4f1e6';
      p.layers.push(t);
    });
    for (let i = 0; i < 3; i++) {
      const l = createGlueLayer(p);
      l.glue = (['pva', 'glitter-glue', 'hot-glue'] as GlueTypeId[])[i];
      l.seed = 90 + i;
      l.strokes = [{ points: strokePts(15, 60 + i * 40, 110, 62 + i * 40, 4), widthMm: 4 }];
      p.layers.push(l);
    }
    const { engine } = await import('../../engine/Engine');
    const { GLKit } = await import('../../render/glkit');
    const { Renderer } = await import('../../render/Renderer');
    const { createGluePass, glueTimings } = await import('../../glue/gluePass');
    engine.setProject(p);
    await engine.whenIdle();
    const input = engine.renderInput(p);
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: true })!;
    const kit = new GLKit(gl);
    const r = new Renderer(kit, createGluePass(kit));
    // &warm=1: Renderer.warmUp() first (glue programs compiled in parallel + primed), as the editor does
    let warmMs = -1;
    if (num(params, 'warm', 0)) {
      const tw = performance.now();
      await r.warmUp();
      warmMs = performance.now() - tw;
      const err = gl.getError();
      console.log(`PERF warmUp ${warmMs.toFixed(0)} ms, gl error 0x${err.toString(16)}, glue ${JSON.stringify(Object.fromEntries(Object.entries(glueTimings).map(([k, v]) => [k, Math.round(v)])))}`);
    }
    const sync = (tex: WebGLTexture) => {
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteFramebuffer(fb);
    };
    const scale = num(params, 'pscale', 1);
    let t0 = performance.now();
    sync(r.render(input, scale).texture);
    const first = performance.now() - t0;
    console.log('PERF glue timings ' + JSON.stringify(Object.fromEntries(Object.entries(glueTimings).map(([k, v]) => [k, Math.round(v)]))));
    const times: number[] = [];
    for (let i = 0; i < 10; i++) {
      r.invalidate();
      t0 = performance.now();
      sync(r.render(input, scale).texture);
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    const label = `glue perf @ scale ${scale}: ${warmMs >= 0 ? `warmUp ${warmMs.toFixed(0)} ms, ` : ''}first ${first.toFixed(0)} ms (upload+${warmMs >= 0 ? '' : 'compile+'}maps), median ${times[times.length >> 1].toFixed(1)} ms, min ${times[0].toFixed(1)} ms`;
    console.log('PERF ' + label);
    r.dispose();
    return [{ label, project: p }];
  },

  /**
   * Replica of the editor's demo card (ui/panels/demo.ts, diorama style): masking tape bridging a
   * raised tree, a PVA brush smear on dark card. &style=<id> to re-skin, &crop=1 for a close-up grid.
   */
  async 'glue-demo'(params) {
    (globalThis as { __glueTapeDebug?: number }).__glueTapeDebug = num(params, 'tdebug', 0);
    // &across=<slope>: override the tape tent's stiffness across the width (debug)
    (globalThis as { __glueTentAcross?: number }).__glueTentAcross = params.get('across') ? num(params, 'across', 0.14) : undefined;
    const p = createProject({ styleId: params.get('style') ?? 'diorama', name: 'Demo card' });
    p.id = 'scene_glue_demo';
    const W = p.canvas.widthPx, H = p.canvas.heightPx;
    const [orn, tree] = await Promise.all([ornamentPhoto(), treePhoto()]);
    for (const a of [orn.image, orn.mask, tree.image, tree.mask]) p.assets[a.id] = a;
    const moon = createShapeLayer(p, 'moon', '#f4d35e');
    moon.transform = { ...moon.transform, x: W * 0.22, y: H * 0.13, scale: 0.45, rotation: -0.25 };
    p.layers.push(moon);
    const star = createShapeLayer(p, 'star', '#e8b23a');
    star.transform = { ...star.transform, x: W * 0.74, y: H * 0.17, scale: 0.55 };
    p.layers.push(star);
    const t = createImageLayer(p, { sourceAssetId: tree.image.id, maskAssetId: tree.mask.id, crop: { x: 0, y: 0, w: 900, h: 900 }, fitFraction: 0.68, name: 'Christmas tree' });
    t.transform = { ...t.transform, x: W * 0.44, y: H * 0.53 };
    p.layers.push(t);
    const o = createImageLayer(p, { sourceAssetId: orn.image.id, maskAssetId: orn.mask.id, crop: { x: 0, y: 0, w: 900, h: 900 }, fitFraction: 0.34, name: 'Bauble' });
    o.transform = { ...o.transform, x: W * 0.72, y: H * 0.66, rotation: 0.2 };
    p.layers.push(o);
    const tape = createTapeLayer(p, W * 0.72, H * 0.51, -0.35);
    tape.tape = (params.get('tape') as TapeKind | null) ?? 'masking';
    tape.color = params.get('tapec') ?? '#e6d3a3';
    tape.lengthMm = 34;
    tape.widthMm = 16;
    tape.seed = num(params, 'tseed', tape.seed);
    p.layers.push(tape);
    const txt = createTextLayer(p, 'MERRY XMAS');
    txt.sizeMm = fitLetteringSize(p, txt.text, txt.letterSpacing, 14, 0.9);
    txt.transform = { ...txt.transform, x: W / 2, y: H * 0.87 };
    p.layers.push(txt);
    const glue = createGlueLayer(p);
    glue.glue = (params.get('glue') as GlueTypeId | null) ?? 'pva';
    const gx = W * 0.2, gy = H * 0.78;
    glue.strokes = [{ widthMm: num(params, 'gw', 9), points: [[gx, gy], [gx + mm(6), gy - mm(3)], [gx + mm(14), gy - mm(2)], [gx + mm(20), gy - mm(6)]] }];
    p.layers.splice(2, 0, glue);
    return p;
  },

  /**
   * Multi-piece mess scaling: lettering (one piece per letter + backing) next to a single piece of
   * about the same total size, per glue type. &glue=<type>, &mess=<m> (default 0.8).
   */
  'glue-word'(params) {
    const only = params.get('glue');
    const glues = only ? (only.split(',') as GlueTypeId[]) : (['glue-stick', 'rubber-cement', 'glitter-glue', 'hot-glue', 'foam-pads', 'pva'] as GlueTypeId[]);
    const mess = num(params, 'mess', 0.8);
    const out: { label: string; project: Project }[] = [];
    for (const g of glues) {
      const p = card(params, 150, 60, `word_${g}`);
      const txt = createTextLayer(p, params.get('text') ?? 'NOEL');
      txt.sizeMm = num(params, 'tsize', 22);
      txt.transform = { ...txt.transform, x: mm(48), y: mm(30) };
      setLook(txt, { glue: { type: g, amount: 0.7, mess, lift: 0.3 } });
      p.layers.push(txt);
      const s = shapePiece(p, 'rect', '#c8302c', 30, 118, 30, 0.04, 4242);
      s.width = mm(54);
      s.height = mm(24);
      setLook(s, { glue: { type: g, amount: 0.7, mess, lift: 0.3 } });
      p.layers.push(s);
      out.push({ label: `${g}, mess ${mess}: lettering vs one piece`, project: p });
    }
    return out;
  },

  async 'glue-card'(params) {
    const p = card(params, 127, 178, 'card');
    p.background = { ...p.background, color: params.get('bgc') ?? '#24533a' };
    const tree = await treePhoto();
    p.assets[tree.image.id] = tree.image;
    p.assets[tree.mask.id] = tree.mask;
    const orn = await ornamentPhoto();
    p.assets[orn.image.id] = orn.image;
    p.assets[orn.mask.id] = orn.mask;
    const W = p.canvas.widthPx, H = p.canvas.heightPx;
    const t = createImageLayer(p, { sourceAssetId: tree.image.id, maskAssetId: tree.mask.id, crop: { x: 0, y: 0, w: 900, h: 900 }, fitFraction: 0.75 });
    t.transform = { ...t.transform, x: W * 0.5, y: H * 0.45, rotation: -0.03 };
    setLook(t, { cut: { tool: 'scissors', skill: 0.5, marginMm: 2, marginFill: 'paper' }, paper: { type: 'printer', printMode: 'inkjet' }, glue: { type: 'pva', amount: 0.75, mess: 0.7, lift: 0.3 } });
    p.layers.push(t);
    const o = createImageLayer(p, { sourceAssetId: orn.image.id, maskAssetId: orn.mask.id, crop: { x: 0, y: 0, w: 800, h: 800 }, fitFraction: 0.3 });
    o.transform = { ...o.transform, x: W * 0.27, y: H * 0.8, rotation: 0.2 };
    setLook(o, { cut: { tool: 'scissors', skill: 0.4, marginMm: 1.5, marginFill: 'paper' }, paper: { type: 'printer', printMode: 'inkjet' }, glue: { type: 'hot-glue', amount: 0.7, mess: 0.8, lift: 0.2 } });
    o.elevationMm = 0.8;
    p.layers.push(o);
    const star = shapePiece(p, 'star', '#e8b23a', 30, 100, 30, 0.2, 77);
    setLook(star, { glue: { type: 'glitter-glue', amount: 0.7, mess: 0.8, lift: 0.2 } });
    p.layers.push(star);
    const gift = shapePiece(p, 'gift', '#c8302c', 30, 96, 150, -0.1, 78);
    setLook(gift, { glue: { type: 'tape-corners', amount: 0.6, mess: 0.3, lift: 0.4 } });
    p.layers.push(gift);
    const tp = createTapeLayer(p, mm(64), mm(12), -0.08);
    tp.tape = 'washi';
    tp.color = '#f2b8c0';
    tp.lengthMm = 70;
    tp.widthMm = 15;
    tp.seed = 4;
    p.layers.push(tp);
    const gl = createGlueLayer(p);
    gl.glue = 'glue-stick';
    gl.seed = 9;
    gl.strokes = [{ points: strokePts(14, 160, 60, 172, 2), widthMm: 16 }];
    p.layers.splice(0, 0, gl);
    return p;
  },
};
