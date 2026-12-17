/**
 * Procedural UI texture generators (canvas noise -> PNG blobs). Pure: no DOM needed, so they run
 * in a Web Worker (textures.worker.ts) and never stall the UI; textures.ts is the cached API.
 * OWNER: UI theme agent.
 *
 *  - paper overlays are RGBA (light + dark marks with alpha) so one texture can tint any panel colour.
 *  - desks are opaque, seamless tiles.
 *  All tiles are seamless; all randomness is seeded so the UI looks identical every launch.
 */
import { mulberry32 } from '../../util/random';

export type PaperTexKind = 'kraft' | 'construction' | 'newsprint' | 'cardstock' | 'dark' | 'notepad' | 'aged';
export type DeskTexKind = 'wood' | 'cutting-mat' | 'toner' | 'linen' | 'felt' | 'cork';

export type TexRequest = { type: 'paper'; kind: PaperTexKind } | { type: 'desk'; kind: DeskTexKind } | { type: 'tape' } | { type: 'mottle'; dark: boolean };
export interface TexResult {
  blob: Blob;
  /** tile size in px (desks) */
  size: number;
}

export async function generateTexture(r: TexRequest): Promise<TexResult> {
  switch (r.type) {
    case 'paper':
      return { blob: await paperOverlay(r.kind), size: 256 };
    case 'desk':
      return desk(r.kind);
    case 'tape':
      return { blob: await tapeTexture(), size: 96 };
    case 'mottle':
      return { blob: await mottle(r.dark ? 5 : 3, r.dark ? 0.16 : 0.2, r.dark), size: 128 };
  }
}

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------
type Canvas2D = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
type AnyCanvas = OffscreenCanvas | HTMLCanvasElement;

function canvas(w: number, h: number): [AnyCanvas, Canvas2D] {
  if (typeof OffscreenCanvas !== 'undefined') {
    const c = new OffscreenCanvas(w, h);
    return [c, c.getContext('2d', { willReadFrequently: true })!];
  }
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })!];
}

function toBlob(c: AnyCanvas): Promise<Blob> {
  if ('convertToBlob' in c) return c.convertToBlob({ type: 'image/png' });
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('toBlob failed'))), 'image/png'));
}

