/**
 * The pictures on the snipping table (canvas 2D): the sheet folding up, the folded packet being cut, the sheet opened
 * out. Looks only; the cut itself is geometry.ts, and the piece on the card is drawn by the app like any other.
 */
import type { Vec2 } from '../model/types';
import { CREASE_UP, layerSlip, pairs, sectorMap, type SnowRecipe, type Snip, type Unfolded, type WedgeMask } from './geometry';

export const STAGE = { w: 560, h: 580 };
const DEG = Math.PI / 180;
const TIP_Y = STAGE.h - 28;

/** Screen px per mm on the folded packet. */
export const packetScale = (sizeMm: number): number => (STAGE.h - 60) / ((sizeMm / 2) * Math.SQRT2);
export const toScreen = (p: readonly number[], s: number): Vec2 => [STAGE.w / 2 + p[1] * s, TIP_Y - p[0] * s];
export const toWedge = (x: number, y: number, s: number): Vec2 => [(TIP_Y - y) / s, (x - STAGE.w / 2) / s];

function rgb(hex: string): [number, number, number] {
  const n = parseInt(/^#?([0-9a-f]{6})$/i.exec(hex)?.[1] ?? 'eeeeee', 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const tone = (hex: string, k: number): string => {
  const c = rgb(hex).map((v) => Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k)));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
};

/** A little fibre over the paper, so it does not look like plastic. */
let grain: HTMLCanvasElement | null = null;
function fibre(g: CanvasRenderingContext2D): void {
  if (!grain) {
    grain = document.createElement('canvas');
    grain.width = grain.height = 256;
    const c = grain.getContext('2d')!;
    let a = 12345;
    const rnd = () => (a = (a * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < 2600; i++) {
      const x = rnd() * 256, y = rnd() * 256, t = rnd() * Math.PI, l = 1 + rnd() * 5;
      c.strokeStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.22)' : 'rgba(60,45,30,0.11)';
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + Math.cos(t) * l, y + Math.sin(t) * l);
      c.stroke();
    }
  }
  g.save();
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = g.createPattern(grain, 'repeat')!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillRect(0, 0, g.canvas.width, g.canvas.height);
  g.restore();
}

