/**
 * EXPERIMENT (paper cat): every cat piece is made by the app itself (cut, paper grain, white core, light), once, on a
 * sheet; each is then lifted off the sheet along its own cut outline and kept as a sprite.
 */
import { Engine, layerMatrix } from '../engine/Engine';
import { createProject, createShapeLayer } from '../model/factory';
import { DEFAULT_CAPTURE } from '../model/capture';
import { mat3Apply } from '../render/glkit';
import type { Project, ShapeLayer } from '../model/types';
import type { PartDef } from './shapes';

export interface Sprite {
  img: OffscreenCanvas;
  /** The joint, in sprite px. */
  ax: number;
  ay: number;
}
export type Sprites = Map<string, Sprite>;

let own: Engine | null = null;
/** A second engine on a hidden canvas: the card on screen and its undo history are never touched. */
export async function studio(): Promise<Engine> {
  if (!own) {
    const c = document.createElement('canvas');
    c.width = c.height = 16;
    c.style.cssText = 'position:fixed;left:-10000px;width:16px;height:16px';
    document.body.appendChild(c);
    own = new Engine();
    own.attach(c);
  }
  await document.fonts.ready;
  await own.whenWarm();
  return own;
}

export const DPI = 150;
const MM = 25.4 / DPI;

export function blankCard(widthPx: number, heightPx: number): Project {
  const p = createProject({ sizeMm: { w: widthPx * MM, h: heightPx * MM }, dpi: DPI });
  p.finish = {
    ...p.finish, mode: 'clean', showSurface: false, vignette: 0, grain: 0, handling: 0,
    capture: { ...structuredClone(DEFAULT_CAPTURE), mode: 'clean' },
  };
  return p;
}

export function partLayer(p: Project, d: PartDef, x: number, y: number, skill: number, seed: number): ShapeLayer {
  const l = createShapeLayer(p, 'polygon', d.color);
  l.points = d.pts;
  const xs = d.pts.map((q) => q[0]), ys = d.pts.map((q) => q[1]);
  l.width = Math.max(...xs) - Math.min(...xs);
  l.height = Math.max(...ys) - Math.min(...ys);
  l.transform = { x, y, rotation: 0, scale: 1, flipX: false };
  l.seed = seed;
  const cutSkill = d.cut === 'hand' ? skill : d.cut === 'small' ? Math.max(0.45, skill) : 1;
  l.look = {
    cut: { tool: d.cut === 'fine' ? 'laser' : 'scissors', skill: cutSkill, marginMm: 0, roughness: 0, seed },
    paper: { type: d.paper ?? (skill < 0.4 ? 'construction' : 'cardstock'), tint: d.paper ? d.color : null, printMode: 'none', wrinkle: 0, aging: 0 },
    glue: { type: 'glue-stick', amount: 0.3, mess: 0, lift: 0 },
  };
  return l;
}

/** Renders the parts on sheets and cuts them out as sprites. */
export async function makeSprites(parts: PartDef[], skill: number): Promise<Sprites> {
  const engine = await studio();
  const W = 1800, GAP = 36;
  const p = blankCard(W, 1400);
  p.background = { ...p.background, color: '#777777' };
  let x = GAP, y = GAP, row = 0;
  parts.forEach((d, i) => {
    const xs = d.pts.map((q) => q[0]), ys = d.pts.map((q) => q[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    if (x + (x1 - x0) + GAP > W) (x = GAP), (y += row + GAP), (row = 0);
    p.layers.push(partLayer(p, d, x - x0, y - y0, skill, 11 + i));
    x += x1 - x0 + GAP;
    row = Math.max(row, y1 - y0);
  });
  engine.setProject(p);
  await engine.whenIdle();
  const sheet = await createImageBitmap(await engine.exportPng(1));
  const k = sheet.width / W;
  const out: Sprites = new Map();
  parts.forEach((d, i) => {
    const layer = p.layers[i];
    const built = engine.builder.latest(layer.id);
    if (!built) return;
    const m = layerMatrix(layer, built);
    const rings = built.pieces.flatMap((pc) => pc.rings.map((r) => r.map(([a, b]) => mat3Apply(m, a, b))));
    const all = rings.flat();
    if (!all.length) return;
    const bx = Math.floor(Math.min(...all.map((q) => q[0]))) - 2, by = Math.floor(Math.min(...all.map((q) => q[1]))) - 2;
    const bw = Math.ceil(Math.max(...all.map((q) => q[0]))) + 2 - bx, bh = Math.ceil(Math.max(...all.map((q) => q[1]))) + 2 - by;
    const img = new OffscreenCanvas(bw, bh);
    const g = img.getContext('2d')!;
    g.beginPath();
    for (const r of rings) {
      r.forEach(([a, b], j) => (j ? g.lineTo(a - bx, b - by) : g.moveTo(a - bx, b - by)));
      g.closePath();
    }
    g.clip('evenodd');
    g.drawImage(sheet, bx * k, by * k, bw * k, bh * k, 0, 0, bw, bh);
    out.set(d.id, { img, ax: layer.transform.x - bx, ay: layer.transform.y - by });
  });
  return out;
}
