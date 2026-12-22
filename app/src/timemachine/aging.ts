/**
 * EXPERIMENT (time machine): ages the printed surface of every piece and of the card, then lets the real renderer light it.
 *
 * The idea that carries it: a top-down "covered years" map. Each surface's light dose is light x (years - years it was
 * covered), so a piece that falls off leaves its bright shape behind and a slipped piece a crescent, with no special case.
 */
import type { BuiltLayer, BuiltPiece } from '../build/types';
import { layerMatrix } from '../engine/Engine';
import { mat3Apply } from '../render/glkit';
import type { Layer, Project, TapeLayer } from '../model/types';
import type { RenderInput } from '../render/contracts';
import { CARD_COLOR, type Card, type Material } from './card';
import { clamp01, mulberry, noiseField, smooth } from './noise';
import type { Event, Story } from './stories';

// ---- where every piece is at year t ------------------------------------------------------------

const FALL_YEARS = 2.2;
const SLIP_YEARS = 0.7;

function moved(card: Card, l: Layer, e: Event, u: number): Layer {
  const { widthPx: W, heightPx: H } = card.project.canvas;
  const t = l.transform;
  return { ...l, transform: { ...t, x: t.x + (e.dx ?? 0) * W * u, y: t.y + (e.dy ?? 0) * H * u, rotation: t.rotation + (e.rot ?? 0) * u } };
}

const mixHex = (a: string, b: string, t: number) =>
  '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');

/** The card as it lies at year t (transforms, fallen pieces, amber tape). */
export function projectAt(card: Card, story: Story, t: number): Project {
  const layers: Layer[] = [];
  for (let l of card.project.layers) {
    let gone = false;
    for (const e of story.events) {
      if (card.id[e.layer] !== l.id || t < e.at) continue;
      if (e.kind === 'slip') l = moved(card, l, e, smooth(0, 1, (t - e.at) / SLIP_YEARS));
      else {
        const u = (t - e.at) / FALL_YEARS;
        if (u >= 1) gone = true;
        else l = { ...moved(card, l, { ...e, dx: 0.05, dy: 0.75, rot: e.layer.length % 2 ? 1.6 : -1.3 }, u * u), elevationMm: 3 * Math.sin(u * 3) };
      }
    }
    if (gone) continue;
    if (l.kind === 'tape') {
      const a = clamp01((1 - Math.exp(-t / 9)) * 1.1);
      l = { ...l, color: mixHex('#e9e0bd', story.light > 0.5 ? '#b9781f' : '#c48d2e', a) } as TapeLayer;
    }
    layers.push(l);
  }
  return { ...card.project, layers };
}

// ---- footprints ---------------------------------------------------------------------------------

interface Stamp {
  x: number;
  y: number;
  w: number;
  h: number;
  a: Uint8ClampedArray;
  halo: Uint8ClampedArray;
}

const stamps = new Map<string, Stamp>();

/** The layer's outline on the card (canvas px), as a coverage mask and a narrow halo around it. */
function stampOf(card: Card, layer: Layer, built: BuiltLayer | null): Stamp {
  const tr = layer.transform;
  const key = `${layer.id}:${tr.x.toFixed(1)}:${tr.y.toFixed(1)}:${tr.rotation.toFixed(3)}`;
  let s = stamps.get(key);
  if (s) return s;
  const pxmm = card.project.canvas.dpi / 25.4;
  const m = layerMatrix(layer, built);
  const rings: [number, number][][] = [];
  if (layer.kind === 'tape') {
    const hl = (layer.lengthMm * pxmm) / 2, hw = (layer.widthMm * pxmm) / 2;
    rings.push([[-hl, -hw], [hl, -hw], [hl, hw], [-hl, hw]].map(([x, y]) => mat3Apply(m, x, y) as [number, number]));
  } else if (built) {
    for (const p of built.pieces) for (const r of p.rings) rings.push(r.map((v) => mat3Apply(m, v[0], v[1]) as [number, number]));
  }
  const pad = Math.ceil(5 * pxmm);
  const { widthPx: W, heightPx: H } = card.project.canvas;
  const xs = rings.flat().map((v) => v[0]), ys = rings.flat().map((v) => v[1]);
  const x0 = Math.max(0, Math.floor(Math.min(...xs)) - pad), y0 = Math.max(0, Math.floor(Math.min(...ys)) - pad);
  const w = Math.max(1, Math.min(W, Math.ceil(Math.max(...xs)) + pad) - x0), h = Math.max(1, Math.min(H, Math.ceil(Math.max(...ys)) + pad) - y0);
  const c = new OffscreenCanvas(w, h);
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const path = new Path2D();
  for (const r of rings) {
    r.forEach(([x, y], i) => (i ? path.lineTo(x - x0, y - y0) : path.moveTo(x - x0, y - y0)));
    path.closePath();
  }
  const alpha = () => {
    const d = g.getImageData(0, 0, w, h).data;
    const out = new Uint8ClampedArray(w * h);
    for (let i = 0; i < out.length; i++) out[i] = d[i * 4 + 3];
    return out;
  };
  g.filter = 'blur(1px)';
  g.fill(path, 'evenodd');
  const a = alpha();
  g.clearRect(0, 0, w, h);
  g.filter = `blur(${(1.1 * pxmm).toFixed(1)}px)`;
  g.lineWidth = 2.6 * pxmm;
  g.stroke(path);
  g.filter = 'none';
  g.globalCompositeOperation = 'destination-out';
  g.fill(path, 'evenodd');
  s = { x: x0, y: y0, w, h, a, halo: alpha() };
  if (stamps.size > 120) stamps.clear();
  stamps.set(key, s);
  return s;
}

