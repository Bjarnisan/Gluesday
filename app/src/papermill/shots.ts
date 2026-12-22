/**
 * EXPERIMENT (paper mill): everything the normal renderer photographs for the mill: the papers the scraps are cut
 * from, the two cards, the table, and the pulled sheet as a piece of the pipeline.
 */
import { engine } from '../engine/Engine';
import { createProject, createShapeLayer, createTextLayer } from '../model/factory';
import type { CutToolId, GlueTypeId, Layer, LookOverrides, PaperTypeId, Project, ShapeLayer, Vec2 } from '../model/types';
import { MILLED, registerSheet } from './material';
import { holes, type Sheet } from './sheet';
import type { Pt } from './pulp';

export const DPI = 300;
export const mm = (v: number): number => Math.round((v * DPI) / 25.4);
/** Pixels per mm of a picture exported at scale 0.5. */
export const RES = DPI / 25.4 / 2;

export function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return [c, c.getContext('2d', { willReadFrequently: true })!];
}

export function card(id: string, w: number, h: number, colour: string, paper: PaperTypeId = 'cardstock'): Project {
  const p = createProject({ styleId: 'cutglue', sizeMm: { w, h }, dpi: DPI });
  p.id = `mill_${id}`;
  p.background = { ...p.background, color: colour, imageAssetId: null, paper: { ...p.background.paper, type: paper, tint: null } };
  p.finish = { mode: 'clean', vignette: 0, grain: 0, showSurface: false };
  p.lighting = { ...p.lighting, azimuthDeg: 125, elevationDeg: 38, softness: 0.35, ambient: 0.4, intensity: 1 };
  delete p.lighting.rig;
  return p;
}

export function look(l: Layer, o: LookOverrides): void {
  l.look = { cut: { ...l.look.cut, ...o.cut }, paper: { ...l.look.paper, ...o.paper }, glue: { ...l.look.glue, ...o.glue } };
}

