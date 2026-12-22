/**
 * EXPERIMENT (lantern): what light meets on its way through the card. Every sheet in the real stack (the card itself,
 * then each built piece with its cut outline, print and glue map) adds optical density per colour (Beer-Lambert), with
 * the sheet's own formation, long fibres and crinkles. Holes are simply places where nothing is added.
 */
import { engine, layerMatrix } from '../engine/Engine';
import { getPaperType } from '../model/papers';
import type { PaperTypeId } from '../model/types';
import type { Lantern, Ring } from './scene';

export interface Maps {
  w: number;
  h: number;
  /** RGBA float: rgb = transmittance of everything in contact, a = glow-in-the-dark film. */
  t: Float32Array;
  /** RGBA float: rgb = transmittance of what hangs a little behind (soft), a = light escaping at loose edges. */
  g: Float32Array;
  /** Low resolution blur of the transmitted light, for the camera's halation. */
  bloom: { w: number; h: number; data: Float32Array };
}

/** Diffuse transmittance of the white sheet (lit. values, references 15 NOTES section 2) and the dye exponent. */
const SHEET: Partial<Record<PaperTypeId, [number, number]>> = {
  tissue: [0.72, 0.62], vellum: [0.62, 0.8], printer: [0.3, 1], newspaper: [0.24, 1], parchment: [0.2, 1],
  construction: [0.035, 1], cardstock: [0.018, 0.9], 'matte-photo': [0.015, 1], cardboard: [0.001, 1],
};
const THIN = new Set<PaperTypeId>(['tissue', 'vellum', 'printer', 'newspaper', 'parchment']);

const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const LIN = Float32Array.from({ length: 256 }, (_, i) => lin(i / 255));

const hash = (x: number, y: number) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
function vnoise(x: number, y: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** Distance to the nearest of two jittered cell points, F2 - F1: thin lines = the creases of crinkled tissue. */
function crease(x: number, y: number): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  let a = 9, b = 9;
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      const d = Math.hypot(xi + i + hash(xi + i, yi + j) - x, yi + j + hash(yi + j + 71, xi + i) - y);
      if (d < a) (b = a), (a = d);
      else if (d < b) b = d;
    }
  return b - a;
}

const canvas = (w: number, h: number) => {
  const c = new OffscreenCanvas(w, h);
  return { c, x: c.getContext('2d', { willReadFrequently: true })! };
};

/** Long dark fibres of a thin sheet (they read dark when lit from behind). Alpha = fibre. */
function fibres(w: number, h: number, mm: number): Uint8ClampedArray {
  const { x } = canvas(w, h);
  x.lineCap = 'round';
  const n = Math.round((w * h) / (mm * mm) / 11);
  for (let i = 0; i < n; i++) {
    const px = hash(i, 1) * w, py = hash(i, 2) * h, a = hash(i, 3) * 7, len = mm * (0.6 + 3 * hash(i, 4) ** 3);
    const bend = (hash(i, 5) - 0.5) * 2.4;
    x.strokeStyle = `rgba(0,0,0,${0.15 + 0.6 * hash(i, 6) ** 4})`;
    x.lineWidth = Math.max(0.5, mm * (0.03 + 0.09 * hash(i, 7) ** 5));
    x.beginPath();
    x.moveTo(px, py);
    x.quadraticCurveTo(px + Math.cos(a) * len * 0.5 - Math.sin(a) * bend * len * 0.3, py + Math.sin(a) * len * 0.5 + Math.cos(a) * bend * len * 0.3, px + Math.cos(a) * len, py + Math.sin(a) * len);
    x.stroke();
  }
  return x.getImageData(0, 0, w, h).data;
}

function ringPath(x: OffscreenCanvasRenderingContext2D, r: Ring, s: number): void {
  x.beginPath();
  r.forEach(([px, py], i) => (i ? x.lineTo(px * s, py * s) : x.moveTo(px * s, py * s)));
  x.closePath();
}

