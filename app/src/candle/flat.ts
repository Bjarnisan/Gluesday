/** Tape, glue smears and craft things as flat shapes on the card: how much light they stop, how much a smear lets more through. */
import { craftRings } from '../craftbox/model';
import { layerMatrix } from '../engine/Engine';
import { strokeOutline } from '../engine/layerGeometry';
import { tapeOutline, tapePose } from '../glue/tapePose';
import { TAPE_T } from '../model/transmission';
import type { Layer, Project, Vec2 } from '../model/types';
import { mat3Apply, type Mat3 } from '../render/glkit';
import { GLUE_TRANSLUCENCY, clamp, hexToRgb } from '../render/util';

export interface FlatShape {
  rings: Vec2[][];
  /** Linear light that is let through (stop) or added (gain, as a share of what already comes through). */
  rgb: [number, number, number];
  gain: boolean;
}

/** Glue between or on sheets fills the pores; the measured rise of a pasted sheet, as a share of what it let through dry. */
export const GLUE_GAIN = 1.1;

export function flatShapes(p: Project, l: Layer): FlatShape[] {
  const k = p.canvas.dpi / 25.4;
  const m: Mat3 = layerMatrix(l, null);
  const at = (r: readonly (readonly number[])[]): Vec2[] => r.map(([x, y]) => mat3Apply(m, x, y) as Vec2);
  const op = clamp(l.opacity ?? 1, 0, 1);
  if (l.kind === 'tape') {
    const ring = at(tapeOutline(tapePose(l), l.lengthMm, l.widthMm).map(([x, y]) => [x * k, y * k]));
    const T = TAPE_T[l.tape];
    const c = hexToRgb(l.color).map((v) => 1 - op + op * T * Math.pow(Math.min(1, Math.pow(v, 2.2) / 0.9), 0.5));
    return [{ rings: [ring], rgb: [c[0], c[1], c[2]], gain: false }];
  }
  if (l.kind === 'glue') {
    const g = GLUE_GAIN * GLUE_TRANSLUCENCY[l.glue] * op;
    return g > 0 ? l.strokes.map((s): FlatShape => ({ rings: [at(strokeOutline(s.points, (s.widthMm * k) / 2))], rgb: [g, g, g], gain: true })).filter((s) => s.rings[0].length > 2) : [];
  }
  // a button, eyes, wool: nothing comes through
  if (l.kind === 'craft') return [{ rings: craftRings(p, l, k).map(at), rgb: [0, 0, 0], gain: false }];
  return [];
}

/** Painted over the whole card, square roots of the values so that 8 bits hold the dark ones; null when there is nothing. */
export function paintFlat(p: Project, layers: readonly Layer[], what: 'stop' | 'gain' | 'cover'): OffscreenCanvas | null {
  const shapes = layers.flatMap((l) => flatShapes(p, l)).filter((s) => (what === 'gain' ? s.gain : !s.gain));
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