/** Outline of one layer (a twelfth of the square), in sheet mm. */
function sectorOutline(k: number, halfSide: number): Vec2[] {
  const out: Vec2[] = [[0, 0]];
  for (let d = 0; d <= 30; d++) {
    const a = (30 * k + d) * DEG;
    const r = halfSide / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
    out.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return out;
}

function path(g: CanvasRenderingContext2D, pts: readonly Vec2[], close = true): void {
  pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
  if (close) g.closePath();
}

const make = (w: number, h: number): HTMLCanvasElement => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

function maskCanvas(width: number, height: number, alpha: (i: number) => number, color: string): HTMLCanvasElement {
  const c = make(width, height);
  const img = new ImageData(width, height);
  const [r, gr, b] = rgb(color);
  for (let i = 0; i < width * height; i++) {
    img.data[i * 4] = r;
    img.data[i * 4 + 1] = gr;
    img.data[i * 4 + 2] = b;
    img.data[i * 4 + 3] = alpha(i);
  }
  c.getContext('2d')!.putImageData(img, 0, 0);
  return c;
}

/** Draws a wedge-grid picture onto the stage. */
function onWedge(g: CanvasRenderingContext2D, img: HTMLCanvasElement, m: WedgeMask, s: number, dpr: number, fall = 0, turn = 0): void {
  g.save();
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.translate(STAGE.w / 2, TIP_Y - 200 + fall);
  g.rotate(turn);
  g.translate(-STAGE.w / 2, -(TIP_Y - 200));
  g.transform(0, -s / m.ppm, s / m.ppm, 0, STAGE.w / 2 + m.y0 * s, TIP_Y - m.x0 * s);
  g.drawImage(img, 0, 0);
  g.restore();
}

export interface PacketPicture {
  recipe: SnowRecipe;
  color: string;
  mask: WedgeMask;
  /** The snip being made (not yet in the mask). */
  live?: Snip | null;
  /** A snip the pointer rests on in the list. */
  glow?: Snip | null;
}

/** The folded packet as it is now. */
export function drawPacket(canvas: HTMLCanvasElement, view: PacketPicture): void {
  const dpr = canvas.width / STAGE.w;
  const g = canvas.getContext('2d')!;
  const { recipe, color, mask } = view;
  const H = recipe.sizeMm / 2;
  const s = packetScale(recipe.sizeMm);
  const paper = make(canvas.width, canvas.height);
  const p = paper.getContext('2d')!;
  p.setTransform(dpr, 0, 0, dpr, 0, 0);
  const slip = layerSlip(recipe.seed, recipe.skill, recipe.sizeMm);
  // the twelve layers, the deepest first; the further down, the more it shows its edge
  [...Array(12).keys()].sort((a, b) => slip[b].dx - slip[a].dx).forEach((k, depth) => {
    const [a, b, c, d, e, f] = sectorMap(k, slip[k]);
    const pts = sectorOutline(k, H).map(([x, y]) => toScreen([a * x + b * y + e, c * x + d * y + f], s));
    const lift = (11 - depth) * 0.45;
    p.beginPath();
    path(p, pts.map(([x, y]) => [x + lift, y + lift * 0.4] as Vec2));
    p.fillStyle = tone(color, -0.11 + depth * 0.009);
    p.fill();
    p.strokeStyle = 'rgba(70,55,40,0.28)';
    p.lineWidth = 0.7;
    p.stroke();
  });
  // the thick folded edge catches the light on one side
  const shade = p.createLinearGradient(STAGE.w / 2 - 130, 0, STAGE.w / 2 + 130, 0);
  shade.addColorStop(0, 'rgba(255,255,255,0.30)');
  shade.addColorStop(0.5, 'rgba(255,255,255,0)');
  shade.addColorStop(1, 'rgba(50,35,20,0.16)');
  p.globalCompositeOperation = 'source-atop';
  p.fillStyle = shade;
  p.fillRect(0, 0, STAGE.w, STAGE.h);
  fibre(p);
  p.globalCompositeOperation = 'destination-out';
  onWedge(p, maskCanvas(mask.width, mask.height, (i) => mask.data[i], '#000000'), mask, s, dpr);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.45)';
  g.shadowBlur = 9 * dpr;
  g.shadowOffsetX = 4 * dpr;
  g.shadowOffsetY = 7 * dpr;
  g.drawImage(paper, 0, 0);
  g.restore();
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const stroke = (snip: Snip, style: string, width: number) => {
    g.strokeStyle = style;
    g.lineWidth = width;
    for (const line of [snip.p, ...(snip.s ?? [])]) {
      g.beginPath();
      path(g, pairs(line).map((q) => toScreen(q, s)), false);
      g.stroke();
    }
  };
  if (view.glow) stroke(view.glow, '#ffb300', 4);
  if (view.live) {
    stroke(view.live, 'rgba(255,255,255,0.75)', 3.6);
    stroke(view.live, '#2a1d14', 1.6);
  }
}

/** The bits that have just been snipped off, dropping away (t 0..1). */
export function offcuts(before: WedgeMask, after: WedgeMask, packet: Uint8Array, color: string, sizeMm: number): ((canvas: HTMLCanvasElement, t: number) => void) | null {
  let n = 0;
  const gone = (i: number) => {
    const a = packet[i] ? Math.max(0, after.data[i] - before.data[i]) : 0;
    if (a) n++;
    return a;
  };
  const img = maskCanvas(after.width, after.height, gone, color);
  if (n < 20) return null;
  return (canvas, t) => {
    const g = canvas.getContext('2d')!;
    g.save();
    g.globalAlpha = 1 - t * t;
    onWedge(g, img, after, packetScale(sizeMm), canvas.width / STAGE.w, 190 * t * t, 0.18 * t);
    g.restore();
  };
}