function boxBlur(src: Float32Array, w: number, h: number, ch: number, r: number): Float32Array {
  const pass = (a: Float32Array, dx: number, dy: number) => {
    const out = new Float32Array(a.length);
    const n = dx ? w : h, m = dx ? h : w;
    for (let j = 0; j < m; j++)
      for (let c = 0; c < ch; c++) {
        const at = (i: number) => a[(dx ? j * w + i : i * w + j) * ch + c];
        let sum = 0;
        for (let i = -r; i <= r; i++) sum += at(Math.min(n - 1, Math.max(0, i)));
        for (let i = 0; i < n; i++) {
          out[(dx ? j * w + i : i * w + j) * ch + c] = sum / (2 * r + 1);
          sum += at(Math.min(n - 1, i + r + 1)) - at(Math.max(0, i - r));
        }
      }
    void dy;
    return out;
  };
  return pass(pass(src, 1, 0), 0, 1);
}

/** `s` = map px per canvas px. The engine must hold the project, built (after an export). */
export function buildMaps(L: Omit<Lantern, 'project'> & { project: Lantern['project'] }, s: number, w: number, h: number): Maps {
  const p = L.project;
  const mm = (300 / 25.4) * s;
  const od = new Float32Array(w * h * 3);
  const gap = new Float32Array(w * h * 3);
  const glow = new Float32Array(w * h);
  const fib = fibres(w, h, mm);

  const tex = (i: number, px: number, py: number, type: PaperTypeId, off: number): number => {
    // formation: flocs of 3 mm and clouds of 2 cm (stronger in transmission than in reflection)
    const floc = vnoise(px / (1.3 * mm) + off, py / (1.3 * mm)) - 0.5;
    const floc2 = vnoise(px / (4 * mm), py / (4 * mm) + off) - 0.5;
    const cloud = vnoise(px / (20 * mm) + off * 3, py / (20 * mm)) - 0.5;
    let extra = 0;
    if (THIN.has(type)) extra += (fib[i * 4 + 3] / 255) * 0.5;
    if (type === 'tissue') {
      const wx = px / (5.5 * mm) + off + 0.5 * vnoise(px / (3 * mm), py / (3 * mm)), wy = py / (5.5 * mm) + 0.5 * vnoise(py / (3 * mm), px / (3 * mm) + 9);
      const e = crease(wx, wy);
      extra += 0.2 * Math.max(0, 1 - e / 0.09) - 0.05 + 0.22 * floc2 + 0.14 * (vnoise(wx * 1.4, wy * 1.4) - 0.5);
    }
    if (THIN.has(type)) extra += 0.3 * floc + 0.22 * floc2 + 0.28 * cloud;
    else extra += 0.25 * floc + 0.2 * floc2;
    return extra;
  };

  // ---- the card itself, with its cut openings
  {
    const { x } = canvas(w, h);
    x.fillStyle = '#fff';
    x.fillRect(0, 0, w, h);
    x.globalCompositeOperation = 'destination-out';
    for (const r of L.cardHoles) (ringPath(x, r, s), x.fill());
    const a = x.getImageData(0, 0, w, h).data;
    const type = p.background.paper.type;
    const [tw, g] = SHEET[type] ?? [0.02, 1];
    const hex = p.background.paper.tint ?? p.background.color;
    const col = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));
    for (let i = 0; i < w * h; i++) {
      const cov = a[i * 4 + 3] / 255;
      if (!cov) continue;
      const extra = tex(i, i % w, (i / w) | 0, type, 0.3);
      for (let c = 0; c < 3; c++) od[i * 3 + c] = cov * (-Math.log(Math.max(0.0015, tw * Math.pow(LIN[col[c]], g))) + extra);
    }
  }

  // ---- every built piece, bottom to top
  const scratch = canvas(w, h);
  p.layers.forEach((layer, li) => {
    const built = engine.builder.latest(layer.id);
    if (!built) return;
    const m = layerMatrix(layer, built);
    const gapMm = L.gapped[layer.id];
    for (const piece of built.pieces) {
      const pw = piece.width, ph = piece.height;
      const col = new ImageData(pw, ph), gl = new ImageData(pw, ph);
      for (let i = 0; i < pw * ph; i++) {
        const a = Math.max(0, Math.min(1, piece.fields[i * 4] + 0.5));
        col.data.set([piece.albedo.data[i * 4], piece.albedo.data[i * 4 + 1], piece.albedo.data[i * 4 + 2], Math.round(a * 255)], i * 4);
        const g = piece.glue ? piece.glue[i * 4] : 0;
        gl.data.set([255, 255, 255, Math.round(g * a)], i * 4);
      }
      const draw = (img: ImageData): Uint8ClampedArray => {
        const src = canvas(pw, ph);
        src.x.putImageData(img, 0, 0);
        const x = scratch.x;
        x.setTransform(1, 0, 0, 1, 0, 0);
        x.clearRect(0, 0, w, h);
        x.setTransform(m[0] * s, m[1] * s, m[3] * s, m[4] * s, m[6] * s, m[7] * s);
        x.drawImage(src.c, piece.x, piece.y);
        return x.getImageData(0, 0, w, h).data;
      };
      const c = draw(col);
      const g = piece.glue ? draw(gl) : null;
      const type = piece.paper.id as PaperTypeId;
      const [tw, ex] = SHEET[type] ?? [getPaperType(type).translucency * 0.5 + 0.02, 1];
      const off = (li * 7.31) % 17;
      const target = gapMm ? gap : od;
      const isGlow = L.glow.includes(layer.id);
      for (let i = 0; i < w * h; i++) {
        const a = c[i * 4 + 3] / 255;
        if (a <= 0) continue;
        const extra = tex(i, i % w, (i / w) | 0, type, off);
        // glue fills the air between the fibres: the sheet goes glassy there
        const wet = g ? g[i * 4 + 3] / 255 : 0;
        for (let k = 0; k < 3; k++) {
          const d = Math.max(0, -Math.log(Math.max(0.0015, tw * Math.pow(LIN[c[i * 4 + k]], ex))) + extra);
          target[i * 3 + k] += a * (d - 0.3 * wet * Math.min(d, 1.4));
        }
        if (isGlow) glow[i] = Math.max(glow[i], a);
      }
    }
  });

  // ---- the maker's white glue: beads and a thumb print
  {
    const { x } = canvas(w, h);
    x.lineCap = 'round';
    x.lineJoin = 'round';
    for (const bead of L.glue) {
      x.beginPath();
      bead.pts.forEach(([px, py], i) => (i ? x.lineTo(px * s, py * s) : x.moveTo(px * s, py * s)));
      // a soft wet halo, the bead, its thicker dried rim
      for (const [wk, col] of [[1.7, 'rgba(255,0,0,0.3)'], [1, 'rgba(255,0,0,0.9)'], [0.55, 'rgba(150,0,0,0.9)']] as const) {
        x.lineWidth = bead.w * wk * s;
        x.strokeStyle = col;
        x.stroke();
      }
    }
    for (const [tx, ty, r] of L.thumbs) {
      x.strokeStyle = 'rgba(255,0,0,0.85)';
      for (let k = 1; k < 9; k++) {
        x.lineWidth = r * 0.055 * s;
        x.beginPath();
        x.ellipse((tx + k * 1.5) * s, (ty - k * 2) * s, ((r * k) / 9) * 0.72 * s, ((r * k) / 9) * s, -0.5, 0.2 * k, 0.2 * k + 5.4);
        x.stroke();
      }
    }
    const a = x.getImageData(0, 0, w, h).data;
    for (let i = 0; i < w * h; i++) {
      const g = (a[i * 4 + 3] / 255) * (a[i * 4] / 255) * (0.75 + 0.5 * vnoise((i % w) / mm, ((i / w) | 0) / mm));
      if (g > 0) for (let k = 0; k < 3; k++) od[i * 3 + k] -= 0.3 * g * Math.min(od[i * 3 + k], 1.4);
    }
  }

  // ---- light that escapes sideways where an edge is not stuck down
  const leak = new Float32Array(w * h);
  for (const { a, b, w: wd } of L.leaks) {
    const dx = (b[0] - a[0]) * s, dy = (b[1] - a[1]) * s, len = Math.hypot(dx, dy), r = wd * s;
    for (let py = Math.floor(Math.min(a[1], b[1]) * s - r * 4); py < Math.max(a[1], b[1]) * s + r * 4; py++)
      for (let px = Math.floor(Math.min(a[0], b[0]) * s - r * 4); px < Math.max(a[0], b[0]) * s + r * 4; px++) {
        if (px < 0 || py < 0 || px >= w || py >= h) continue;
        const u = ((px - a[0] * s) * dx + (py - a[1] * s) * dy) / (len * len);
        if (u < 0 || u > 1) continue;
        const d = ((px - a[0] * s) * -dy + (py - a[1] * s) * dx) / len;
        // a bright lifted lip, then a soft fan on one side only
        const fan = d > 0 ? Math.exp(-d / (r * (0.6 + 1.2 * vnoise(u * 9, 3)))) : Math.exp(d / 1.2);
        leak[py * w + px] += fan * Math.pow(Math.sin(Math.PI * u), 0.6) * (0.35 + 0.5 * vnoise(u * 5, 0.5)) * (Math.abs(d) < 1.4 ? 1.1 : 0.3);
      }
  }

  const t = new Float32Array(w * h * 4);
  const g = new Float32Array(w * h * 4);
  // soft shadows of what hangs behind
  const blurred = boxBlur(boxBlur(gap, w, h, 3, Math.round(mm * 0.9)), w, h, 3, Math.round(mm * 0.6));
  for (let i = 0; i < w * h; i++) {
    for (let k = 0; k < 3; k++) {
      t[i * 4 + k] = Math.exp(-od[i * 3 + k]);
      g[i * 4 + k] = Math.exp(-blurred[i * 3 + k]);
    }
    t[i * 4 + 3] = glow[i];
    g[i * 4 + 3] = leak[i];
  }

  // ---- pin pricks: a ragged little hole clean through
  L.pins.forEach(([cx, cy, r], n) => {
    for (let py = Math.floor((cy - r * 2) * s); py <= (cy + r * 2) * s; py++)
      for (let px = Math.floor((cx - r * 2) * s); px <= (cx + r * 2) * s; px++) {
        if (px < 0 || py < 0 || px >= w || py >= h) continue;
        const dx = px + 0.5 - cx * s, dy = py + 0.5 - cy * s;
        const rr = r * s * (0.8 + 0.5 * vnoise(Math.atan2(dy, dx) * 2.3 + n * 9, n));
        const a = Math.max(0, Math.min(1, rr - Math.hypot(dx, dy) + 0.5));
        const i = py * w + px;
        for (let k = 0; k < 3; k++) t[i * 4 + k] += (1.5 - t[i * 4 + k]) * a;
      }
  });

  // ---- halation source: transmitted light at 1/8, blurred
  const bw = Math.ceil(w / 8), bh = Math.ceil(h / 8);
  const small = new Float32Array(bw * bh * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, o = (((y / 8) | 0) * bw + ((x / 8) | 0)) * 4;
      for (let k = 0; k < 3; k++) small[o + k] += (t[i + k] * g[i + k]) / 64;
      small[o + 3] += glow[y * w + x] / 64;
    }
  return { w, h, t, g, bloom: { w: bw, h: bh, data: boxBlur(boxBlur(small, bw, bh, 4, 2), bw, bh, 4, 3) } };
}
