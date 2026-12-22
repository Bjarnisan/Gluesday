/** The experiment's own card: pieces of known shape and material, rendered by the real app renderer, level by level. */
import '../fonts/loadFonts';
import { engine } from '../engine/Engine';
import { createImageLayer, createProject, createTapeLayer } from '../model/factory';
import { maskToPngBlob, putAsset } from '../assets/assetStore';
import type { Layer, PaperTypeId, Project } from '../model/types';
import { MAT } from './sim';
import { fbm, hash } from './noise';

export const MM_W = 192;
export const MM_H = 120;
export const OUT_W = 1280;
export const OUT_H = 800;
const PX = 300 / 25.4; // canvas px per mm
const CARD = { x: 20, y: 8, w: 152, h: 104 }; // on the table, mm

type P = [number, number];
interface Piece {
  name: string;
  mat: number;
  paper: PaperTypeId;
  color: string;
  poly: P[]; // card mm
  level: 0 | 1;
}

const ellipse = (cx: number, cy: number, rx: number, ry: number, n = 40, wob = 0, seed = 1): P[] =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    const k = 1 + wob * (hash(i, seed, 5) - 0.5);
    return [cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k];
  });
const scallop = (cx: number, cy: number, rx: number, ry: number, bumps: number, depth: number): P[] =>
  Array.from({ length: bumps * 8 }, (_, i) => {
    const a = (i / (bumps * 8)) * Math.PI * 2;
    const k = 1 - depth + depth * Math.abs(Math.sin((a * bumps) / 2));
    return [cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k];
  });
const star = (cx: number, cy: number, r: number): P[] =>
  Array.from({ length: 10 }, (_, i) => {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2 + 0.12;
    const k = i % 2 ? r * 0.45 : r;
    return [cx + Math.cos(a) * k, cy + Math.sin(a) * k];
  });

const SANTA = { x: 108, y: 52 };
const PIECES: Piece[] = [
  { name: 'card', mat: MAT.card, paper: 'cardstock', color: '#f1ead8', level: 0, poly: [[0, 0], [CARD.w, 0.4], [CARD.w - 0.3, CARD.h], [0.2, CARD.h - 0.3]] },
  { name: 'trunk', mat: MAT.construction, paper: 'construction', color: '#7a4a28', level: 1, poly: [[31, 70], [40, 70], [41, 83], [30, 83]] },
  { name: 'tree', mat: MAT.construction, paper: 'construction', color: '#2f7a48', level: 1, poly: [[35, 14], [49, 34], [43, 34], [55, 53], [47, 52], [61, 73], [9, 74], [23, 52], [15, 53], [27, 34], [21, 34]] },
  { name: 'snow', mat: MAT.tissue, paper: 'tissue', color: '#bfe0ee', level: 1, poly: scallop(133, 18, 17, 10, 7, 0.22) },
  { name: 'star', mat: MAT.foil, paper: 'foil', color: '#d8b552', level: 1, poly: star(70, 22, 11) },
  { name: 'beard', mat: MAT.paper, paper: 'printer', color: '#fbfaf6', level: 1, poly: scallop(SANTA.x, SANTA.y + 18, 22, 21, 11, 0.16) },
  { name: 'face', mat: MAT.paper, paper: 'construction', color: '#efb08c', level: 1, poly: ellipse(SANTA.x, SANTA.y, 16, 15, 36, 0.04) },
  { name: 'hat', mat: MAT.construction, paper: 'construction', color: '#c1262d', level: 1, poly: [[91, 43], [96, 27], [108, 17], [124, 16], [134, 26], [125, 27], [124, 42]] },
  { name: 'brim', mat: MAT.paper, paper: 'printer', color: '#fbfaf6', level: 1, poly: [[88, 39], [107, 37], [128, 39], [127, 46], [108, 44], [89, 47]] },
  { name: 'pom', mat: MAT.paper, paper: 'printer', color: '#fbfaf6', level: 1, poly: scallop(135, 29, 6, 6, 8, 0.2) },
  { name: 'eyeL', mat: MAT.paper, paper: 'construction', color: '#232228', level: 1, poly: ellipse(SANTA.x - 6, SANTA.y - 2, 2.1, 2.6, 12) },
  { name: 'eyeR', mat: MAT.paper, paper: 'construction', color: '#232228', level: 1, poly: ellipse(SANTA.x + 7, SANTA.y - 2.5, 2.1, 2.6, 12) },
  { name: 'nose', mat: MAT.paper, paper: 'construction', color: '#d5483c', level: 1, poly: ellipse(SANTA.x + 0.5, SANTA.y + 4, 4, 3.4, 16) },
  { name: 'mouth', mat: MAT.paper, paper: 'construction', color: '#8e2a2a', level: 1, poly: [[101, 65], [108, 68], [116, 64], [113, 71], [107, 72]] },
  { name: 'gift', mat: MAT.construction, paper: 'construction', color: '#3560a8', level: 1, poly: [[61, 57], [79, 55], [81, 73], [62, 74]] },
];
export const TAPE = { x: CARD.x + 128, y: CARD.y + 23, len: 26, wid: 11, rot: -0.7 };
export const GLUE = { x: CARD.x + 83, y: CARD.y + 76 };

