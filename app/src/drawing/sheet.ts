/**
 * Drawing into paper, first step: find the sheet of paper in the photo and, when it was taken at an angle, stretch it
 * back to a flat rectangle. Pure (pixels in, pixels out). Where no sheet stands out (a scan, a white table) the whole
 * picture is the sheet.
 */
import { components } from './morph';

export interface Sheet {
  data: Uint8ClampedArray;
  w: number;
  h: number;
  /** A sheet was found in the picture and cut out of it (else the whole picture is used). */
  found: boolean;
}

type P = [number, number];

const polyArea = (q: P[]) => Math.abs(q.reduce((s, p, i) => s + p[0] * q[(i + 1) % q.length][1] - q[(i + 1) % q.length][0] * p[1], 0)) / 2;

/** The 3 x 3 matrix (row major, last term 1) that takes each `from` corner to its `to` corner. */
function homography(from: P[], to: P[]): number[] {
  const m: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i], [u, v] = to[i];
    m.push([x, y, 1, 0, 0, 0, -x * u, -y * u, u], [0, 0, 0, x, y, 1, -x * v, -y * v, v]);
  }
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    [m[c], m[p]] = [m[p], m[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c || !m[c][c]) continue;
      const k = m[r][c] / m[c][c];
      for (let j = c; j < 9; j++) m[r][j] -= k * m[c][j];
    }
  }
  return [...m.map((r, i) => r[8] / r[i]), 1];
}

/**
 * The colour of the paper when it is a coloured sheet: the middle of the picture is mostly one clearly coloured tone.
 * Null for white paper, and for a photograph (no one tone fills its middle).
 */
function paperTone(data: Uint8ClampedArray, W: number, H: number): number[] | null {
  const ch: number[][] = [[], [], []];
  for (let y = H >> 2; y < (3 * H) >> 2; y += 5)
    for (let x = W >> 2; x < (3 * W) >> 2; x += 5) for (let c = 0; c < 3; c++) ch[c].push(data[(y * W + x) * 4 + c]);
  const mid = ch.map((a) => [...a].sort((p, q) => p - q)[a.length >> 1]);
  const mx = Math.max(...mid);
  if (mx < 60 || (mx - Math.min(...mid)) / mx < 0.14) return null;
  let near = 0;
  for (let i = 0; i < ch[0].length; i++) if (chromaGap(ch[0][i], ch[1][i], ch[2][i], mid) < 0.04) near++;
  return near > ch[0].length * 0.6 ? mid : null;
}

/** How different two colours are when their brightness is set aside. */
function chromaGap(r: number, g: number, b: number, of: number[]): number {
  const s = r + g + b || 1, t = of[0] + of[1] + of[2] || 1;
  return Math.hypot(r / s - of[0] / t, g / s - of[1] / t, b / s - of[2] / t);
}

/** Coloured paper read as if it were white: each channel is measured against the paper's own tone. */
function whitened(sheet: Sheet, tone: number[] | null): Sheet {
  if (!tone) return sheet;
  const mx = Math.max(...tone);
  const data = new Uint8ClampedArray(sheet.data);
  for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) data[i + c] = sheet.data[i + c] * (mx / Math.max(1, tone[c]));
  return { ...sheet, data };
}

export function findSheet(data: Uint8ClampedArray, W: number, H: number): Sheet {
  const tone = paperTone(data, W, H);
  return whitened(cutSheet(data, W, H, tone), tone);
}

function cutSheet(data: Uint8ClampedArray, W: number, H: number, tone: number[] | null): Sheet {
  const whole: Sheet = { data, w: W, h: H, found: false };
  // the sheet: the largest light, nearly colourless area (holes, which are the drawing, do not matter for corners)
  const bright = new Uint8Array(W * H);
  const values: number[] = [];
  for (let i = 0; i < W * H; i += 7) values.push(Math.max(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]));
  values.sort((a, b) => a - b);
  const paper = values[Math.floor(values.length * 0.8)] ?? 230;
  for (let i = 0; i < W * H; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    bright[i] = mx > paper * 0.3 && (tone ? chromaGap(r, g, b, tone) < 0.05 : (mx - mn) / Math.max(1, mx) < 0.2) ? 1 : 0;
  }
  const big = components(bright, W, H, (W * H) / 8).sort((a, b) => b.px.length - a.px.length)[0];
  if (!big) return whole;
  // its four corners: the furthest points toward the picture's own four corners
  const best = [Infinity, -Infinity, -Infinity, Infinity];
  const q: P[] = [[0, 0], [0, 0], [0, 0], [0, 0]];
  for (const i of big.px) {
    const x = i % W, y = (i / W) | 0, s = x + y, d = x - y;
    if (s < best[0]) (best[0] = s), (q[0] = [x, y]);
    if (d > best[1]) (best[1] = d), (q[1] = [x, y]);
    if (s > best[2]) (best[2] = s), (q[2] = [x, y]);
    if (d < best[3]) (best[3] = d), (q[3] = [x, y]);
  }
  const area = polyArea(q);
  // it fills the picture anyway, or it is not a four-cornered sheet
  if (area > W * H * 0.97 || area < W * H * 0.15) return whole;
  const len = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const top = len(q[0], q[1]), bottom = len(q[3], q[2]), left = len(q[0], q[3]), right = len(q[1], q[2]);
  if (Math.min(top, bottom) < 0.55 * Math.max(top, bottom) || Math.min(left, right) < 0.55 * Math.max(left, right)) return whole;
  const w = Math.round(Math.max(top, bottom)), h = Math.round(Math.max(left, right));
  if (w < 100 || h < 100) return whole;
  // a little inside the edge, so the table and the paper's own shadow stay outside
  const cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
  const inner = q.map(([x, y]) => [x + (cx - x) * 0.015, y + (cy - y) * 0.015] as P);
  const H3 = homography([[0, 0], [w - 1, 0], [w - 1, h - 1], [0, h - 1]], inner);
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const d = H3[6] * x + H3[7] * y + 1;
      const sx = Math.max(0, Math.min(W - 1.001, (H3[0] * x + H3[1] * y + H3[2]) / d));
      const sy = Math.max(0, Math.min(H - 1.001, (H3[3] * x + H3[4] * y + H3[5]) / d));
      const x0 = sx | 0, y0 = sy | 0, u = sx - x0, v = sy - y0, o = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) {
        const a = (y0 * W + x0) * 4 + c;
        out[o + c] = (data[a] * (1 - u) + data[a + 4] * u) * (1 - v) + (data[a + W * 4] * (1 - u) + data[a + W * 4 + 4] * u) * v;
      }
      out[o + 3] = 255;
    }
  return { data: out, w, h, found: true };
}
