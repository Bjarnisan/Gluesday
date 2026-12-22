/** Tape and craft things as flat shapes on the card: how much light they stop. (Glue is drawn from its own maps, pass.ts.) */
import { craftRings, threadStrokes } from '../craftbox/model';
import { PUNCT_ID } from '../craftbox/pins';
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
  // holes stop nothing (their light is painted by paintShine)
  if (l.kind === 'craft' && l.craft === 'pins') return [];
  // thread stops little light, and only where it lies
  if (l.kind === 'craft' && l.craft === 'thread') return threadStrokes(l, k).map((s) => ({ rings: [at(strokeOutline(s, (l.sizeMm / 2) * k))], rgb: [0.12, 0.12, 0.12] }));
  // a button, eyes, wool: nothing comes through
  if (l.kind === 'craft') return [{ rings: craftRings(p, l, k).map(at), rgb: [0, 0, 0] }];
  return [];
}

interface Cover {
  box: [number, number, number, number];
  rings: Vec2[][];
  /** Holes this piece has of its own, card px (a hole under it shines only through one of these). */
  own: Vec2[];
}

const covers = (c: Cover, x: number, y: number): boolean => {
  if (x < c.box[0] || y < c.box[1] || x > c.box[2] || y > c.box[3]) return false;
  let yes = false;
  for (const r of c.rings)
    for (let i = 0, j = r.length - 1; i < r.length; j = i++)
      if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) yes = !yes;
  return yes;
};

/** Everything that is glued over the card, for the holes under it. */
function coversOf(p: Project, layers: readonly RenderLayer[]): Cover[] {
  const k = p.canvas.dpi / 25.4;
  const out: Cover[] = [];
  for (const { layer: l, built, layerMatrix: m } of layers) {
    let rings: Vec2[][] = [];
    if (l.kind === 'craft') {
      if (l.craft === 'pins' || l.craft === 'thread') continue;
      const at = layerMatrix(l, null);
      rings = craftRings(p, l, k).map((r) => r.map(([x, y]) => mat3Apply(at, x, y) as Vec2));
    } else if (l.kind === 'image' || l.kind === 'shape' || l.kind === 'text') rings = (built?.pieces ?? []).filter((pc) => !pc.ink).flatMap((pc) => pc.rings.map((r) => r.map(([x, y]) => mat3Apply(m, x, y) as Vec2)));
    if (!rings.length) continue;
    const box: Cover['box'] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const r of rings) for (const [x, y] of r) (box[0] = Math.min(box[0], x)), (box[1] = Math.min(box[1], y)), (box[2] = Math.max(box[2], x)), (box[3] = Math.max(box[3], y));
    const at = layerMatrix(l, null);
    const own: Vec2[] = [];
    for (const h of Object.values(l.punctures ?? {})) for (let i = 0; i < h.length; i += 3) own.push(mat3Apply(at, h[i], h[i + 1]) as Vec2);
    out.push({ box, rings, own });
  }
  return out;
}

/** A soft round glow, drawn once and laid at every hole. */
function glowStamp(): OffscreenCanvas {
  const c = new OffscreenCanvas(64, 64);
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgb(96,96,96)');
  grad.addColorStop(0.28, 'rgb(58,58,58)');
  grad.addColorStop(0.6, 'rgb(20,20,20)');
  grad.addColorStop(1, 'rgb(0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return c;
}

/**
 * The light that comes through holes, on black over the whole card (square roots, as paintFlat): a bright core as big as
 * the hole and a small glow round it; null when nothing is pricked. A hole in the card that something was glued over
 * afterwards is dark, unless the pin went through that too.
 */
export function paintShine(p: Project, layers: readonly RenderLayer[]): OffscreenCanvas | null {
  const holed = layers.filter((r) => r.built?.craft?.holes && !r.layer.id.endsWith(PUNCT_ID));
  if (!holed.length) return null;
  const { widthPx: W, heightPx: H } = p.canvas;
  const k = Math.min(1, 2400 / Math.max(W, H));
  const c = new OffscreenCanvas(Math.max(1, Math.round(W * k)), Math.max(1, Math.round(H * k)));
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  // (the lighter of two, never their sum: holes that lie close must not add up to an open window)
  g.globalCompositeOperation = 'lighten';
  g.setTransform(c.width / W, 0, 0, c.height / H, 0, 0);
  const over = holed.some((r) => r.layer.kind === 'craft' && r.layer.craft === 'pins') ? coversOf(p, layers) : [];
  const near = (0.6 * p.canvas.dpi) / 25.4;
  const stamp = glowStamp();
  const lit: number[] = [];
  for (const { layer, built, layerMatrix: m } of holed) {
    const holes = built!.craft!.holes!;
    // (sprites are in build px: the layer's matrix takes those to the card)
    const size = Math.hypot(m[0], m[1]);
    const pricked = layer.kind === 'craft' && layer.craft === 'pins';
    for (let i = 0; i < holes.length; i += 3) {
      const [x, y] = mat3Apply(m, holes[i], holes[i + 1]);
      const r = holes[i + 2] * size;
      if (pricked && over.some((cv) => covers(cv, x, y) && !cv.own.some(([u, v]) => Math.hypot(u - x, v - y) < r + near))) continue;
      lit.push(x, y, r);
    }
  }
  for (let i = 0; i < lit.length; i += 3) {
    const s = lit[i + 2] * 4.2;
    g.drawImage(stamp, lit[i] - s, lit[i + 1] - s, 2 * s, 2 * s);
  }
  // the hole itself: not quite full, so that it grows brighter near the flame and lives with its flicker
  g.fillStyle = 'rgb(118,118,118)';
  g.beginPath();
  for (let i = 0; i < lit.length; i += 3) {
    g.moveTo(lit[i] + lit[i + 2], lit[i + 1]);
    g.arc(lit[i], lit[i + 1], lit[i + 2], 0, 2 * Math.PI);
  }
  g.fill();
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
