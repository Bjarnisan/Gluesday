/**
 * EXPERIMENT (envelope): everything that is drawn onto the paper. All lettering is our own single-stroke alphabet, so the
 * page looks the same on every computer and needs no font files.
 */
import { mulberry32 } from '../util/random';

export const W = 164;
export const H = 114;
/** Texture pixels per mm. */
const K = 8;

export interface Style {
  skill: number;
  paper: string;
  inside: string;
  ink: string;
  lines: string[];
  seed: number;
}

export const STYLES: Record<'daycare' | 'weekend' | 'master', Style> = {
  daycare: { skill: 0, paper: '#e9b44c', inside: '#efc36a', ink: '#3b3fa8', lines: ['TO GRAMA', 'FRUM ME', 'OPEN NOW!'], seed: 7 },
  weekend: { skill: 0.5, paper: '#b79468', inside: '#cbb08a', ink: '#22262e', lines: ['GRANDMA AND GRANDPA', '14 PINE HILL', 'THE BLUE HOUSE'], seed: 23 },
  master: { skill: 0.92, paper: '#e8dfca', inside: '#efe8d8', ink: '#2a2140', lines: ['MR AND MRS NOEL', '7 WINTER LANE', 'NORTHVIEW'], seed: 41 },
};

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

/** Tileable noise: r fine fibres, g mottling, b fibre clumps, a height for the grain normal. */
export function noiseTexture(): HTMLCanvasElement {
  const N = 512;
  const [c, g] = canvas(N, N);
  const r = mulberry32(99);
  const layer = (cells: number) => {
    const v = Float32Array.from({ length: cells * cells }, () => r());
    return (x: number, y: number) => {
      const fx = (x / N) * cells, fy = (y / N) * cells;
      const i = Math.floor(fx), j = Math.floor(fy), a = fx - i, b = fy - j;
      const at = (p: number, q: number) => v[(q % cells) * cells + (p % cells)];
      return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
    };
  };
  const a = layer(256), b = layer(64), d = layer(16), e = layer(128);
  const img = g.createImageData(N, N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const k = (y * N + x) * 4;
      img.data[k] = 255 * (0.6 * a(x, y) + 0.4 * e(x, y));
      img.data[k + 1] = 255 * (0.6 * d(x, y) + 0.4 * b(x, y));
      img.data[k + 2] = 255 * (0.55 * e(x, y) + 0.45 * b(x, y));
      img.data[k + 3] = 255 * (0.5 * e(x, y) + 0.3 * b(x, y) + 0.2 * a(x, y));
    }
  }
  // (alpha is data here: keep colour channels unmultiplied by writing through ImageData only)
  g.putImageData(img, 0, 0);
  return c;
}

const GLYPHS: Record<string, string> = {
  A: '002640 1232', B: '00063645443303 3342413000', C: '4536160501103041', D: '00062645412000', E: '46060040 0333', F: '460600 0333',
  G: '45361605011030414323', H: '0006 4046 0343', I: '1636 2620 1030', J: '4641301001', K: '0006 4603 1440', L: '060040', M: '0006234640',
  N: '00064046', O: '103041453616050110', P: '00063645443303', Q: '103041453616050110 2240', R: '00063645443303 2340',
  S: '453616050413334241301001', T: '0646 2620', U: '060110304146', V: '062046', W: '0610233046', X: '0046 0640', Y: '062346 2320',
  Z: '06460040', '0': '103041453616050110', '1': '152620 1030', '2': '05163645440040', '3': '05163645443313 334241301001',
  '4': '360242 3630', '5': '460604344341301001', '6': '4536160501103041423303', '7': '064610', '8': '131405163645443313 020110304142 33',
  '9': '4313041516364541301001', '!': '2622 2021', '.': '2021', ',': '2110', '-': '1333', '&': '40152635331110304142',
};