// ---------------------------------------------------------------------------
// Folding
// ---------------------------------------------------------------------------

type V3 = [number, number, number];

function turn(p: V3, axisDeg: number, th: number): V3 {
  if (!th) return p;
  const dx = Math.cos(axisDeg * DEG), dy = Math.sin(axisDeg * DEG);
  const c = Math.cos(th), s = Math.sin(th);
  const cr: V3 = [dy * p[2], -dx * p[2], dx * p[1] - dy * p[0]];
  const d = (dx * p[0] + dy * p[1]) * (1 - c);
  return [p[0] * c + cr[0] * s + dx * d, p[1] * c + cr[1] * s + dy * d, p[2] * c + cr[2] * s];
}

/** A point of layer k (sheet, y up) after the folds (angles: PI = closed): in half, in thirds, in half again. */
function fold(p: V3, k: number, half: number, a: number, b: number, last: number): V3 {
  let mid = 30 * k + 15;
  let q = p;
  if (mid > 180) (q = turn(q, 0, -half)), (mid = 360 - mid);
  if (mid < 60) (q = turn(q, 60, -a)), (mid = 120 - mid);
  else if (mid > 120) (q = turn(q, 120, b)), (mid = 240 - mid);
  if (mid > 90) q = turn(q, 90, last);
  return q;
}

const ease = (x: number) => x * x * (3 - 2 * x);
const span = (t: number, a: number, b: number) => ease(Math.max(0, Math.min(1, (t - a) / (b - a))));

export const FOLD_SECONDS = 2.1;
/** How long the sheet takes to come open. */
export const OPEN_SECONDS = 0.9;

/** How far every fold is, and where the sheet lies on the stage, `t` seconds in. */
function folding(sizeMm: number, t: number) {
  const move = span(t, 1.2, FOLD_SECONDS), s0 = 400 / sizeMm, s = s0 + (packetScale(sizeMm) - s0) * move;
  const cx = STAGE.w / 2, cy = STAGE.h / 2 + (TIP_Y - STAGE.h / 2) * move, yaw = 15 * DEG * move;
  return {
    folds: [Math.PI * span(t, 0.25, 0.75), Math.PI * span(t, 0.8, 1.15), Math.PI * span(t, 1.15, 1.5), Math.PI * span(t, 1.55, 1.95)] as const,
    seen: ([x, y, z]: V3): Vec2 => {
      const u = x * Math.cos(yaw) - y * Math.sin(yaw), v = x * Math.sin(yaw) + y * Math.cos(yaw), near = 1 + z / (sizeMm * 6);
      return [cx + u * s * near, cy - v * s * near];
    },
  };
}
/** Where a point of layer `k` is seen meanwhile (`at`: shares of half a side from the middle, y up), stage px. */
export function foldedAt(sizeMm: number, k: number, at: Vec2, t: number): Vec2 {
  const { folds, seen } = folding(sizeMm, t);
  return seen(fold([(at[0] * sizeMm) / 2, (at[1] * sizeMm) / 2, 0], k, ...folds));
}

/** The sheet folding up, t seconds in. */
export function drawFolding(canvas: HTMLCanvasElement, sizeMm: number, color: string, t: number): void {
  const dpr = canvas.width / STAGE.w;
  const g = canvas.getContext('2d')!;
  const H = sizeMm / 2;
  const { folds, seen } = folding(sizeMm, t);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const layers = [...Array(12).keys()].map((k) => {
    const pts = sectorOutline(k, H).map(([x, y]) => fold([x, y, 0], k, ...folds));
    return { k, pts, z: pts.reduce((m, p) => m + p[2], 0) / pts.length };
  });
  layers.sort((p, q) => p.z - q.z);
  for (const l of layers) {
    g.beginPath();
    path(g, l.pts.map(seen));
    const lit = Math.max(-0.2, Math.min(0.12, l.z / (H * 2.2))) - (CREASE_UP[l.k] ? 0 : 0.035);
    g.fillStyle = tone(color, lit - 0.02);
    g.fill();
    g.strokeStyle = 'rgba(70,55,40,0.16)';
    g.lineWidth = 0.8;
    g.stroke();
  }
}