function crayonStroke(g: OffscreenCanvasRenderingContext2D, pts: P[], color: string, width: number, seed: number): void {
  // many thin wandering passes with gaps: wax catching on the tooth of the paper
  g.strokeStyle = color;
  g.lineCap = 'round';
  for (let pass = 0; pass < 14; pass++) {
    g.lineWidth = width * PX * 0.16;
    g.globalAlpha = 0.55;
    const off = (hash(pass, seed, 1) - 0.5) * width * 0.85;
    g.beginPath();
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
      const len = Math.hypot(bx - ax, by - ay), nx = -(by - ay) / len, ny = (bx - ax) / len;
      for (let t = 0; t <= len; t += 0.8) {
        const w = off + (fbm(t / 2, pass + i * 7, seed) - 0.5) * 0.8;
        const x = (ax + ((bx - ax) * t) / len + nx * w) * PX, y = (ay + ((by - ay) * t) / len + ny * w) * PX;
        if (hash((t * 10) | 0, pass + i * 31, seed) < 0.16) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
    }
    g.stroke();
  }
  g.globalAlpha = 1;
}

/** Crayon marks on the card itself (card mm). The face under Santa's face is only seen if it burns. */
function drawCrayon(g: OffscreenCanvasRenderingContext2D): void {
  const letters: Record<string, P[][]> = {
    M: [[[0, 10], [1, 0], [4, 6], [7, 0], [8, 10]]],
    E: [[[6, 0], [0, 0], [0, 10], [6, 10]], [[0, 5], [4, 5]]],
    R: [[[0, 10], [0, 0], [5, 1], [5, 4], [0, 5], [6, 10]]],
    Y: [[[0, 0], [3, 5], [6, 0]], [[3, 5], [3, 10]]],
    X: [[[0, 0], [7, 10]], [[7, 0], [0, 10]]],
    A: [[[0, 10], [3.5, 0], [7, 10]], [[1.5, 6], [5.5, 6]]],
    S: [[[6, 1], [2, 0], [0, 3], [6, 7], [4, 10], [0, 9]]],
  };
  let x = 12;
  const cols = ['#c4262e', '#1f7a4a', '#2b58a8'];
  [...'MERRY XMAS'].forEach((ch, k) => {
    if (ch === ' ') { x += 5; return; }
    const y = 86 + (hash(k, 3, 2) - 0.5) * 2.5;
    for (const [s, path] of letters[ch].entries())
      crayonStroke(g, path.map(([px, py]) => [x + px * 0.85, y + py * 0.95] as P), cols[k % 3], 1.9, k * 9 + s);
    x += (ch === 'M' ? 9.6 : 8.2);
  });
  // the hidden first try at a face: grumpy, crooked, one eye crossed out
  const brown = '#7a3fa0';
  const ring = ellipse(SANTA.x + 1, SANTA.y + 1, 12.5, 11.5, 22, 0.12, 4);
  crayonStroke(g, [...ring, ring[0], ring[1]], brown, 1.5, 50);
  for (const [s, path] of ([
    [[99, 46], [105, 52]], [[105, 46], [99, 52]],
    [[111, 49], [113, 47], [115, 49], [113, 51], [111, 49]],
    [[99, 61], [103, 57], [107, 61], [111, 57], [116, 60]],
    [[97, 42], [106, 45]], [[117, 42], [110, 45]],
  ] as P[][]).entries()) crayonStroke(g, path, brown, 1.5, 60 + s);
  // a few snow dots and a ground line
  for (let i = 0; i < 26; i++) {
    const cx = 6 + hash(i, 1, 8) * 140, cy = 4 + hash(i, 2, 8) * 76;
    crayonStroke(g, ellipse(cx, cy, 0.8, 0.8, 8), '#6fb6d8', 1.1, 100 + i);
  }
  crayonStroke(g, [[4, 79], [40, 77], [90, 80], [148, 76]], '#6fb6d8', 1.8, 200);
}