function stamp(map: Float32Array, W: number, s: Stamp, src: Uint8ClampedArray, value: number, add = false) {
  if (value <= 0) return;
  for (let y = 0; y < s.h; y++) {
    let o = (s.y + y) * W + s.x, i = y * s.w;
    for (let x = 0; x < s.w; x++, o++, i++) {
      if (!src[i]) continue;
      const v = (src[i] / 255) * value;
      if (add) map[o] += v;
      else if (v > map[o]) map[o] = v;
    }
  }
}

// ---- fixed fields of one story -----------------------------------------------------------------

export interface Fields {
  W: number;
  H: number;
  pxmm: number;
  blotch: Float32Array;
  mid: Float32Array;
  grain: Float32Array;
  oil: Float32Array;
  foxAt: Float32Array;
  foxA: Float32Array;
  coffee: Float32Array;
  rust: Float32Array;
}

/** Folded in half twice to fit a wallet. */
export const FOLDS = { x: 0.515, y: 0.49 };

export function makeFields(card: Card, story: Story): Fields {
  const { widthPx: W, heightPx: H, dpi } = card.project.canvas;
  const pxmm = dpi / 25.4;
  const blotch = noiseField(W, H, 18 * pxmm, 11), mid = noiseField(W, H, 2.6 * pxmm, 12), grain = noiseField(W, H, 1.7, 13), oil = noiseField(W, H, 14 * pxmm, 14);
  const foxAt = new Float32Array(W * H).fill(99), foxA = new Float32Array(W * H), coffee = new Float32Array(W * H), rust = new Float32Array(W * H);
  const r = mulberry(story.id.length * 977 + 3);
  // foxing: clusters of small brown dots, each with the year it shows up
  for (let k = 0; k < story.foxing; k++) {
    let cx = r() * W, cy = r() * H;
    if (r() < 0.5) cx = r() < 0.5 ? r() * r() * W * 0.3 : W - r() * r() * W * 0.3;
    const at = 6 + r() * 34, n = 1 + ((r() * 5) | 0);
    for (let j = 0; j < n; j++) {
      const x = cx + (r() - 0.5) * 9 * pxmm * (j ? 1 : 0), y = cy + (r() - 0.5) * 9 * pxmm * (j ? 1 : 0);
      const rad = (0.2 + r() * r() * (j ? 0.6 : 1.5)) * pxmm, str = 0.35 + r() * 0.65;
      for (let py = Math.max(0, (y - rad * 2) | 0); py < Math.min(H, y + rad * 2); py++)
        for (let px = Math.max(0, (x - rad * 2) | 0); px < Math.min(W, x + rad * 2); px++) {
          const i = py * W + px;
          const d = Math.hypot(px - x, py - y) / rad + (mid[(i * 7) % (W * H)] - 0.5) * 0.9 + (grain[i] - 0.5) * 0.5;
          const v = str * (smooth(1.1, 0.6, d) * 0.85 + smooth(2.1, 0.8, d) * 0.25);
          if (v > foxA[i]) (foxA[i] = v), (foxAt[i] = at);
        }
    }
  }
  if (story.coffeeAt) {
    const cup = (cx: number, cy: number, R: number, from: number, to: number, amt: number) => {
      for (let y = Math.max(0, (cy - R * 1.2) | 0); y < Math.min(H, cy + R * 1.2); y++)
        for (let x = Math.max(0, (cx - R * 1.2) | 0); x < Math.min(W, cx + R * 1.2); x++) {
          const i = y * W + x;
          const d = Math.hypot(x - cx, y - cy) + (blotch[i] - 0.5) * 2.4 * pxmm + (mid[i] - 0.5) * 0.9 * pxmm;
          const ang = (Math.atan2(y - cy, x - cx) / (Math.PI * 2) + 1.5) % 1;
          const arc = from < to ? smooth(from - 0.04, from + 0.04, ang) * smooth(to + 0.04, to - 0.04, ang) : 1 - smooth(to - 0.04, to + 0.04, ang) * smooth(from + 0.04, from - 0.04, ang);
          // the dried rim is darkest at its outer edge, with a faint wash inside
          const rim = smooth(R - 2.2 * pxmm, R - 0.3 * pxmm, d) * smooth(R + 0.45 * pxmm, R, d) * (0.55 + 0.9 * mid[(i * 3) % (W * H)]);
          const wash = smooth(R, R - pxmm, d) * 0.13;
          coffee[i] = Math.min(1.3, coffee[i] + amt * arc * (rim + wash));
        }
    };
    cup(W * 0.73, H * 0.7, 25 * pxmm, 0, 1, 1);
    cup(W * 0.62, H * 0.66, 25 * pxmm, 0.3, 0.72, 0.5);
    for (let k = 0; k < 28; k++) {
      const x = W * (0.45 + r() * 0.55), y = H * (0.5 + r() * 0.45), R = (0.3 + r() * r() * 2.2) * pxmm;
      for (let py = Math.max(0, (y - R - 2) | 0); py < Math.min(H, y + R + 2); py++)
        for (let px = Math.max(0, (x - R - 2) | 0); px < Math.min(W, x + R + 2); px++) {
          const i = py * W + px, d = Math.hypot(px - x, py - y) / R + (mid[i] - 0.5) * 0.35;
          coffee[i] = Math.max(coffee[i], smooth(1.1, 0.85, d) * (0.3 + 0.45 * smooth(0.55, 0.95, d)));
        }
    }
  }
  if (story.id === 'shoebox') {
    // where the paper clip sat: its wire, rusted into the paper
    const g = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true })!;
    g.filter = `blur(${0.7 * pxmm}px)`;
    g.lineWidth = 2.2 * pxmm;
    g.translate(-1.4 * pxmm, 1.2 * pxmm);
    g.stroke(clipPath(W, pxmm));
    const d = g.getImageData(0, 0, W, H).data;
    for (let i = 0; i < W * H; i++) rust[i] = (d[i * 4 + 3] / 255) * (0.4 + 0.9 * mid[i]);
  }
  return { W, H, pxmm, blotch, mid, grain, oil, foxAt, foxA, coffee, rust };
}