// ---------------------------------------------------------------------------
// Opened out
// ---------------------------------------------------------------------------

/** The sheet opened out; `t` 0..1 sweeps it round from the one twelfth that was in your hand. */
export function drawOpen(canvas: HTMLCanvasElement, sizeMm: number, color: string, flake: Unfolded, t: number): void {
  const dpr = canvas.width / STAGE.w;
  const g = canvas.getContext('2d')!;
  const H = sizeMm / 2;
  const s = (STAGE.w - 90) / sizeMm;
  const cx = STAGE.w / 2, cy = STAGE.h / 2;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, canvas.width, canvas.height);
  const sheet = make(canvas.width, canvas.height);
  const p = sheet.getContext('2d')!;
  p.setTransform(dpr, 0, 0, dpr, 0, 0);
  flake.parts.forEach((part) => {
    // what came loose lies a little apart, so you can see it has
    const mx = (part.x0 + part.x1) / 2, my = (part.y0 + part.y1) / 2;
    const far = Math.hypot(mx, my);
    const push = flake.parts.length > 1 && far > 4 ? 6 * s * t : 0;
    const ox = cx + (far ? (mx / far) * push : 0), oy = cy + (far ? (my / far) * push : 0);
    const outline = new Path2D();
    for (const r of part.rings) {
      r.forEach(([x, y], i) => (i ? outline.lineTo(ox + x * s, oy + y * s) : outline.moveTo(ox + x * s, oy + y * s)));
      outline.closePath();
    }
    p.fillStyle = tone(color, 0);
    p.fill(outline, 'evenodd');
    p.save();
    p.clip(outline, 'evenodd');
    // the folds are still in it: every twelfth leans one way or the other
    for (let k = 0; k < 12; k++) {
      const lean = CREASE_UP[(k + 1) % 12] - CREASE_UP[k];
      const face = lean * -Math.sin((30 * k + 15 - 45) * DEG);
      p.beginPath();
      p.moveTo(ox, oy);
      p.arc(ox, oy, sizeMm * s, 30 * k * DEG, 30 * (k + 1) * DEG);
      p.closePath();
      p.fillStyle = face > 0 ? `rgba(255,255,255,${0.28 * face})` : `rgba(60,45,30,${-0.13 * face})`;
      p.fill();
      const a = 30 * k * DEG;
      p.beginPath();
      p.moveTo(ox, oy);
      p.lineTo(ox + Math.cos(a) * H * 1.5 * s, oy + Math.sin(a) * H * 1.5 * s);
      p.strokeStyle = CREASE_UP[k] ? 'rgba(255,255,255,0.55)' : 'rgba(70,55,40,0.20)';
      p.lineWidth = 1.2;
      p.stroke();
    }
    p.restore();
    p.strokeStyle = 'rgba(70,55,40,0.35)';
    p.lineWidth = 0.8;
    p.stroke(outline);
  });
  fibre(p);
  g.save();
  if (t < 1) {
    g.beginPath();
    g.moveTo(cx * dpr, cy * dpr);
    const open = Math.PI / 12 + (Math.PI - Math.PI / 12) * ease(t);
    g.arc(cx * dpr, cy * dpr, canvas.width, -Math.PI / 2 - open, -Math.PI / 2 + open);
    g.closePath();
    g.clip();
  }
  g.shadowColor = 'rgba(0,0,0,0.45)';
  g.shadowBlur = 8 * dpr;
  g.shadowOffsetX = 4 * dpr;
  g.shadowOffsetY = 6 * dpr;
  g.drawImage(sheet, 0, 0);
  g.restore();
}