/** Writes one line; `size` = capital height in mm, x = left end, y = baseline (mm from the bottom left of the envelope). */
function write(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, st: Style): void {
  const r = mulberry32(st.seed * 31 + Math.round(y * 7));
  const s = st.skill;
  const u = (size / 6) * K;
  const slant = s > 0.8 ? 0.28 : s > 0.3 ? 0.08 : 0;
  let cx = x * K;
  const base = (H - y) * K;
  for (const ch of text) {
    const spec = GLYPHS[ch];
    if (spec) {
      const jy = (r() - 0.5) * (1 - s) * size * 0.45 * K, rot = (r() - 0.5) * (1 - s) * 0.45, sc = 1 + (r() - 0.5) * (1 - s) * 0.45;
      g.save();
      g.translate(cx, base + jy);
      g.rotate(rot);
      g.scale(sc, sc);
      for (const stroke of spec.split(' ')) {
        const pts: [number, number][] = [];
        for (let i = 0; i < stroke.length; i += 2) {
          const px = +stroke[i] * u * 0.95, py = +stroke[i + 1] * u;
          pts.push([px + py * slant + (r() - 0.5) * (1 - s) * u * 0.9, -py + (r() - 0.5) * (1 - s) * u * 0.9]);
        }
        const passes = s < 0.3 ? 5 : 1;
        for (let p = 0; p < passes; p++) {
          g.beginPath();
          g.lineCap = g.lineJoin = 'round';
          g.strokeStyle = st.ink;
          g.globalAlpha = s < 0.3 ? 0.45 : 0.92;
          g.lineWidth = (s < 0.3 ? 0.7 : s < 0.8 ? 0.62 : 0.5) * K * (0.85 + 0.3 * r());
          const j = () => (s < 0.3 ? (r() - 0.5) * 0.7 * K : 0);
          g.moveTo(pts[0][0] + j(), pts[0][1] + j());
          for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0] + j(), pts[i][1] + j());
          g.stroke();
        }
      }
      g.restore();
    }
    cx += u * (ch === ' ' ? 3.6 : ch === 'I' || ch === '!' ? 4.6 : 5.6);
  }
  g.globalAlpha = 1;
}

/** The stamp: a piece of the card, perforated, on its own little paper. */
function stamp(g: CanvasRenderingContext2D, card: HTMLCanvasElement, st: Style): void {
  const big = st.skill < 0.3;
  const w = (big ? 40 : 25) * K, h = (big ? 46 : 30) * K;
  const [c, s] = canvas(w, h);
  s.fillStyle = '#f4efe2';
  s.fillRect(0, 0, w, h);
  const m = 2.4 * K;
  const cw = card.width * 0.66, ch = cw * ((h - 2 * m) / (w - 2 * m));
  s.drawImage(card, card.width * 0.19, card.height * 0.06, cw, Math.min(ch, card.height * 0.9), m, m, w - 2 * m, h - 2 * m);
  s.globalCompositeOperation = 'destination-out';
  const step = 2.7 * K;
  const nx = Math.round(w / step), ny = Math.round(h / step);
  for (let i = 0; i <= nx; i++) for (const y of [0, h]) (s.beginPath(), s.arc((i * w) / nx, y, 0.95 * K, 0, 7), s.fill());
  for (let j = 0; j <= ny; j++) for (const x of [0, w]) (s.beginPath(), s.arc(x, (j * h) / ny, 0.95 * K, 0, 7), s.fill());
  g.save();
  g.translate((W - (big ? 26 : 19)) * K, (big ? 40 : 29) * K);
  g.rotate(st.skill < 0.3 ? 0.27 : st.skill < 0.8 ? -0.07 : 0.006);
  g.shadowColor = 'rgba(40,25,10,.45)';
  g.shadowBlur = 0.8 * K;
  g.shadowOffsetX = 0.35 * K;
  g.shadowOffsetY = 0.45 * K;
  g.drawImage(c, -w / 2, -h / 2);
  g.restore();
}