/** A paper clip over the top edge (canvas px). */
export function clipPath(W: number, pxmm: number): Path2D {
  const p = new Path2D();
  const x = W * 0.8, y = -3 * pxmm, u = pxmm;
  p.moveTo(x + 1.5 * u, y + 7 * u);
  p.lineTo(x + 1.5 * u, y + 24 * u);
  p.arc(x + 4 * u, y + 24 * u, 2.5 * u, Math.PI, 0, true);
  p.lineTo(x + 6.5 * u, y + 5 * u);
  p.arc(x + 3 * u, y + 5 * u, 3.5 * u, 0, Math.PI, true);
  p.lineTo(x - 0.5 * u, y + 28 * u);
  p.arc(x + 4 * u, y + 28 * u, 4.5 * u, Math.PI, 0, true);
  p.lineTo(x + 8.5 * u, y + 10 * u);
  return p;
}

export const MAGNET = { x: 0.69, y: 0.045, rMm: 10 };

// ---- ageing one surface -------------------------------------------------------------------------

interface Maps {
  covered: Float32Array;
  halo: Float32Array;
  stain: Float32Array;
  residue: Float32Array;
}

const PULP = [196, 174, 150];

/**
 * Ages an RGBA image lying on the card. (ox, oy) is pixel (0,0) on the card, (ax, ay) / (bx, by) its pixel steps.
 * `edge(i)` = distance in mm from the surface's own cut edge.
 */