async function pieceAsset(p: Piece): Promise<{ image: Awaited<ReturnType<typeof putAsset>>; mask: Awaited<ReturnType<typeof putAsset>>; w: number; h: number; cx: number; cy: number }> {
  const xs = p.poly.map((q) => q[0]), ys = p.poly.map((q) => q[1]);
  const pad = 1;
  const x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad;
  const w = Math.round((Math.max(...xs) + pad - x0) * PX), h = Math.round((Math.max(...ys) + pad - y0) * PX);
  const trace = (g: OffscreenCanvasRenderingContext2D): void => {
    g.beginPath();
    p.poly.forEach(([x, y], i) => (i ? g.lineTo((x - x0) * PX, (y - y0) * PX) : g.moveTo((x - x0) * PX, (y - y0) * PX)));
    g.closePath();
  };
  const c = new OffscreenCanvas(w, h);
  const g = c.getContext('2d')!;
  g.fillStyle = p.color;
  g.fillRect(0, 0, w, h);
  if (p.name === 'card') drawCrayon(g);
  const m = new OffscreenCanvas(w, h);
  const mg = m.getContext('2d')!;
  mg.fillStyle = '#000';
  mg.fillRect(0, 0, w, h);
  mg.fillStyle = '#fff';
  trace(mg);
  mg.fill();
  const px = mg.getImageData(0, 0, w, h).data;
  const data = new Uint8Array(w * h);
  for (let i = 0; i < data.length; i++) data[i] = px[i * 4];
  const image = await putAsset(await c.convertToBlob({ type: 'image/png' }), 'source', `${p.name}.png`);
  const mask = await putAsset(await maskToPngBlob({ width: w, height: h, data }), 'mask', `${p.name}-mask.png`, { parentId: image.id });
  return { image, mask, w, h, cx: x0 * PX + w / 2, cy: y0 * PX + h / 2 };
}

export interface CardRenders {
  /** cumulative pictures: card; + pieces; + tape */
  color: ImageBitmap[];
  /** RGB = coverage of card, pieces, tape at OUT size */
  cover: Uint8Array;
  /** per level material id per output pixel */
  mat: Uint8Array[];
}

async function render(p: Project): Promise<ImageBitmap> {
  engine.setProject(p);
  await engine.whenIdle();
  return createImageBitmap(await engine.exportPng(OUT_W / p.canvas.widthPx));
}

function pixels(b: ImageBitmap): Uint8ClampedArray {
  const c = new OffscreenCanvas(OUT_W, OUT_H);
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(b, 0, 0, OUT_W, OUT_H);
  return g.getImageData(0, 0, OUT_W, OUT_H).data;
}

