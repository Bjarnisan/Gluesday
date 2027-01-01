/**
 * The small picture of one hole of version 2: its form (form.ts) drawn from above and lit. The same maps as stamp.ts makes for the holes of version 1, so
 * everything that draws a hole draws these. And the outline of its opening, as the eye sees it past the tongues. Pure.
 */
import { LIGHT } from '../burn/look';
import { sdfFromCoverage } from '../geometry/edt';
import { rasterizeCoverage } from '../geometry/raster';
import { marchingSquares } from '../geometry/contour';
import type { Poke } from '../model/pokes';
import type { Vec2 } from '../model/types';
import { mulberry32 } from '../util/random';
import { normalsOf, type HoleForm, type Net } from './form';
import type { HoleStamp } from './stamp';

const clamp = (v: number, a = 0, b = 1): number => (v < a ? a : v > b ? b : v);
/** The light falls this steeply, and as steeply from the two ends of the lamp: so many mm down for one sideways. */
const STEEP = 1.1, STEEPS = [0.75, 1.1, 1.8] as const;
/** This share of the light comes from all round. */
const ROUND = 0.42;
/** A card never lies flat on the table: what one sees through a hole is so much deeper than the sheet is thick, mm. (In our photos 2 to 4; less here, where the table is not far off anywhere else.) */
const LIES = 1.3;

/** What a picture of the form takes up: of each texel the highest that was drawn there, and what it is. Without the rest only `hit`: that something was. */
interface Seen { hit?: Uint8Array; high: Float32Array; put(at: number, nx: number, ny: number, nz: number, dirt: number, kind: number): void }
/** What of the form is seen: 0 the face that is looked at, 1 the torn or cut middle of the sheet, 2 its other face. */
const enum Is { Face = 0, Core = 1, Other = 2 }

/** Every texel of a w x h picture that a net covers. `up`: 1 = seen from the front, -1 = from the back. */
function drawNet(n: Net, dirt: Float32Array | null, kind: number, m: readonly [number, number, number, number], cx: number, cy: number, up: 1 | -1, facing: 1 | -1, w: number, h: number, { hit, high, put }: Seen): void {
  const { cols, rows, pos } = n, N = hit ? pos : normalsOf(n), X = new Float32Array(cols * rows), Y = new Float32Array(cols * rows);
  for (let i = 0; i < X.length; i++) { X[i] = cx + m[0] * pos[3 * i] + m[1] * pos[3 * i + 1]; Y[i] = cy + m[2] * pos[3 * i] + m[3] * pos[3 * i + 1]; }
  const tri = (a: number, b: number, c: number): void => {
    const xa = X[a], ya = Y[a], xb = X[b], yb = Y[b], xc = X[c], yc = Y[c], bx = xb - xa, by = yb - ya, dx = xc - xa, dy = yc - ya, area = bx * dy - dx * by;
    if (Math.abs(area) < 1e-9) return;
    const x0 = Math.max(0, Math.ceil(Math.min(xa, xb, xc) - 0.5)), x1 = Math.min(w - 1, Math.floor(Math.max(xa, xb, xc) - 0.5));
    const y0 = Math.max(0, Math.ceil(Math.min(ya, yb, yc) - 0.5)), y1 = Math.min(h - 1, Math.floor(Math.max(ya, yb, yc) - 0.5));
    for (let y = y0; y <= y1; y++) {
      const py = y + 0.5 - ya, down = dx * py, over = bx * py;
      for (let x = x0, at = y * w + x0; x <= x1; x++, at++) {
        if (hit && hit[at]) continue;
        const px = x + 0.5 - xa, v = (px * dy - down) / area, q = (over - px * by) / area, u = 1 - v - q;
        if (u < -1e-6 || v < -1e-6 || q < -1e-6) continue;
        if (hit) { hit[at] = 1; continue; }
        // (how it leans is asked only of what is seen)
        const z = up * (u * pos[3 * a + 2] + v * pos[3 * b + 2] + q * pos[3 * c + 2]);
        if (z <= high[at]) continue;
        high[at] = z;
        put(at, facing * (u * N[3 * a] + v * N[3 * b] + q * N[3 * c]), facing * (u * N[3 * a + 1] + v * N[3 * b + 1] + q * N[3 * c + 1]), up * facing * (u * N[3 * a + 2] + v * N[3 * b + 2] + q * N[3 * c + 2]), dirt ? u * dirt[a] + v * dirt[b] + q * dirt[c] : 0, kind);
      }
    }
  };
  for (let j = 0; j + 1 < rows; j++) for (let i = 0; i < cols; i++) { const n1 = (i + 1) % cols, a = j * cols + i, b = j * cols + n1; tri(a, a + cols, b); tri(b, a + cols, b + cols); }
}