function ageImage(
  out: Uint8ClampedArray, src: Uint8ClampedArray, w: number, h: number,
  map: [number, number, number, number, number, number],
  material: Material, t: number, story: Story, f: Fields, m: Maps, edge: (i: number) => number,
) {
  const [ox, oy, ax, ay, bx, by] = map;
  const { W, H, pxmm, blotch, mid, grain } = f;
  const oil = f.oil;
  const construction = material === 'construction' || material === 'white';
  const yellowT = 1 - Math.exp((-t * story.yellow) / 24);
  const coffee = story.coffeeAt ? smooth(story.coffeeAt - 0.4, story.coffeeAt + 0.4, t) : 0;
  const wearT = story.wear * (1 - Math.exp(-t / 16));
  const foldT = story.folds ? smooth(0.3, 1.2, t) * (0.45 + 0.55 * (1 - Math.exp(-t / 14))) : 0;
  const oilT = 0.7 * story.oil * (1 - Math.exp(-t / 20));
  for (let v = 0; v < h; v++) {
    for (let u = 0; u < w; u++) {
      const k = v * w + u, q = k * 4;
      const de = edge(k);
      let r = src[q], g = src[q + 1], b = src[q + 2];
      out[q + 3] = src[q + 3];
      const X = Math.round(ox + ax * u + bx * v), Y = Math.round(oy + ay * u + by * v);
      const i = (Y < 0 ? 0 : Y >= H ? H - 1 : Y) * W + (X < 0 ? 0 : X >= W ? W - 1 : X);
      const bl = blotch[i], mi = mid[i], gr = grain[i];
      const covered = m.covered[i];
      const light = story.light * (1.3 - (0.55 * X) / W - (0.2 * Y) / H);
      const D = (light * Math.max(0, t - covered) + 0.035 * t) * (0.82 + 0.36 * bl);
      const dEdge = de < 0 ? 0 : de;
      const edgeness = Math.exp(-dEdge / 3.5);

      if (construction && material !== 'white') {
        // dyed-through school paper: fugitive dyes go to the colour of the pulp; green loses its yellow first
        const green = g > r && g > b;
        const blue = b > r && b > g;
        const fr = 0.86 * (1 - Math.exp(-D / 19));
        const fg = 0.86 * (1 - Math.exp(-(D * (blue ? 1.2 : 1)) / 19));
        const fb = 0.86 * (1 - Math.exp(-(D * (green ? 2.6 : 1)) / 19));
        r += (PULP[0] - r) * fr;
        g += (PULP[1] - g) * fg;
        b += (PULP[2] - b) * fb;
        const speck = (gr - 0.5) * 34 * fr;
        r += speck; g += speck; b += speck;
      } else if (material === 'photo') {
        // cyan dye goes first: the print turns warm and flat
        const fd = 1 - Math.exp(-D / 24);
        r += (240 - r) * 0.55 * fd;
        g += (220 - g) * 0.4 * fd;
        b += (188 - b) * 0.42 * fd;
        const sep = 0.35 * yellowT, lum = 0.3 * r + 0.59 * g + 0.11 * b;
        r += (lum * 1.08 + 8 - r) * sep;
        g += (lum * 0.95 - g) * sep;
        b += (lum * 0.74 - b) * sep;
      } else if (material === 'ink' && r + g + b < 640) {
        if (r > g * 1.6 && r > b * 1.35) {
          // wax crayon: pigment, barely moves
          const fc = 0.22 * (1 - Math.exp(-D / 30));
          r += (225 - r) * fc; g += (205 - g) * fc; b += (180 - b) * fc;
        } else {
          // felt-tip: a dye that thins out and turns brownish
          const fi = 1 - Math.exp(-(D + 0.12 * t) / 13);
          r += (232 - r) * 0.93 * Math.pow(fi, 0.75);
          g += (220 - g) * 0.93 * fi;
          b += (196 - b) * 0.93 * Math.pow(fi, 1.25);
        }
      }

      if (material !== 'glitter') {
        if (material === 'newsprint') {
          const y = 1 - Math.exp(-t / 14 - D / 14);
          r *= 1 - 0.1 * y; g *= 1 - 0.26 * y; b *= 1 - 0.52 * y;
          const eb = y * edgeness * (0.6 + 0.8 * mi);
          r *= 1 - 0.2 * eb; g *= 1 - 0.36 * eb; b *= 1 - 0.5 * eb;
        } else {
          const y = clamp01(yellowT * (0.7 + 0.6 * bl) + yellowT * edgeness * 0.8) * (material === 'construction' ? 0.45 : 1);
          r *= 1 - 0.04 * y; g *= 1 - 0.13 * y; b *= 1 - 0.34 * y;
          const eo = yellowT * Math.exp(-dEdge / 1.4) * mi;
          r *= 1 - 0.14 * eo; g *= 1 - 0.24 * eo; b *= 1 - 0.34 * eo;
        }
        const st = m.stain[i];
        if (st > 0) {
          const s = clamp01(st * (0.55 + 0.9 * mi));
          r *= 1 - 0.24 * s; g *= 1 - 0.48 * s; b *= 1 - 0.76 * s;
        }
        const rs = m.residue[i];
        if (rs > 0) {
          // the dried swirl of a glue stick
          const swirl = smooth(0.72, 0.96, 1 - Math.abs(Math.sin(mi * 15 + bl * 11)));
          const s = rs * (0.12 + 0.55 * swirl * smooth(0.3, 0.6, oil[i]));
          r *= 1 - 0.07 * s; g *= 1 - 0.2 * s; b *= 1 - 0.46 * s;
        }
        if (f.foxA[i] > 0 && t > f.foxAt[i]) {
          const s = f.foxA[i] * smooth(f.foxAt[i], f.foxAt[i] + 14, t) * (story.id === 'shoebox' ? 1 : 0.6);
          r *= 1 - 0.3 * s; g *= 1 - 0.52 * s; b *= 1 - 0.72 * s;
        }
        if (coffee > 0 && f.coffee[i] > 0) {
          // coffee wicks into the groove beside anything raised: the ring thickens and darkens along those edges
          const s = clamp01(f.coffee[i] * (1 + 1.8 * m.halo[i])) * coffee;
          r *= 1 - 0.34 * s; g *= 1 - 0.56 * s; b *= 1 - 0.78 * s;
        }
        if (f.rust[i] > 0) {
          const s = clamp01(f.rust[i] * smooth(4, 30, t));
          r *= 1 - 0.3 * s; g *= 1 - 0.6 * s; b *= 1 - 0.82 * s;
        }
        if (oilT > 0) {
          const s = oilT * smooth(0.42, 0.85, f.oil[i]);
          r *= 1 - 0.18 * s; g *= 1 - 0.27 * s; b *= 1 - 0.4 * s;
        }
      }
      // dust settles against raised edges
      const dust = story.dust * smooth(3, 40, t) * m.halo[i] * (0.4 + 1.2 * gr) * (0.5 + mi);
      if (dust > 0.02) {
        const s = clamp01(dust * 0.55);
        r += (112 - r) * s; g += (101 - g) * s; b += (88 - b) * s;
      }
      if (story.dust && gr > 0.86) {
        const s = story.dust * (t / 50) * (gr - 0.86) * 3 * mi;
        r += (130 - r) * s; g += (120 - g) * s; b += (105 - b) * s;
      }
      if (wearT > 0 && material !== 'glitter') {
        // corners, edges and high spots rub to bare fibre
        const rub = wearT * clamp01(Math.exp(-dEdge / 1.1) * 1.2 * smooth(0.3, 0.7, mi) + smooth(0.62, 0.9, bl * 0.5 + mi * 0.5) * (material === 'ink' || material === 'photo' ? 0.55 : 0.4)) * (0.55 + gr * 0.9);
        const s = clamp01(rub);
        r += (222 - r) * s; g += (209 - g) * s; b += (188 - b) * s;
      }
      if (foldT > 0) {
        const jx = (mi - 0.5) * 1.1 + (gr - 0.5) * 0.5;
        const dx = (X - FOLDS.x * W) / pxmm + jx, dy = (Y - FOLDS.y * H) / pxmm + jx;
        for (const [dd, strength] of [[dx, 1], [dy, 0.9]] as const) {
          const a = Math.abs(dd);
          if (a > 7) continue;
          const shade = 1 + (dd > 0 ? 0.14 : -0.16) * Math.exp(-a / 2.2) * foldT * strength;
          r *= shade; g *= shade; b *= shade;
          const crack = smooth(0.95, 0.1, a + (gr - 0.5) * 1.3 - (bl - 0.5) * 1.2) * foldT * strength * smooth(0.12, 0.6, mi * 0.7 + gr * 0.3);
          if (material !== 'glitter') (r += (228 - r) * crack), (g += (215 - g) * crack), (b += (194 - b) * crack);
        }
      }
      out[q] = r; out[q + 1] = g; out[q + 2] = b;
    }
  }
}