function hash2(seed: number, x: number, y: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Periodic 2D value noise: lattice period px × py cells. x,y in cell units. */
function pnoise(seed: number, x: number, y: number, px: number, py: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const x0 = ((ix % px) + px) % px;
  const y0 = ((iy % py) + py) % py;
  const x1 = (x0 + 1) % px;
  const y1 = (y0 + 1) % py;
  const a = hash2(seed, x0, y0);
  const b = hash2(seed, x1, y0);
  const c = hash2(seed, x0, y1);
  const d = hash2(seed, x1, y1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/** Periodic fbm over a W×H tile; cell = size of the first octave in px (must divide W and H). */
function pfbm(seed: number, x: number, y: number, W: number, H: number, cellX: number, cellY: number, oct: number): number {
  let s = 0;
  let amp = 1;
  let tot = 0;
  let cx = cellX;
  let cy = cellY;
  for (let o = 0; o < oct; o++) {
    const px = Math.max(1, Math.round(W / cx));
    const py = Math.max(1, Math.round(H / cy));
    s += pnoise(seed + o * 131, (x / W) * px, (y / H) * py, px, py) * amp;
    tot += amp;
    amp *= 0.5;
    cx /= 2;
    cy /= 2;
  }
  return s / tot;
}

/** Draw fn at the 9 wrapped positions needed for seamless tiles (only where it can overlap). */
function wrapDraw(W: number, H: number, x: number, y: number, r: number, fn: (x: number, y: number) => void) {
  for (const dx of [-W, 0, W]) {
    for (const dy of [-H, 0, H]) {
      const xx = x + dx;
      const yy = y + dy;
      if (xx + r < 0 || yy + r < 0 || xx - r > W || yy - r > H) continue;
      fn(xx, yy);
    }
  }
}

interface FibreOpts {
  count: number;
  len: [number, number];
  width: [number, number];
  alpha: [number, number];
  colors: string[];
  curl?: number;
}

function fibres(ctx: Canvas2D, W: number, H: number, rnd: () => number, o: FibreOpts) {
  ctx.lineCap = 'round';
  for (let i = 0; i < o.count; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const len = o.len[0] + rnd() * (o.len[1] - o.len[0]);
    const a = rnd() * Math.PI * 2;
    const bend = (rnd() - 0.5) * (o.curl ?? 1.2);
    const x2 = x + Math.cos(a) * len;
    const y2 = y + Math.sin(a) * len;
    const mx = (x + x2) / 2 + Math.cos(a + Math.PI / 2) * len * bend * 0.5;
    const my = (y + y2) / 2 + Math.sin(a + Math.PI / 2) * len * bend * 0.5;
    ctx.strokeStyle = o.colors[Math.floor(rnd() * o.colors.length)];
    ctx.globalAlpha = o.alpha[0] + rnd() * (o.alpha[1] - o.alpha[0]);
    ctx.lineWidth = o.width[0] + rnd() * (o.width[1] - o.width[0]);
    wrapDraw(W, H, x, y, len + 2, (xx, yy) => {
      ctx.beginPath();
      ctx.moveTo(xx, yy);
      ctx.quadraticCurveTo(mx - x + xx, my - y + yy, x2 - x + xx, y2 - y + yy);
      ctx.stroke();
    });
  }
  ctx.globalAlpha = 1;
}

function specks(ctx: Canvas2D, W: number, H: number, rnd: () => number, count: number, r: [number, number], alpha: [number, number], colors: string[]) {
  for (let i = 0; i < count; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const rr = r[0] + Math.pow(rnd(), 2.5) * (r[1] - r[0]);
    ctx.fillStyle = colors[Math.floor(rnd() * colors.length)];
    ctx.globalAlpha = alpha[0] + rnd() * (alpha[1] - alpha[0]);
    const sx = 0.6 + rnd() * 0.8;
    const rot = rnd() * Math.PI;
    wrapDraw(W, H, x, y, rr * 2, (xx, yy) => {
      ctx.beginPath();
      ctx.ellipse(xx, yy, rr * sx, rr / sx, rot, 0, Math.PI * 2);
      ctx.fill();
    });
  }
  ctx.globalAlpha = 1;
}

/** Per-pixel grain: light/dark alpha noise. */
function grain(ctx: Canvas2D, W: number, H: number, seed: number, strength: number, light: [number, number, number], dark: [number, number, number], lowCell = 0) {
  const img = ctx.getImageData(0, 0, W, H);
  const d = img.data;
  const rnd = mulberry32(seed);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let n = rnd() - 0.5;
      if (lowCell) n = n * 0.55 + (pfbm(seed + 9, x, y, W, H, lowCell, lowCell, 3) - 0.5) * 0.9;
      const a = Math.min(1, Math.abs(n) * strength);
      const c = n > 0 ? light : dark;
      const i = (y * W + x) * 4;
      // composite over existing (premultiplied-ish: simple 'over')
      const ea = d[i + 3] / 255;
      const oa = a + ea * (1 - a);
      if (oa <= 0) continue;
      d[i] = (c[0] * a + d[i] * ea * (1 - a)) / oa;
      d[i + 1] = (c[1] * a + d[i + 1] * ea * (1 - a)) / oa;
      d[i + 2] = (c[2] * a + d[i + 2] * ea * (1 - a)) / oa;
      d[i + 3] = oa * 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

// ---------------------------------------------------------------------------
// paper overlays (RGBA)
// ---------------------------------------------------------------------------
async function paperOverlay(kind: PaperTexKind): Promise<Blob> {
  const W = 256;
  const H = 256;
  const [c, ctx] = canvas(W, H);
  const rnd = mulberry32(0x5eed + kind.length * 97);
  switch (kind) {
    case 'kraft':
      grain(ctx, W, H, 11, 0.16, [255, 240, 210], [70, 45, 20], 32);
      fibres(ctx, W, H, rnd, { count: 520, len: [4, 16], width: [0.4, 1.0], alpha: [0.08, 0.22], colors: ['#5a3a1a', '#3b2410', '#f3dfbd'] });
      specks(ctx, W, H, rnd, 140, [0.4, 1.6], [0.25, 0.6], ['#3a2412', '#20140a', '#6b4422']);
      break;
    case 'construction':
      grain(ctx, W, H, 12, 0.13, [255, 255, 255], [0, 0, 0], 16);
      fibres(ctx, W, H, rnd, { count: 700, len: [3, 11], width: [0.5, 1.3], alpha: [0.05, 0.14], colors: ['#ffffff', '#000000', '#ffffff'] , curl: 2 });
      specks(ctx, W, H, rnd, 40, [0.5, 1.2], [0.1, 0.25], ['#000000', '#ffffff']);
      break;
    case 'newsprint': {
      grain(ctx, W, H, 13, 0.11, [255, 255, 250], [40, 40, 40], 24);
      fibres(ctx, W, H, rnd, { count: 380, len: [3, 9], width: [0.3, 0.8], alpha: [0.05, 0.14], colors: ['#555', '#888', '#fff'] });
      // faint show-through text from the other side (mirrored), in columns
      ctx.save();
      ctx.translate(W, 0);
      ctx.scale(-1, 1);
      ctx.fillStyle = '#000';
      ctx.globalAlpha = 0.045;
      ctx.font = '7px serif';
      const words = 'merry christmas snow sleigh holly ivy gift star tree ribbon carol candle reindeer cookie mitten bells joy peace noel wreath garland frost cocoa'.split(' ');
      for (let col = 0; col < 2; col++) {
        for (let line = 0; line < 30; line++) {
          let x = col * 128 + 4;
          const y = 6 + line * 8.5;
          while (x < col * 128 + 120) {
            const w = words[Math.floor(rnd() * words.length)];
            ctx.fillText(w, x, y);
            x += ctx.measureText(w + ' ').width;
          }
        }
      }
      ctx.restore();
      specks(ctx, W, H, rnd, 50, [0.3, 0.9], [0.2, 0.5], ['#222']);
      break;
    }
    case 'cardstock':
      grain(ctx, W, H, 14, 0.08, [255, 255, 255], [90, 70, 40], 32);
      fibres(ctx, W, H, rnd, { count: 260, len: [3, 10], width: [0.3, 0.8], alpha: [0.04, 0.1], colors: ['#8a6a40', '#ffffff'] });
      specks(ctx, W, H, rnd, 20, [0.3, 0.8], [0.1, 0.3], ['#6b5030']);
      break;
    case 'notepad':
      grain(ctx, W, H, 15, 0.06, [255, 255, 255], [60, 60, 40], 0);
      fibres(ctx, W, H, rnd, { count: 140, len: [3, 8], width: [0.3, 0.7], alpha: [0.03, 0.08], colors: ['#776', '#fff'] });
      break;
    case 'dark':
      grain(ctx, W, H, 16, 0.12, [190, 205, 235], [0, 0, 10], 32);
      fibres(ctx, W, H, rnd, { count: 520, len: [4, 14], width: [0.4, 1.0], alpha: [0.05, 0.13], colors: ['#c8d4ee', '#9fb0d4', '#000010'] });
      specks(ctx, W, H, rnd, 30, [0.3, 0.9], [0.15, 0.35], ['#d8e2f8']);
      break;
    case 'aged': {
      // old album card: warm grain, a few fibres and "foxing" (soft rust-brown age spots)
      grain(ctx, W, H, 17, 0.1, [255, 250, 232], [120, 84, 40], 28);
      fibres(ctx, W, H, rnd, { count: 300, len: [3, 11], width: [0.3, 0.9], alpha: [0.04, 0.11], colors: ['#8a6a40', '#fff8e6', '#6b4e2a'] });
      for (let i = 0; i < 26; i++) {
        const x = rnd() * W;
        const y = rnd() * H;
        const r = 1.5 + Math.pow(rnd(), 2) * 7;
        const a = 0.05 + rnd() * 0.09;
        wrapDraw(W, H, x, y, r, (xx, yy) => {
          const g = ctx.createRadialGradient(xx, yy, 0, xx, yy, r);
          g.addColorStop(0, `rgba(128, 78, 32, ${a * 1.6})`);
          g.addColorStop(0.55, `rgba(150, 96, 44, ${a})`);
          g.addColorStop(1, 'rgba(150, 96, 44, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(xx, yy, r, 0, Math.PI * 2);
          ctx.fill();
        });
      }
      specks(ctx, W, H, rnd, 40, [0.3, 1.0], [0.15, 0.4], ['#5a3a1c', '#7a5530']);
      break;
    }
  }
  return toBlob(c);
}

/** Large-scale mottling / cockle shading (very low alpha), stretched with background-size. */
async function mottle(seed: number, strength: number, dark: boolean): Promise<Blob> {
  const W = 128;
  const H = 128;
  const [c, ctx] = canvas(W, H);
  const img = ctx.createImageData(W, H);
  const d = img.data;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const n = pfbm(seed, x, y, W, H, 64, 64, 3) - 0.5;
      const i = (y * W + x) * 4;
      const v = n > 0 ? (dark ? 200 : 255) : 0;
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = dark ? v : n > 0 ? 245 : 0;
      d[i + 3] = Math.min(255, Math.abs(n) * strength * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return toBlob(c);
}

async function tapeTexture(): Promise<Blob> {
  // masking-tape crepe: fine streaks along the length + speckle
  const W = 96;
  const H = 48;
  const [c, ctx] = canvas(W, H);
  const img = ctx.createImageData(W, H);
  const d = img.data;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const streak = pfbm(21, x, y, W, H, 48, 3, 2) - 0.5;
      const fine = hash2(22, x, y) - 0.5;
      const n = streak * 0.8 + fine * 0.35;
      const i = (y * W + x) * 4;
      const v = n > 0 ? 255 : 30;
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
      d[i + 3] = Math.min(255, Math.abs(n) * 120);
    }
  }
  ctx.putImageData(img, 0, 0);
  return toBlob(c);
}

// ---------------------------------------------------------------------------
// desks (opaque)
// ---------------------------------------------------------------------------
type RGB3 = [number, number, number];
const mix = (a: RGB3, b: RGB3, t: number): RGB3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

async function desk(kind: DeskTexKind): Promise<TexResult> {
  switch (kind) {
    case 'wood': {
      const W = 512;
      const H = 512;
      const [c, ctx] = canvas(W, H);
      const img = ctx.createImageData(W, H);
      const d = img.data;
      const plankH = 128;
      const darkC: RGB3 = [58, 36, 22];
      const lightC: RGB3 = [122, 82, 52];
      for (let y = 0; y < H; y++) {
        const plank = Math.floor(y / plankH);
        const py = y - plank * plankH;
        const tone = hash2(5, plank, 0) * 0.35 - 0.15;
        const joint = Math.floor(hash2(6, plank, 1) * W);
        for (let x = 0; x < W; x++) {
          // grain: stretched along x, warped
          const warp = pfbm(30 + plank, x, y, W, H, 256, 64, 3);
          const g = pfbm(40 + plank, x, y + warp * 40, W, H, 512, 8, 3);
          const rings = 0.5 + 0.5 * Math.sin((py + warp * 60 + g * 30) * 0.32);
          let t = clamp01(0.42 + tone + (g - 0.5) * 0.9 + (rings - 0.5) * 0.22 + (hash2(7, x, y) - 0.5) * 0.08);
          // seams
          if (py < 2 || py > plankH - 2) t *= 0.35;
          if (Math.abs(x - joint) < 1.5) t *= 0.45;
          const col = mix(darkC, lightC, t);
          const i = (y * W + x) * 4;
          d[i] = col[0];
          d[i + 1] = col[1];
          d[i + 2] = col[2];
          d[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      return { blob: await toBlob(c), size: 512 };
    }
    case 'cutting-mat': {
      const cell = 38; // ~1 cm at UI scale
      const W = cell * 10;
      const H = cell * 10;
      const [c, ctx] = canvas(W, H);
      const img = ctx.createImageData(W, H);
      const d = img.data;
      const base: RGB3 = [38, 104, 78];
      const alt: RGB3 = [46, 118, 90];
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const n = pfbm(50, x, y, W, H, 95, 95, 3);
          const col = mix(base, alt, clamp01(n * 1.2 - 0.1 + (hash2(51, x, y) - 0.5) * 0.25));
          const i = (y * W + x) * 4;
          d[i] = col[0];
          d[i + 1] = col[1];
          d[i + 2] = col[2];
          d[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      // grid
      ctx.strokeStyle = 'rgba(205, 235, 215, 0.32)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 10; i++) {
        ctx.beginPath();
        ctx.moveTo(i * cell + 0.5, 0);
        ctx.lineTo(i * cell + 0.5, H);
        ctx.moveTo(0, i * cell + 0.5);
        ctx.lineTo(W, i * cell + 0.5);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(225, 245, 230, 0.5)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0.8, 0);
      ctx.lineTo(0.8, H);
      ctx.moveTo(0, 0.8);
      ctx.lineTo(W, 0.8);
      ctx.moveTo(W / 2, 0);
      ctx.lineTo(W / 2, H);
      ctx.moveTo(0, H / 2);
      ctx.lineTo(W, H / 2);
      ctx.stroke();
      // 45° guide and small ticks
      ctx.strokeStyle = 'rgba(225, 245, 230, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(W, H);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(205, 235, 215, 0.22)';
      for (let i = 0; i < 50; i++) {
        const x = (i * cell) / 5;
        ctx.beginPath();
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, i % 5 === 0 ? 0 : 4);
        ctx.stroke();
      }
      // knife scratches
      const rnd = mulberry32(77);
      ctx.lineWidth = 0.8;
      for (let i = 0; i < 26; i++) {
        const x = rnd() * W;
        const y = rnd() * H;
        const a = rnd() < 0.5 ? (rnd() - 0.5) * 0.3 : Math.PI / 2 + (rnd() - 0.5) * 0.3;
        const len = 20 + rnd() * 120;
        ctx.strokeStyle = `rgba(${rnd() < 0.5 ? '210,240,220' : '10,40,25'},${0.12 + rnd() * 0.16})`;
        wrapDraw(W, H, x, y, len, (xx, yy) => {
          ctx.beginPath();
          ctx.moveTo(xx, yy);
          ctx.lineTo(xx + Math.cos(a) * len, yy + Math.sin(a) * len);
          ctx.stroke();
        });
      }
      return { blob: await toBlob(c), size: W };
    }
    case 'toner': {
      const W = 256;
      const H = 256;
      const [c, ctx] = canvas(W, H);
      const img = ctx.createImageData(W, H);
      const d = img.data;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const n = pfbm(60, x, y, W, H, 64, 64, 4);
          const g = hash2(61, x, y);
          let v = 26 + (n - 0.5) * 22 + (g - 0.5) * 16;
          if (g > 0.996) v = 120 + g * 60; // toner dropout specks
          const i = (y * W + x) * 4;
          d[i] = v;
          d[i + 1] = v;
          d[i + 2] = v * 0.98;
          d[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      const rnd = mulberry32(62);
      fibres(ctx, W, H, rnd, { count: 90, len: [6, 30], width: [0.4, 0.9], alpha: [0.05, 0.12], colors: ['#ffffff'] });
      return { blob: await toBlob(c), size: 256 };
    }
    case 'linen': {
      const W = 240;
      const H = 240;
      const [c, ctx] = canvas(W, H);
      const img = ctx.createImageData(W, H);
      const d = img.data;
      const darkC: RGB3 = [18, 46, 32];
      const lightC: RGB3 = [44, 86, 60];
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          // weave: alternate horizontal/vertical thread dominance on a 3px grid
          const tx = 0.5 + 0.5 * Math.sin((x / 3) * Math.PI * 2);
          const ty = 0.5 + 0.5 * Math.sin((y / 3) * Math.PI * 2);
          const thick = pfbm(70, x, y, W, H, 240, 4, 2); // slub variation along threads
          const thick2 = pfbm(71, x, y, W, H, 4, 240, 2);
          const over = (Math.floor(x / 3) + Math.floor(y / 3)) % 2 === 0;
          let t = over ? tx * 0.6 + thick * 0.5 : ty * 0.6 + thick2 * 0.5;
          t = clamp01(t * 0.75 + (pfbm(72, x, y, W, H, 120, 120, 2) - 0.5) * 0.4 + (hash2(73, x, y) - 0.5) * 0.12);
          const col = mix(darkC, lightC, t);
          const i = (y * W + x) * 4;
          d[i] = col[0];
          d[i + 1] = col[1];
          d[i + 2] = col[2];
          d[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      return { blob: await toBlob(c), size: 240 };
    }
    case 'felt': {
      const W = 256;
      const H = 256;
      const [c, ctx] = canvas(W, H);
      const img = ctx.createImageData(W, H);
      const d = img.data;
      const darkC: RGB3 = [13, 18, 34];
      const lightC: RGB3 = [34, 44, 72];
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const n = pfbm(80, x, y, W, H, 32, 32, 4);
          const t = clamp01(0.35 + (n - 0.5) * 1.1 + (hash2(81, x, y) - 0.5) * 0.3);
          const col = mix(darkC, lightC, t);
          const i = (y * W + x) * 4;
          d[i] = col[0];
          d[i + 1] = col[1];
          d[i + 2] = col[2];
          d[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      const rnd = mulberry32(82);
      fibres(ctx, W, H, rnd, { count: 1800, len: [2, 7], width: [0.3, 0.8], alpha: [0.06, 0.18], colors: ['#5a6a96', '#3a4670', '#0a0e1c'], curl: 3 });
      return { blob: await toBlob(c), size: 256 };
    }
    case 'cork': {
      // pin board: thousands of pressed cork granules of slightly different colour over dark gaps
      const W = 256;
      const H = 256;
      const [c, ctx] = canvas(W, H);
      const img = ctx.createImageData(W, H);
      const d = img.data;
      const darkC: RGB3 = [86, 52, 26];
      const lightC: RGB3 = [128, 84, 46];
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const n = pfbm(90, x, y, W, H, 64, 64, 2);
          const t = clamp01((n - 0.5) * 1.2 + 0.5 + (hash2(91, x, y) - 0.5) * 0.35);
          const col = mix(darkC, lightC, t);
          const i = (y * W + x) * 4;
          d[i] = col[0];
          d[i + 1] = col[1];
          d[i + 2] = col[2];
          d[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      const rnd = mulberry32(92);
      const grainLo: RGB3 = [150, 102, 58];
      const grainHi: RGB3 = [208, 162, 108];
      for (let i = 0; i < 5200; i++) {
        const x = rnd() * W;
        const y = rnd() * H;
        const r = 0.7 + Math.pow(rnd(), 1.6) * 2.1;
        const sx = 0.65 + rnd() * 0.7;
        const rot = rnd() * Math.PI;
        // regional tone so the board is not uniform
        const region = pfbm(93, x, y, W, H, 128, 128, 2);
        const col = mix(grainLo, grainHi, clamp01(rnd() * 0.75 + (region - 0.5) * 0.9 + 0.12));
        const shade = rnd() < 0.12 ? 0.72 : 1; // a few darker granules
        ctx.fillStyle = `rgb(${(col[0] * shade) | 0}, ${(col[1] * shade) | 0}, ${(col[2] * shade) | 0})`;
        ctx.globalAlpha = 0.55 + rnd() * 0.4;
        wrapDraw(W, H, x, y, r * 2, (xx, yy) => {
          ctx.beginPath();
          ctx.ellipse(xx, yy, r * sx, r / sx, rot, 0, Math.PI * 2);
          ctx.fill();
        });
      }
      ctx.globalAlpha = 1;
      // pits and old pin holes
      specks(ctx, W, H, rnd, 260, [0.4, 1.3], [0.35, 0.7], ['#3a2210', '#2a170a']);
      for (let i = 0; i < 7; i++) {
        const x = rnd() * W;
        const y = rnd() * H;
        wrapDraw(W, H, x, y, 3, (xx, yy) => {
          ctx.fillStyle = 'rgba(25, 12, 4, 0.75)';
          ctx.beginPath();
          ctx.arc(xx, yy, 0.9, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(230, 190, 140, 0.25)';
          ctx.lineWidth = 0.7;
          ctx.beginPath();
          ctx.arc(xx + 0.3, yy + 0.4, 1.8, 0, Math.PI * 2);
          ctx.stroke();
        });
      }
      return { blob: await toBlob(c), size: 256 };
    }
  }
}

