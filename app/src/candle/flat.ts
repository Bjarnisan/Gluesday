/** Tape and craft things as flat shapes on the card: how much light they stop. (Glue is drawn from its own maps, pass.ts.) */
import { craftRings, threadStrokes } from '../craftbox/model';
import { layerMatrix } from '../engine/Engine';
import { strokeOutline } from '../engine/layerGeometry';
import type { RenderLayer } from '../render/contracts';
import { tapeOutline, tapePose } from '../glue/tapePose';
import { TAPE_T } from '../model/transmission';
import type { Layer, Project, Vec2 } from '../model/types';
import { mat3Apply, type Mat3 } from '../render/glkit';
import { clamp, hexToRgb } from '../render/util';

export interface FlatShape {
  rings: Vec2[][];
  /** Linear light that is let through. */
  rgb: [number, number, number];
}

export function flatShapes(p: Project, l: Layer): FlatShape[] {
  const k = p.canvas.dpi / 25.4;
  const m: Mat3 = layerMatrix(l, null);
  const at = (r: readonly (readonly number[])[]): Vec2[] => r.map(([x, y]) => mat3Apply(m, x, y) as Vec2);
  const op = clamp(l.opacity ?? 1, 0, 1);
  if (l.kind === 'tape') {
    const ring = at(tapeOutline(tapePose(l), l.lengthMm, l.widthMm).map(([x, y]) => [x * k, y * k]));
    const T = TAPE_T[l.tape];
    const c = hexToRgb(l.color).map((v) => 1 - op + op * T * Math.pow(Math.min(1, Math.pow(v, 2.2) / 0.9), 0.5));
    return [{ rings: [ring], rgb: [c[0], c[1], c[2]] }];
  }
  // thread stops little light, and only where it lies
  if (l.kind === 'craft' && l.craft === 'thread') return threadStrokes(l, k).map((s) => ({ rings: [at(strokeOutline(s, (l.sizeMm / 2) * k))], rgb: [0.12, 0.12, 0.12] }));
  // a button, eyes, wool: nothing comes through
  if (l.kind === 'craft') return [{ rings: craftRings(p, l, k).map(at), rgb: [0, 0, 0] }];
  return [];
}

/** The light that comes through needle holes, white on black over the whole card; null when nothing is pricked. */
export function paintShine(p: Project, layers: readonly RenderLayer[]): OffscreenCanvas | null {
  const pricked = layers.filter((r) => r.built?.craft?.holes);
  if (!pricked.length) return null;
  const { widthPx: W, heightPx: H } = p.canvas;
  const k = Math.min(1, 1600 / Math.max(W, H));
  const c = new OffscreenCanvas(Math.max(1, Math.round(W * k)), Math.max(1, Math.round(H * k)));
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'lighter';
  const r = (0.45 * p.canvas.dpi) / 25.4;
  for (const { built, layerMatrix: m } of pricked) {
    const holes = built!.craft!.holes!;
    g.setTransform(c.width / W, 0, 0, c.height / H, 0, 0);
    g.fillStyle = '#c8c8c8';
    g.beginPath();
    for (let i = 0; i < holes.length; i += 2) {
      // (sprites are in build px: the layer's matrix takes those to the card)
      const [x, y] = mat3Apply(m, holes[i], holes[i + 1]);
      g.moveTo(x + r, y);
      g.arc(x, y, r, 0, 2 * Math.PI);
    }
    g.fill();
  }
  return c;
}

/** Painted over the whole card, square roots of the values so that 8 bits hold the dark ones; null when there is nothing. */
export function paintFlat(p: Project, layers: readonly Layer[], what: 'stop' | 'cover'): OffscreenCanvas | null {
  const shapes = layers.flatMap((l) => flatShapes(p, l));
  if (!shapes.length) return null;
  const { widthPx: W, heightPx: H } = p.canvas;
  const k = Math.min(1, 1600 / Math.max(W, H));
  const c = new OffscreenCanvas(Math.max(1, Math.round(W * k)), Math.max(1, Math.round(H * k)));
  const g = c.getContext('2d')!;
  g.fillStyle = what === 'stop' ? '#fff' : '#000';
  g.fillRect(0, 0, c.width, c.height);
  if (what === 'stop') g.globalCompositeOperation = 'multiply';
  g.setTransform(c.width / W, 0, 0, c.height / H, 0, 0);
  for (const s of shapes) {
    g.beginPath();
    for (const r of s.rings) {
      r.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.closePath();
    }
    g.fillStyle = what === 'cover' ? '#fff' : `rgb(${s.rgb.map((v) => Math.round(255 * Math.sqrt(clamp(v, 0, 1)))).join()})`;
    g.fill('evenodd');
  }
  return c;
}