/** A rubber-stamped postmark that was dragged while the ink was wet. */
function postmark(g: CanvasRenderingContext2D, st: Style): void {
  const r = mulberry32(st.seed + 3);
  const x = (W - (st.skill < 0.3 ? 50 : 36)) * K, y = 25 * K;
  const [c, p] = canvas(62 * K, 36 * K);
  p.translate(20 * K, 18 * K);
  p.strokeStyle = p.fillStyle = '#2c2a33';
  p.lineWidth = 0.55 * K;
  for (const rad of [13, 9]) (p.beginPath(), p.arc(0, 0, rad * K, 0, 7), p.stroke());
  const ring = 'NORTH POLE - GLUESDAY -';
  for (let i = 0; i < ring.length; i++) {
    p.save();
    p.rotate((i / ring.length) * Math.PI * 2 - 1.6);
    p.translate(-0.8 * K, -10 * K);
    p.scale(0.26, 0.26);
    write(p, ring[i], 0, H, 9, { ...st, skill: 1, ink: '#2c2a33' });
    p.restore();
  }
  p.save();
  p.translate(-6.4 * K, -(H - 1.5) * K);
  write(p, '22 DEC', 0, 0, 2.8, { ...st, skill: 1, ink: '#2c2a33' });
  p.restore();
  p.strokeStyle = '#2c2a33';
  p.lineWidth = 0.6 * K;
  for (let k = -2; k <= 2; k++) {
    p.beginPath();
    for (let i = 0; i <= 24; i++) p.lineTo((14 + i) * K, (k * 3.4 + Math.sin(i * 0.9) * 1.1) * K);
    p.stroke();
  }
  // uneven ink
  p.setTransform(1, 0, 0, 1, 0, 0);
  p.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 2600; i++) {
    p.globalAlpha = r() * 0.8;
    p.beginPath();
    p.arc(r() * c.width, r() * c.height, r() * r() * 1.6 * K, 0, 7);
    p.fill();
  }
  g.save();
  g.globalCompositeOperation = 'multiply';
  g.translate(x, y);
  g.rotate(-0.16);
  g.globalAlpha = 0.68;
  g.drawImage(c, -20 * K, -18 * K);
  for (let i = 1; i < 9; i++) {
    g.globalAlpha = 0.085 * (1 - i / 9);
    g.drawImage(c, -20 * K + i * 0.55 * K, -18 * K + i * 0.2 * K);
  }
  g.restore();
}