function drawForm(f: HoleForm, m: readonly [number, number, number, number], cx: number, cy: number, up: 1 | -1, w: number, h: number, seen: Seen): void {
  const front = up > 0 ? Is.Face : Is.Other, back = up > 0 ? Is.Other : Is.Face;
  for (const p of f.dot ? [f, f.dot] : [f]) {
    drawNet(p.front, p === f ? f.frontDirt : null, front, m, cx, cy, up, 1, w, h, seen);
    drawNet(p.back, null, back, m, cx, cy, up, -1, w, h, seen);
    drawNet(p.side, p === f ? f.sideDirt : null, Is.Core, m, cx, cy, up, 1, w, h, seen);
  }
}

/** The outline of what is open, looking straight at the sheet; mm, turning with growing angle. */
export function outlineOf(f: HoleForm): Vec2[] {
  let far = 0;
  const { pos } = f.side;
  for (let i = 0; i < pos.length; i += 3) far = Math.max(far, Math.hypot(pos[i], pos[i + 1]));
  // (each cell of the grid is asked at nine points)
  const n = clamp(Math.round(60 + 26 * far), 64, 130), by = 3, W = n * by, half = far * 1.04 + 0.03, k = W / (2 * half), hit = new Uint8Array(W * W), g = new Float32Array(n * n);
  drawForm(f, [k, 0, 0, k], W / 2, W / 2, 1, W, W, { hit, high: g, put() {} });
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) if (!hit[y * W + x] && Math.hypot(x + 0.5 - W / 2, y + 0.5 - W / 2) < far * k) g[Math.floor(y / by) * n + Math.floor(x / by)] += 1 / (by * by);
  for (let i = 0; i < g.length; i++) g[i] -= 0.5;
  const cell = (2 * half) / n, area = (r: readonly (readonly [number, number])[]): number => r.reduce((s, [x, y], i) => { const [a, b] = r[(i + 1) % r.length]; return s + x * b - a * y; }, 0) / 2;
  let best: Vec2[] | null = null, most = 0;
  for (const r of marchingSquares(g, n, n, 0, { ox: -half + cell / 2, oy: -half + cell / 2, cell, minVertices: 4 })) { const s = area(r); if (Math.abs(s) > Math.abs(most)) { most = s; best = r as Vec2[]; } }
  // (tongues that sprang back all the way leave a pinprick)
  if (!best || Math.abs(most) < 0.004 * f.r * f.r) return Array.from({ length: 8 }, (_, i): Vec2 => [0.04 * f.r * Math.cos((i * Math.PI) / 4), 0.04 * f.r * Math.sin((i * Math.PI) / 4)]);
  return most < 0 ? best.reverse() : best;
}