/** Corners that have let go: extra lift near the corners of the piece's rect. */
function curled(p: BuiltPiece, amount: number, pxmm: number): Float32Array {
  if (amount <= 0.01) return p.fields;
  const f = p.fields.slice();
  const pad = p.pad, R = 13 * pxmm;
  for (let v = 0; v < p.height; v++)
    for (let u = 0; u < p.width; u++) {
      const dx = u - pad, dy = v - (p.height - pad);
      const dx2 = u - (p.width - pad);
      const k = Math.max(Math.exp(-Math.hypot(dx, dy) / R), Math.exp(-Math.hypot(dx2, dy) / R) * 0.55);
      const o = (v * p.width + u) * 4 + 3;
      f[o] = Math.min(1, f[o] + k * amount);
    }
  return f;
}

let serial = 0;

export interface Aged {
  input: RenderInput;
  background: ImageData;
}

/** Ages `input` (the renderInput of projectAt) in place of the built pieces, and paints the aged card face. */
export function age(card: Card, story: Story, t: number, f: Fields, input: RenderInput, builtOf: (id: string) => BuiltLayer | null): Aged {
  const { W, H, pxmm } = f;
  const m: Maps = { covered: new Float32Array(W * H), halo: new Float32Array(W * H), stain: new Float32Array(W * H), residue: new Float32Array(W * H) };
  const here = new Map(input.layers.map((rl) => [rl.layer.id, rl]));
  const layers: RenderInput['layers'] = [];
  for (let n = card.project.layers.length - 1; n >= 0; n--) {
    const orig = card.project.layers[n];
    const rl = here.get(orig.id);
    const key = (Object.keys(card.id) as (keyof Card['id'])[]).find((k) => card.id[k] === orig.id)!;
    const events = story.events.filter((e) => e.layer === key);
    const fallAt = events.find((e) => e.kind === 'fall')?.at ?? Infinity;
    const slipAt = events.find((e) => e.kind === 'slip')?.at ?? Infinity;
    const material = card.material[orig.id];

    // age this surface with what has covered it from above
    if (rl) {
      let built = rl.built;
      if (built) {
        const curl = (material === 'photo' || material === 'ink' || material === 'newsprint') && rl.layer.elevationMm < 1 ? smooth(4, 40, t) * (story.id === 'fridge' ? 0.8 : story.id === 'shoebox' ? 0.45 : 0.2) : 0;
        built = {
          ...built,
          pieces: built.pieces.map((p) => {
            const o = mat3Apply(rl.layerMatrix, p.x + 0.5, p.y + 0.5);
            const ex = mat3Apply(rl.layerMatrix, p.x + 1.5, p.y + 0.5), ey = mat3Apply(rl.layerMatrix, p.x + 0.5, p.y + 1.5);
            const out = new Uint8ClampedArray(p.albedo.data.length);
            const scale = Math.hypot(ex[0] - o[0], ex[1] - o[1]) / pxmm;
            ageImage(out, p.albedo.data, p.width, p.height, [o[0], o[1], ex[0] - o[0], ex[1] - o[1], ey[0] - o[0], ey[1] - o[1]], material, t, story, f, m, (k) => p.fields[k * 4] * scale);
            return { ...p, albedo: { width: p.width, height: p.height, data: out }, fields: curled(p, curl, pxmm), version: `${p.version}#${++serial}` };
          }),
          version: `${built.version}#${++serial}`,
        };
      }
      layers.unshift({ ...rl, built });
    }

    // then add its own cover, for everything underneath
    const base = builtOf(orig.id);
    const factor = material === 'tape' ? 0.6 : 1;
    const orig_ = stampOf(card, orig, base);
    const now = rl && fallAt > t ? stampOf(card, rl.layer, base) : null;
    const years = new Float32Array(W * H);
    const moveAt = Math.min(slipAt, fallAt);
    stamp(years, W, orig_, orig_.a, Math.min(t, moveAt) * factor, true);
    if (slipAt < t) {
      const slipped = now ?? stampOf(card, projectAt(card, story, Math.min(t, fallAt - 0.01)).layers.find((l) => l.id === orig.id)!, base);
      stamp(years, W, slipped, slipped.a, (Math.min(t, fallAt) - slipAt) * factor, true);
    }
    for (let y = orig_.y - 0; y < H; y++) {
      for (let i = y * W, e = i + W; i < e; i++) if (years[i] > m.covered[i]) m.covered[i] = Math.min(t, years[i]);
    }
    if (now) stamp(m.halo, W, now, now.halo, material === 'tape' ? 0.4 : 1);
    if (material === 'tape') {
      const amber = smooth(3, 28, t);
      stamp(m.stain, W, orig_, orig_.a, amber * (fallAt <= t ? 1 : 0.55));
      stamp(m.stain, W, orig_, orig_.halo, amber * 0.5);
    } else if (moveAt <= t && orig.kind !== 'text') {
      if (story.id === 'shoebox' && material === 'newsprint') stamp(m.stain, W, orig_, orig_.a, 0.42);
      stamp(m.residue, W, orig_, orig_.a, smooth(moveAt, moveAt + 2, t));
    }
  }

  // the fridge magnet shades its own disc for as long as it holds the card
  if (story.id === 'fridge') {
    const cx = MAGNET.x * W, cy = MAGNET.y * H, R = MAGNET.rMm * pxmm;
    for (let y = Math.max(0, (cy - R - 8) | 0); y < cy + R + 8; y++)
      for (let x = (cx - R - 8) | 0; x < cx + R + 8; x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d < R) m.covered[y * W + x] = t;
        else if (d < R + 1.5 * pxmm) m.halo[y * W + x] = Math.max(m.halo[y * W + x], 1 - (d - R) / (1.5 * pxmm));
      }
  }

  const n = W * H;
  const flat = new Uint8ClampedArray(n * 4);
  const rgb = [1, 3, 5].map((i) => parseInt(CARD_COLOR.slice(i, i + 2), 16));
  for (let i = 0; i < n; i++) (flat[i * 4] = rgb[0]), (flat[i * 4 + 1] = rgb[1]), (flat[i * 4 + 2] = rgb[2]), (flat[i * 4 + 3] = 255);
  const bg = new ImageData(W, H);
  ageImage(bg.data, flat, W, H, [0, 0, 1, 0, 0, 1], 'construction', t, story, f, m, (k) => {
    const x = k % W, y = (k / W) | 0;
    return Math.min(x, y, W - 1 - x, H - 1 - y) / pxmm;
  });
  glitterShed(bg, card, story, t, f);
  return { input: { ...input, layers }, background: bg };
}