export async function renderCard(log: (s: string) => void): Promise<CardRenders> {
  const gl = document.createElement('canvas');
  gl.width = gl.height = 16;
  engine.attach(gl);
  await document.fonts.ready;
  await engine.whenWarm();

  const base = createProject({ styleId: 'cutglue' });
  base.id = 'burn_card';
  base.canvas = { widthPx: Math.round(MM_W * PX), heightPx: Math.round(MM_H * PX), dpi: 300, presetId: 'custom' };
  base.finish = { mode: 'clean', vignette: 0, grain: 0, showSurface: false, paperTexture: 1, handling: 0.25 };
  base.lighting = { ...base.lighting, azimuthDeg: 125, elevationDeg: 42, softness: 0.35, ambient: 0.38, intensity: 1 };
  delete base.lighting.rig;
  base.background = { ...base.background, imageAssetId: null, color: '#000000', paper: { ...base.background.paper, type: 'cardstock', tint: null } };

  const levels: Layer[][] = [[], [], []];
  let k = 0;
  for (const piece of PIECES) {
    const a = await pieceAsset(piece);
    base.assets[a.image.id] = a.image;
    base.assets[a.mask.id] = a.mask;
    const l = createImageLayer(base, { sourceAssetId: a.image.id, maskAssetId: a.mask.id, crop: { x: 0, y: 0, w: a.w, h: a.h } });
    l.id = `b${k}`;
    l.seed = 1000 + 77 * k++;
    l.sourceScale = 1;
    l.transform = { ...l.transform, x: CARD.x * PX + a.cx, y: CARD.y * PX + a.cy, rotation: 0, scale: 1 };
    l.elevationMm = 0;
    l.look = {
      cut: { ...l.look.cut, tool: piece.level === 0 ? 'knife' : 'scissors', skill: piece.level === 0 ? 0.9 : 0.62, marginMm: 0, roughness: 0 },
      paper: { ...l.look.paper, type: piece.paper, printMode: 'none', wrinkle: piece.paper === 'tissue' ? 0.5 : 0, aging: 0 },
      glue: { ...l.look.glue, type: 'glue-stick', amount: 0.55, mess: 0, lift: piece.level === 0 ? 0 : 0.15 },
    };
    levels[piece.level].push(l);
  }
  const tape = createTapeLayer(base, TAPE.x * PX, TAPE.y * PX, TAPE.rot);
  tape.id = 'bt';
  tape.seed = 5;
  tape.tape = 'washi';
  tape.color = '#d9a441';
  tape.lengthMm = TAPE.len;
  tape.widthMm = TAPE.wid;
  levels[2].push(tape);

  const color: ImageBitmap[] = [];
  for (let n = 1; n <= 3; n++) {
    color.push(await render({ ...base, layers: levels.slice(0, n).flat() }));
    log(`rendered level ${n}`);
  }
  const cover = new Uint8Array(OUT_W * OUT_H * 4);
  for (let l = 0; l < 3; l++) {
    const dark = pixels(await render({ ...base, layers: levels[l] }));
    const light = pixels(await render({ ...base, layers: levels[l], background: { ...base.background, color: '#ffffff' } }));
    // far corner = bare table
    const full = light[0] - dark[0] + light[1] - dark[1] + light[2] - dark[2];
    for (let i = 0; i < OUT_W * OUT_H; i++) {
      const j = i * 4;
      const a = 1 - (light[j] - dark[j] + light[j + 1] - dark[j + 1] + light[j + 2] - dark[j + 2]) / full;
      cover[j + l] = Math.max(0, Math.min(1, (a - 0.34) / 0.3)) * 255;
    }
    log(`coverage ${l}`);
  }

  // material per pixel: later pieces lie on earlier ones
  const mat = [new Uint8Array(OUT_W * OUT_H), new Uint8Array(OUT_W * OUT_H), new Uint8Array(OUT_W * OUT_H)];
  const mc = new OffscreenCanvas(OUT_W, OUT_H);
  const mg = mc.getContext('2d', { willReadFrequently: true })!;
  const s = OUT_W / MM_W;
  for (const piece of PIECES) {
    mg.clearRect(0, 0, OUT_W, OUT_H);
    mg.beginPath();
    piece.poly.forEach(([x, y]) => mg.lineTo((CARD.x + x) * s, (CARD.y + y) * s));
    mg.closePath();
    mg.lineWidth = 2.4 * s;
    mg.lineJoin = 'round';
    mg.fill();
    mg.stroke();
    const d = mg.getImageData(0, 0, OUT_W, OUT_H).data;
    for (let i = 0; i < OUT_W * OUT_H; i++) if (d[i * 4 + 3] > 127 && cover[i * 4 + piece.level] > 100) mat[piece.level][i] = piece.mat;
  }
  for (let i = 0; i < OUT_W * OUT_H; i++) {
    if (cover[i * 4 + 2] > 80) mat[2][i] = MAT.tape;
    for (let l = 0; l < 2; l++) if (cover[i * 4 + l] > 100 && !mat[l][i]) mat[l][i] = l ? MAT.paper : MAT.card;
    cover[i * 4 + 3] = mat[1][i] === MAT.foil ? 255 : 0;
  }
  return { color, cover, mat };
}