/** As holeStamp() (stamp.ts). `ring`: outlineOf(). `roomMm`: from the front of the sheet to what lies under it. */
export function formStamp(q: Poke, f: HoleForm, ring: readonly Vec2[], roomMm: number, w: number, h: number, cx: number, cy: number, px: readonly [number, number, number, number]): HoleStamp {
  const n = w * h, up = q.b === 1 ? -1 : 1, det = px[0] * px[3] - px[1] * px[2], k = Math.sqrt(Math.abs(det)), thick = -f.back.pos[2];
  const open = rasterizeCoverage([ring.map(([x, y]) => [cx + px[0] * x + px[1] * y, cy + px[2] * x + px[3] * y])], w, h), sdf = sdfFromCoverage(open, w, h, 1);
  // drawn larger where a texel is wide: the torn line is thinner than that
  const by = k < 14 ? 3 : k < 40 ? 2 : 1, W = w * by, H = h * by, M = W * H, K = k * by, zero = up > 0 ? 0 : -thick, NONE = -1e9;
  const high = new Float32Array(M).fill(NONE), nx = new Float32Array(M), ny = new Float32Array(M), nz = new Float32Array(M), dirt = new Float32Array(M), is = new Uint8Array(M);
  const m = px.map((v) => v * by) as [number, number, number, number];
  drawForm(f, m, cx * by, cy * by, up, W, H, { high, put(at, a, b, c, d, kind) {
    // (its slope as the picture has it: the sheet may lie turned, or mirrored)
    const l = Math.hypot(a, b) || 1, x = (px[0] * a + px[1] * b) / k, y = (px[2] * a + px[3] * b) / k, s = l / (Math.hypot(x, y) || 1);
    nx[at] = x * s; ny[at] = y * s; nz[at] = c; dirt[at] = d; is[at] = kind;
  } });
  const len = Math.hypot(LIGHT[0], LIGHT[1]), lx = LIGHT[0] / len, ly = LIGHT[1] / len, ground = zero - (up > 0 ? roomMm : 0.35 + thick);
  // heights over the face as it lies flat; where nothing was drawn, and it is not open, the sheet goes on
  const reach = f.reach * K;
  for (let o = 0; o < M; o++) {
    if (high[o] !== NONE) { high[o] -= zero; continue; }
    const x = o % W, y = (o - x) / W, inside = open[Math.floor(y / by) * w + Math.floor(x / by)] > 0 || Math.hypot(x + 0.5 - cx * by, y + 0.5 - cy * by) < 0.8 * reach * (f.r / f.reach);
    high[o] = inside ? NONE : 0;
    nz[o] = 1;
  }
  const deep = ground - zero, at = (x: number, y: number): number => (x < 0 || y < 0 || x >= W || y >= H ? 0 : high[Math.floor(y) * W + Math.floor(x)]);
  /** How much of the lamp is hidden from a spot. */
  const hidden = (x: number, y: number, z: number): number => {
    let s = 0;
    for (const steep of STEEPS) {
      let hid = 0;
      const top = (0.02 - Math.min(0, z) + (up < 0 ? 1.2 * f.r : 0)) / steep, step = Math.max(1.2 / K, top / 9);
      for (let t = step; t <= top + step && !hid; t += step) { const v = at(x + lx * t * K, y + ly * t * K), over = v - (z + steep * t); if (over > 0.012) hid = 1; }
      s += hid / STEEPS.length;
    }
    return s;
  };
  const DIRS = 6, FAR = [0.1, 0.28, 0.7, 1.6], sky = (x: number, y: number, z: number): number => {
    let s = 0;
    for (let d = 0; d < DIRS; d++) {
      const a = ((d + 0.5) / DIRS) * 2 * Math.PI, c = Math.cos(a), e = Math.sin(a);
      let most = 0;
      for (let q = 0; q < FAR.length; q++) { const r = FAR[q] * Math.max(0.5, f.r), v = at(x + c * r * K, y + e * r * K) - z; if (v > most * r) most = v / r; }
      s += 1 / (1 + most * most);
    }
    return s / DIRS;
  };
  /** What of the light reaches the ground through the opening, 0..1: without steps, as one looks right at it. */
  const down = (x: number, y: number): number => {
    const z = deep - LIES, wide = 0.42, end = (0.02 - z) / (STEEP * 0.62), step = Math.max(1 / K, end / 40);
    let hid = 0;
    for (let t = step; t < end && hid < 1; t += step) { const v = at(x + lx * t * K, y + ly * t * K); if (v !== NONE) hid = Math.max(hid, clamp(0.5 + (v - z - STEEP * t) / (2 * wide * STEEP * t))); }
    let s = 0;
    for (let d = 0; d < 12; d++) {
      const a = ((d + 0.5) / 12) * 2 * Math.PI, c = Math.cos(a), e = Math.sin(a), far = 2.2 * Math.max(0.5, f.r), by2 = far / 14;
      let r = by2;
      while (r < far && at(x + c * r * K, y + e * r * K) === NONE) r += by2;
      s += 1 / (1 + (z * z) / (r * r));
    }
    return (ROUND * s) / 12 + (1 - ROUND) * (1 - hid);
  };
  // (it changes slowly: worked out at every fourth texel, and between them by their distance)
  const LAT = Math.max(1, Math.min(5, Math.round(0.14 * k))), lw = Math.ceil(w / LAT) + 2, lattice = new Float32Array(lw * (Math.ceil(h / LAT) + 2)).fill(-1);
  const node = (i: number, j: number): number => { const o = j * lw + i; return lattice[o] >= 0 ? lattice[o] : (lattice[o] = down(i * LAT * by, j * LAT * by)); };
  const light = (i: number, j: number): number => {
    const x = i / LAT, y = j / LAT, a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b;
    return (node(a, b) * (1 - u) + node(a + 1, b) * u) * (1 - v) + (node(a, b + 1) * (1 - u) + node(a + 1, b + 1) * u) * v;
  };
  const lit = new Float32Array(n), core = new Float32Array(n), shade = new Float32Array(n), full = Math.hypot(1, STEEP), flat = STEEP / full;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let L = 0, C = 0, S = 0, got = 0, gaps = 0, skyAt = -1, hidAt = 0, inAt = -1;
    for (let b = 0; b < by; b++) for (let a = 0; a < by; a++) {
      const x = i * by + a, y = j * by + b, o = y * W + x, z = high[o];
      if (z === NONE) {
        // (light changes slowly down there: once for every texel)
        if (inAt < 0) inAt = 1 - light(i, j);
        S += inAt; gaps++;
        continue;
      }
      got++;
      if (is[o] === Is.Face && Math.abs(z) < 0.02 && nz[o] > 0.99995) { L += 1; continue; }
      if (skyAt < 0) { skyAt = z > -0.015 && up > 0 ? 1 : sky(x, y, z); hidAt = z > -0.015 && up > 0 ? 0 : hidden(x, y, z); }
      const direct = Math.max(0, (nx[o] * lx + ny[o] * ly + nz[o] * STEEP) / full) / flat;
      let v = ROUND * skyAt * (0.5 + 0.5 * Math.max(0, nz[o])) + (1 - ROUND) * Math.min(1.5, direct) * (1 - hidAt);
      // (light goes through a torn edge and round in it)
      if (is[o] === Is.Core) v = 0.12 + 0.88 * v;
      v *= 1 - 0.72 * dirt[o];
      L += v;
      if (is[o] === Is.Core) C += 1;
      else if (is[o] === Is.Other) C += 0.6;
    }
    const o = j * w + i;
    // (a gap that is no part of the opening is a dark slit in the paper)
    lit[o] = got ? L / got : open[o] < 1 ? 0.3 : 1;
    core[o] = got ? Math.min(0.92, C / got) : 0;
    shade[o] = open[o] > 0 ? clamp(gaps ? S / gaps : 0.8) : 0;
  }
  // (what is left of steps goes)
  const wide = Math.min(6, Math.round(0.09 * k)), row = new Float32Array(n);
  if (wide > 0) for (const [from, to, dx, dy] of [[shade, row, 1, 0], [row, shade, 0, 1]] as const) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const o = j * w + i;
    if (open[o] <= 0) { to[o] = 0; continue; }
    let s = 0, c = 0;
    for (let t = -wide; t <= wide; t++) { const X = i + t * dx, Y = j + t * dy; if (X >= 0 && Y >= 0 && X < w && Y < h && open[Y * w + X] > 0) { s += from[Y * w + X]; c++; } }
    to[o] = s / c;
  }
  // single fibres that stand into the opening
  const cover = new Float32Array(n);
  for (const e of f.fibres) {
    const rnd = mulberry32(e.seed), steps = Math.max(2, Math.ceil(e.long * k * 1.5)), ds = e.long / steps, thick2 = clamp(2 * e.r * k, 0.12, 1);
    let { x, y, dx, dy } = e;
    const turn = ((rnd() - 0.5) * 1.6) / steps;
    for (let s = 0; s < steps; s++) {
      const X = Math.floor(cx + px[0] * x + px[1] * y), Y = Math.floor(cy + px[2] * x + px[3] * y);
      if (X >= 0 && Y >= 0 && X < w && Y < h) cover[Y * w + X] = Math.max(cover[Y * w + X], thick2 * (1 - 0.6 * (s / steps)));
      const c = Math.cos(turn), q2 = Math.sin(turn), ex = dx * c - dy * q2;
      dy = dx * q2 + dy * c; dx = ex;
      x += dx * ds; y += dy * ds;
    }
  }
  for (let o = 0; o < n; o++) {
    if (!cover[o] || open[o] <= 0) continue;
    const c = 0.85 * cover[o] * open[o], had = 1 - open[o];
    core[o] = (core[o] * had + c) / (had + c);
    lit[o] = (lit[o] * had + c * (0.45 + 0.5 * (1 - shade[o]))) / (had + c);
    open[o] -= c;
  }
  return { w, h, open, sdf, lit, core, shade };
}