export function piece(p: Project, id: string, colour: string, o: { x: number; y: number; pts?: Vec2[]; shape?: ShapeLayer['shape']; w?: number; h?: number; rot?: number; paper?: PaperTypeId; tool?: CutToolId; skill?: number; glue?: GlueTypeId; lift?: number; rough?: number }): ShapeLayer {
  const s = createShapeLayer(p, o.pts ? 'polygon' : (o.shape ?? 'rect'), colour);
  s.id = id;
  s.seed = [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % 100000;
  if (o.pts) {
    s.points = o.pts;
    const xs = o.pts.map((q) => q[0]), ys = o.pts.map((q) => q[1]);
    s.width = Math.max(...xs) - Math.min(...xs);
    s.height = Math.max(...ys) - Math.min(...ys);
  } else {
    s.width = mm(o.w ?? 30);
    s.height = mm(o.h ?? o.w ?? 30);
  }
  s.transform = { x: mm(o.x), y: mm(o.y), rotation: o.rot ?? 0, scale: 1, flipX: false };
  look(s, {
    cut: { tool: o.tool ?? 'scissors', skill: o.skill ?? 0.8, marginMm: 0, ...(o.rough === undefined ? {} : { roughness: o.rough }) },
    paper: { type: o.paper ?? 'construction', printMode: 'none', wrinkle: 0, aging: 0 },
    glue: { type: o.glue ?? 'glue-stick', amount: 0.4, mess: 0, lift: o.lift ?? 0.1 },
  });
  p.layers.push(s);
  return s;
}

export async function shoot(p: Project, scale = 0.5): Promise<HTMLCanvasElement> {
  engine.setProject(p);
  await engine.whenIdle();
  const bmp = await createImageBitmap(await engine.exportPng(scale));
  const [c, g] = canvas(bmp.width, bmp.height);
  g.drawImage(bmp, 0, 0);
  bmp.close();
  return c;
}

/** A whole sheet of one paper, to cut scraps from. */
export async function swatch(colour: string, paper: PaperTypeId, text?: { font: string; colour: string; size: number; lines: string[] }): Promise<HTMLCanvasElement> {
  const c = await shoot(card(`sw_${paper}_${colour.slice(1)}`, 90, 90, colour, paper));
  if (text) {
    const g = c.getContext('2d')!;
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = text.colour;
    g.font = `${text.size * RES}px ${text.font}`;
    for (let i = 0, y = 0; y < c.height; i++, y += text.size * RES * 1.3) g.fillText(text.lines[i % text.lines.length], 2 * RES, y + text.size * RES);
  }
  return c;
}

/** The finished card: the one the red fleck comes from. */
export async function goodCard(): Promise<HTMLCanvasElement> {
  const p = card('good', 90, 126, '#f3ecd9');
  piece(p, 'g_tree', '#2f6b45', { x: 45, y: 62, pts: [[0, -mm(36)], [mm(24), -mm(2)], [mm(11), -mm(5)], [mm(32), mm(30)], [-mm(32), mm(30)], [-mm(11), -mm(5)], [-mm(24), -mm(2)]] });
  piece(p, 'g_trunk', '#8a5a34', { x: 45, y: 97, w: 11, h: 12, paper: 'kraft' });
  piece(p, 'g_star', '#e3b23c', { x: 45, y: 24, shape: 'star', w: 18 });
  for (const [i, x, y] of [[0, 38, 56], [1, 54, 70], [2, 36, 83], [3, 56, 87]] as const) piece(p, `g_dot${i}`, '#c0282d', { x, y, shape: 'circle', w: 8 });
  const t = createTextLayer(p, 'MERRY');
  t.transform = { ...t.transform, x: mm(45), y: mm(112) };
  t.id = 'g_text';
  p.layers.push(t);
  return shoot(p);
}

/** The failed card: crooked, hacked about, too much glue. */
export async function badCard(): Promise<HTMLCanvasElement> {
  const p = card('bad', 90, 126, '#e9e1cc');
  piece(p, 'b_tree', '#3d7d5a', { x: 36, y: 56, pts: [[mm(4), -mm(34)], [mm(30), mm(22)], [-mm(22), mm(30)]], skill: 0, rot: 0.34, glue: 'pva' });
  piece(p, 'b_sock', '#2b5fa8', { x: 66, y: 44, w: 26, h: 34, skill: 0, rot: -0.5, glue: 'pva' });
  piece(p, 'b_ball', '#c0282d', { x: 55, y: 88, shape: 'circle', w: 25, skill: 0.05, glue: 'pva' });
  const t = createTextLayer(p, 'XMSA');
  t.transform = { ...t.transform, x: mm(42), y: mm(108), rotation: -0.17 };
  t.id = 'b_text';
  look(t, { cut: { skill: 0 } });
  p.layers.push(t);
  return shoot(p);
}

// ---------------- the pulled sheet in the pipeline ----------------

export const FELT = '#8b877c';

/** A ring in mm on the sheet (from its top left) -> layer points round a layer placed at the sheet point `at`. */
export const toLayer = (ring: readonly Pt[], at: Pt): Vec2[] => ring.map(([x, y]) => [mm(x - at[0]), mm(y - at[1])] as Vec2);

/** The sheet with its deckle (and, badly made, its holes) as one piece at (x, y) mm of `p`. */
export function sheetPiece(p: Project, id: string, s: Sheet, x: number, y: number, o: { buckle?: number; rot?: number; skill?: number } = {}): ShapeLayer {
  const at: Pt = [s.w / 2, s.h / 2];
  const pts = toLayer(s.outline, at);
  // a hole is a slit in from the last corner and round it the other way
  if ((o.skill ?? 1) < 0.5)
    for (const h of holes(s)) {
      const back = pts[pts.length - 1];
      const inner = toLayer([...h, h[0]].reverse(), at);
      pts.push(...inner, [inner[inner.length - 1][0] + 1, inner[inner.length - 1][1]], [back[0] + 1, back[1]]);
    }
  const l = piece(p, id, '#ffffff', { x, y, pts, rot: o.rot, tool: 'torn', skill: 0.9, rough: 0.04, lift: 0.05 });
  look(l, { paper: registerSheet(id, s, at, o.buckle ?? 0), cut: { coreWidth: 0.15 } as LookOverrides['cut'] });
  return l;
}

/** A shape cut from the sheet at sheet point `at`, glued at (x, y) mm of `p`. */
export function cutFromSheet(p: Project, id: string, s: Sheet, ring: readonly Pt[], at: Pt, x: number, y: number, rot = 0): ShapeLayer {
  const l = piece(p, id, '#ffffff', { x, y, pts: toLayer(ring, at), rot, tool: 'scissors', skill: 0.85 });
  look(l, { paper: registerSheet(id, s, at, 0) });
  return l;
}

/** A sheet lying on felt, photographed. */
export async function onFelt(id: string, s: Sheet, o: { buckle?: number; skill?: number; scale?: number; w?: number; h?: number } = {}): Promise<HTMLCanvasElement> {
  const w = o.w ?? s.w + 24, h = o.h ?? s.h + 24;
  const p = card(`felt_${id}`, w, h, FELT, 'construction');
  sheetPiece(p, id, s, w / 2, h / 2, { buckle: o.buckle, skill: o.skill });
  return shoot(p, o.scale ?? 0.5);
}

export { MILLED };