/** Glitter never ages, but it lets go: flakes wander off the star and stay wherever they land. */
function glitterShed(bg: ImageData, card: Card, story: Story, t: number, f: Fields) {
  const star = card.project.layers.find((l) => l.id === card.id.star)!;
  const r = mulberry(99);
  const { W, H, pxmm } = f;
  const count = Math.round(150 * (1 - Math.exp(-t / (story.id === 'wallet' ? 6 : 20))));
  for (let k = 0; k < count; k++) {
    const a = r() * Math.PI * 2, d = (10 + r() * r() * r() * 110) * pxmm;
    const x = Math.round(star.transform.x + Math.cos(a) * d * 0.7), y = Math.round(star.transform.y + Math.abs(Math.sin(a)) * d * (story.id === 'fridge' ? 1.5 : 0.8) - 6 * pxmm);
    const big = r() < 0.2 ? 2 : 1, tone = r();
    for (let j = 0; j < big + 1; j++)
      for (let i = 0; i < big + 1; i++) {
        if (x + i < 0 || y + j < 0 || x + i >= W || y + j >= H) continue;
        const q = ((y + j) * W + x + i) * 4;
        const lit = tone > 0.75 ? 1.25 : 0.75 + tone * 0.4;
        bg.data[q] = 240 * lit; bg.data[q + 1] = 196 * lit; bg.data[q + 2] = 90 * lit;
      }
  }
}