function paperBase(g: CanvasRenderingContext2D, w: number, h: number, colour: string, seed: number, laid = false): void {
  const r = mulberry32(seed);
  g.fillStyle = colour;
  g.fillRect(0, 0, w, h);
  // coloured fibres in the pulp
  for (let i = 0; i < (w * h) / 135; i++) {
    g.strokeStyle = r() < 0.5 ? 'rgba(80,55,30,.13)' : 'rgba(255,250,235,.16)';
    g.lineWidth = 0.6 + r() * 1.1;
    const x = r() * w, y = r() * h, a = r() * 7, l = 3 + r() * r() * 26;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + 3, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  if (laid) {
    g.strokeStyle = 'rgba(120,100,70,.06)';
    g.lineWidth = 2;
    for (let y = 0; y < h; y += 1.15 * K) (g.beginPath(), g.moveTo(0, y), g.lineTo(w, y), g.stroke());
  }
}

/** Daycare: far too much tape, painted on the sheet together with where it shines. */
function tape(g: CanvasRenderingContext2D, gloss: CanvasRenderingContext2D, st: Style): void {
  const r = mulberry32(st.seed + 17);
  const strips: [number, number, number, number][] = [
    [6, 8, 0.8, 34], [158, 6, -0.75, 36], [4, 104, -0.6, 30], [159, 105, 0.7, 38], [82, 2, 0.05, 46], [70, 6, -0.3, 30], [2, 52, 1.5, 40],
    [163, 62, 1.66, 34], [44, 112, 0.1, 40], [112, 110, -0.22, 48], [126, 113, 0.3, 30], [22, 18, -0.9, 26], [150, 92, 0.2, 30], [112, 84, 0.55, 62], [40, 98, -0.18, 58], [141, 62, -1.2, 44],
  ];
  for (const [x, y, a, len] of strips) {
    for (const [ctx, isGloss] of [[g, false], [gloss, true]] as const) {
      const rr = mulberry32(Math.round(x * 13 + y));
      ctx.save();
      ctx.translate(x * K, y * K);
      ctx.rotate(a + (r() - 0.5) * 0.05);
      const l = (len / 2) * K, h = 8 * K;
      ctx.beginPath();
      ctx.moveTo(-l, -h);
      ctx.lineTo(l, -h);
      for (let i = 0; i <= 8; i++) ctx.lineTo(l + (i % 2 ? 1.4 : -0.4) * K * rr(), -h + (i / 8) * 2 * h);
      ctx.lineTo(-l, h);
      for (let i = 8; i >= 0; i--) ctx.lineTo(-l - (i % 2 ? 1.4 : -0.4) * K * rr(), -h + (i / 8) * 2 * h);
      ctx.closePath();
      ctx.fillStyle = isGloss ? '#8a8a8a' : 'rgba(246,226,160,.34)';
      ctx.fill();
      ctx.strokeStyle = isGloss ? '#ddd' : 'rgba(150,120,50,.38)';
      ctx.lineWidth = 0.3 * K;
      ctx.stroke();
      ctx.clip();
      // creases and trapped air
      for (let i = 0; i < 9; i++) {
        ctx.strokeStyle = isGloss ? '#fff' : 'rgba(255,255,240,.34)';
        ctx.lineWidth = (0.2 + rr() * 0.9) * K;
        const px = (rr() * 2 - 1) * l;
        ctx.beginPath();
        ctx.moveTo(px, -h);
        ctx.quadraticCurveTo(px + (rr() - 0.5) * 10 * K, 0, px + (rr() - 0.5) * 8 * K, h);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}

export interface EnvelopeArt {
  front: HTMLCanvasElement;
  inner: HTMLCanvasElement;
  outer: HTMLCanvasElement;
  gloss: HTMLCanvasElement;
  flapOut: HTMLCanvasElement;
  flapIn: HTMLCanvasElement;
}

/** A pressed fold line: a dark side and a light side. */
function crease(g: CanvasRenderingContext2D, pts: [number, number][]): void {
  for (const [off, col, lw] of [[0.3, 'rgba(60,40,20,.32)', 0.45], [-0.3, 'rgba(255,250,235,.5)', 0.45], [1.1, 'rgba(60,40,20,.09)', 1.6]] as const) {
    g.strokeStyle = col;
    g.lineWidth = lw * K;
    g.beginPath();
    for (const [x, y] of pts) g.lineTo(x * K + off * K * 0.5, y * K + off * K);
    g.stroke();
  }
}

export function paintEnvelope(st: Style, card: HTMLCanvasElement): EnvelopeArt {
  const w = W * K, h = H * K;
  const laid = st.skill > 0.8;
  const [front, g] = canvas(w, h);
  const [gloss, gl] = canvas(w, h);
  gl.fillStyle = '#000';
  gl.fillRect(0, 0, w, h);
  paperBase(g, w, h, st.paper, st.seed, laid);
  if (st.skill < 0.3) {
    // the folded sheet shows where its own other side was folded round
    crease(g, [[-2, 17], [70, 9], [166, 22]]);
    crease(g, [[13, -2], [8, 116]]);
    crease(g, [[150, -2], [158, 116]]);
  } else {
    crease(g, [[0, 3.4], [W, 3.4]]);
    crease(g, [[0, H - 2.5], [W, H - 2.5]]);
  }
  const s = st.skill;
  const tx = s < 0.3 ? 24 : 40, ty = s < 0.3 ? 46 : 50, sz = s < 0.3 ? 9.5 : s < 0.8 ? 5.4 : 5;
  const gapY = s < 0.3 ? 17 : 11;
  st.lines.forEach((l, i) => write(g, l, tx + i * (s < 0.3 ? 4 : s < 0.8 ? 3 : 7), ty - i * gapY, sz, st));
  if (s >= 0.3) write(g, 'TO', tx - 16, ty + 9, 3.4, st);
  stamp(g, card, st);
  postmark(g, st);
  if (s < 0.3) {
    // a sun drawn in the empty corner
    g.strokeStyle = '#d8462c';
    g.lineWidth = 1.1 * K;
    g.lineCap = 'round';
    g.beginPath();
    for (let a = 0; a < 16; a += 0.3) g.lineTo((22 + Math.cos(a) * (6 + Math.sin(a * 7))) * K, (30 + Math.sin(a) * (6 + Math.cos(a * 5))) * K);
    for (let i = 0; i < 8; i++) (g.moveTo((22 + Math.cos(i * 0.8) * 9) * K, (30 + Math.sin(i * 0.8) * 9) * K), g.lineTo((22 + Math.cos(i * 0.8) * 15) * K, (30 + Math.sin(i * 0.8) * 14) * K));
    g.stroke();
    tape(g, gl, st);
  }

  const [inner, ig] = canvas(w, h);
  paperBase(ig, w, h, st.inside, st.seed + 1);
  if (laid) lining(ig, w, h);
  const [outer, og] = canvas(w, h);
  paperBase(og, w, h, st.paper, st.seed + 2, laid);
  // the three flaps that are glued down
  crease(og, [[0, 0], [W * 0.5 - 8, H * 0.56], [0, H]]);
  crease(og, [[W, 0], [W * 0.5 + 8, H * 0.56], [W, H]]);
  crease(og, [[1, H], [W * 0.5, H * 0.46], [W - 1, H]]);

  const [flapOut, fo] = canvas(w, FLAP * K);
  paperBase(fo, w, FLAP * K, st.paper, st.seed + 3, laid);
  crease(fo, [[0, 1.2], [W, 1.2]]);
  for (const side of [-1, 1]) {
    const edge: [number, number][] = [];
    for (let d = 0; d <= FLAP; d += 1) edge.push([W / 2 + side * (flapHalf(d) - 0.4), d]);
    crease(fo, edge);
  }
  const [flapIn, fi] = canvas(w, FLAP * K);
  paperBase(fi, w, FLAP * K, st.inside, st.seed + 4);
  if (laid) lining(fi, w, FLAP * K);
  return { front, inner, outer, gloss, flapOut, flapIn };
}

export const FLAP = 68;
/** Half the width of the back flap, `d` mm down from its hinge. */
export const flapHalf = (d: number): number => (W / 2) * (1 - 0.86 * (d / FLAP) ** 1.15) * Math.sqrt(Math.min(1, Math.max(0, (FLAP - d) / 7)) * 0.9 + 0.1);

/** Master: a printed tissue lining with gold stars. */
function lining(g: CanvasRenderingContext2D, w: number, h: number): void {
  const m = 3.5 * K;
  g.fillStyle = '#7e1f2b';
  g.fillRect(m, m, w - 2 * m, h - 2 * m);
  g.fillStyle = '#d9ad55';
  for (let j = 0, y = m + 6 * K; y < h - m; y += 9 * K, j++) {
    for (let x = m + (j % 2 ? 6 : 12) * K; x < w - m - 3 * K; x += 12 * K) {
      g.beginPath();
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2, rad = (i % 2 ? 0.6 : i % 4 ? 1.4 : 2.5) * K;
        g.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
      }
      g.fill();
    }
  }
}

export function solid(colour: string, seed = 1): HTMLCanvasElement {
  const [c, g] = canvas(1024, 1024);
  paperBase(g, 1024, 1024, colour, seed);
  return c;
}

/** The kitchen table: planks. */
export function paintTable(): HTMLCanvasElement {
  const [c, g] = canvas(2048, 2048);
  const r = mulberry32(5);
  const rows = 9;
  for (let j = 0; j < rows; j++) {
    const y = (j * 2048) / rows, h = 2048 / rows;
    const l = 33 + r() * 6;
    g.fillStyle = `hsl(${25 + r() * 4},${38 + r() * 6}%,${l}%)`;
    g.fillRect(0, y, 2048, h);
    for (let i = 0; i < 150; i++) {
      const yy = y + r() * h, a = 0.04 + r() * 0.13;
      g.strokeStyle = r() < 0.72 ? `rgba(45,22,8,${a})` : `rgba(255,214,160,${a * 0.7})`;
      g.lineWidth = 0.6 + r() * r() * 5;
      const x0 = r() * 2048 - 400, len = 200 + r() * 900, ph = r() * 7;
      g.beginPath();
      for (let k = 0; k <= 20; k++) {
        const x = x0 + (len * k) / 20;
        g.lineTo(x, yy + Math.sin(x / 190 + ph) * 3 + Math.sin(x / 61 + ph) * 1.2);
      }
      g.stroke();
    }
    g.fillStyle = 'rgba(25,12,5,.55)';
    g.fillRect(0, y, 2048, 3);
    g.fillStyle = 'rgba(255,220,170,.16)';
    g.fillRect(0, y + 3, 2048, 2);
    g.fillStyle = 'rgba(25,12,5,.45)';
    g.fillRect(r() * 2048, y, 3, h);
  }
  return c;
}

/** A tiny cut-out note with the instruction, in the same handwriting. */
export function paintNote(text: string): HTMLCanvasElement {
  const [c, g] = canvas(150 * K, 16 * K);
  paperBase(g, 150 * K, 16 * K, '#f2ead8', 8);
  const st = { ...STYLES.weekend, skill: 0.6, ink: '#33291f' };
  const width = [...text].reduce((n, ch) => n + (ch === ' ' ? 3.6 : ch === 'I' || ch === '!' ? 4.6 : 5.6), 0) * (5 / 6);
  write(g, text, (150 - width) / 2, H - 10.5, 5, st);
  return c;
}
