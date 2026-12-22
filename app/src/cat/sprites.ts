/**
 * The paper cat: every cat piece is made by the app itself (cut, paper grain, white core, light), once; each is
 * lifted off its sheet along its own cut outline and kept as a sprite.
 */
import { layerMatrix } from '../engine/Engine';
import { createOffscreenEngine } from '../engine/offscreen';
import type { Engine } from '../engine/Engine';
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

export const DPI = 150;
const MM = 25.4 / DPI;

function blankCard(widthPx: number, heightPx: number): Project {
  const p = createProject({ sizeMm: { w: widthPx * MM, h: heightPx * MM }, dpi: DPI });
  p.finish = {
    ...p.finish, mode: 'clean', showSurface: false, vignette: 0, grain: 0, handling: 0,
    capture: { ...structuredClone(DEFAULT_CAPTURE), mode: 'clean' },
  };
  return p;
}

function partLayer(p: Project, d: PartDef, x: number, y: number, skill: number, seed: number): ShapeLayer {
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
    paper: { type: skill < 0.4 ? 'construction' : 'cardstock', tint: null, printMode: 'none', wrinkle: 0, aging: 0 },
    glue: { type: 'glue-stick', amount: 0.3, mess: 0, lift: 0 },
  };
  return l;
}

/** Waits for a moment in which nobody would notice a short stall. */
export type Pause = () => Promise<void>;

/**
 * Renders the parts on sheets and cuts them out as sprites. Normally one at a time, each on a small sheet of its own, with a
 * pause before every heavier step, so that no step holds the program for long. When `atOnce` says someone is waiting, the
 * rest go on one big sheet, which is much quicker.
 */
export async function makeSprites(parts: PartDef[], skill: number, pause: Pause = async () => {}, atOnce: () => boolean = () => false): Promise<Sprites> {
  await document.fonts.ready;
  await pause();
  // an engine of its own: the card on screen and its undo history are never touched; freed again when the pieces are cut
  const off = createOffscreenEngine();
  try {
    await off.engine.whenWarm();
    const out: Sprites = new Map();
    for (let i = 0; i < parts.length; ) {
      await pause();
      const n = atOnce() ? parts.length - i : 1;
      await cut(off.engine, parts.slice(i, i + n), skill, 11 + i, pause, out);
      i += n;
    }
    return out;
  } finally {
    off.dispose();
  }
}

/** A single part's sheet stays one size, so the renderer keeps its buffers from piece to piece. */
const SHEET = 420, BIG_W = 1800, BIG_H = 1400, GAP = 36;

const boundsOf = (d: PartDef): { x0: number; x1: number; y0: number; y1: number } => {
  const xs = d.pts.map((q) => q[0]), ys = d.pts.map((q) => q[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
};

async function cut(engine: Engine, parts: PartDef[], skill: number, seed: number, pause: Pause, out: Sprites): Promise<void> {
  const one = parts.length === 1 ? boundsOf(parts[0]) : null;
  const W = one ? Math.max(SHEET, Math.ceil(one.x1 - one.x0) + 2 * GAP) : BIG_W;
  const H = one ? Math.max(SHEET, Math.ceil(one.y1 - one.y0) + 2 * GAP) : BIG_H;
  const p = blankCard(W, H);
  p.background = { ...p.background, color: '#777777' };
  let x = GAP, y = GAP, row = 0;
  parts.forEach((d, i) => {
    const { x0, x1, y0, y1 } = boundsOf(d);
    if (x + (x1 - x0) + GAP > W) (x = GAP), (y += row + GAP), (row = 0);
    p.layers.push(partLayer(p, d, x - x0, y - y0, skill, seed + i));
    x += x1 - x0 + GAP;
    row = Math.max(row, y1 - y0);
  });
  engine.setProject(p);
  await engine.whenIdle();
  await pause();
  const sheet = await createImageBitmap(await engine.exportPng(1));
  const k = sheet.width / W;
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
  sheet.close();
}
