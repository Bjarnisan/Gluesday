/**
 * EXAMPLE, not part of the program yet (example.ts): two hands cut out of coloured card that crumple the card. Cut with the scissors of
 * the app itself at the skill of the card. Each is one flat sheet with a sleeve glued on, folded across the knuckles and across the
 * fingers: it lies on the paper with its finger tips and leans on whatever is under it.
 */
import type { PieceSource, Ring } from '../../build/types';
import { cutPiece } from '../../cut';
import { rasterizeCoverage } from '../../geometry/raster';
import { resolveLook } from '../../model/look';
import type { PieceLook, Project, Vec2 } from '../../model/types';
import { mulberry } from '../sim';
import type { Hand } from '../story';

/** Pixels per mm of its picture. */
const PX = 6;
/** The picture: mm from the middle of the palm to its sides, above (finger tips) and below (sleeve). */
const SIDE = 62, ABOVE = 84, BELOW = 330;
/** Folds across it, mm above the middle of the palm; the tips are at TIP. */
const KNUCKLES = 22, JOINT = 47, TIP = 76, WRIST = -44;
const THICK = 0.8;

export interface PaperHand {
  picture: HTMLCanvasElement;
  half: number;
  /** Outlines, mm from the middle of the palm, y towards the finger tips. */
  rings: Vec2[][];
}

/** A right hand, as somebody draws one round their own: capsules from the palm. */
const LIMBS: [number, number, number, number, number, number][] = [
  [0, -20, 1, 12, 27, 30],
  [-20, 14, -29, 60, 10.5, 8.4],
  [-6, 20, -8.5, 68, 10.5, 8.6],
  [9.5, 19, 12.5, 64, 10.5, 8.4],
  [23, 11, 31.5, 49, 9.5, 7.6],
  [-18, -20, -47, 19, 13.5, 9.2],
  [0, -26, 0, -70, 22, 22],
];
const inHand = (x: number, y: number): number => {
  let d = 1e9;
  for (const [ax, ay, bx, by, ra, rb] of LIMBS) {
    const dx = bx - ax, dy = by - ay, t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    d = Math.min(d, Math.hypot(x - ax - dx * t, y - ay - dy * t) - ra - (rb - ra) * t);
  }
  return d;
};

const W = 2 * SIDE * PX, H = (ABOVE + BELOW) * PX;
/** A strip beside the hand that nobody sees keeps the colour of the cut edge. */
const EDGE_PX = 48;

function cut(what: ((x: number, y: number) => number) | Vec2[], project: Project, skill: number, seed: number): Vec2[][] {
  const w = W, h = H;
  const data = new Uint8Array(w * h);
  if (typeof what === 'function') {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) data[j * w + i] = Math.round(255 * Math.min(1, Math.max(0, 0.5 - what((i + 0.5) / PX - SIDE, ABOVE - (j + 0.5) / PX) * PX)));
  } else rasterizeCoverage([what.map(([x, y]): Vec2 => [(x + SIDE) * PX, (ABOVE - y) * PX])], w, h).forEach((v, i) => (data[i] = Math.round(v * 255)));
  const look: PieceLook = structuredClone(resolveLook(project, { kind: 'shape', look: {}, seed }));
  look.cut = { ...look.cut, tool: 'scissors', skill, marginMm: 0, roughness: 0.2, seed, fillHoles: 'auto' };
  look.paper.type = 'cardstock' as PieceLook['paper']['type'];
  const src: PieceSource = { key: 'main', mask: { width: w, height: h, data }, originX: 0, originY: 0, fill: { kind: 'color', color: '#ffffff' as never }, look, elevationMm: 0, seed };
  return cutPiece(src, PX).rings.map((r: Ring) => r.map(([x, y]): Vec2 => [x / PX - SIDE, ABOVE - y / PX]));
}

export interface HandColours { hand: string; sleeve: string; cuff: string; edge: string }
export const COLOURS: HandColours = { hand: '#e9a86b', sleeve: '#b8322f', cuff: '#f3eee2', edge: '#fbf4e6' };

export function cutHand(left: boolean, project: Project, skill: number, seed: number, colours: HandColours = COLOURS): PaperHand {
  const flip = (rings: Vec2[][]) => (left ? rings.map((r) => r.map(([x, y]): Vec2 => [-x, y])) : rings);
  const hand = flip(cut(inHand, project, skill, seed));
  const sleeve = flip(cut([[-29, -58], [29, -58], [43, -BELOW + 8], [-43, -BELOW + 8]], project, skill, seed + 11));
  const cuff = flip(cut([[-33, -46], [33, -47], [34, -66], [-34, -66]], project, skill, seed + 23));
  const picture = document.createElement('canvas');
  picture.width = W + EDGE_PX;
  picture.height = H;
  const g = picture.getContext('2d')!;
  const rnd = mulberry(seed + 5);
  // the fibres of the card, the same for all three
  const grain = document.createElement('canvas');
  grain.width = grain.height = 256;
  const q = grain.getContext('2d')!;
  const im = q.createImageData(256, 256);
  for (let i = 0; i < im.data.length; i += 4) {
    const v = rnd();
    im.data[i] = im.data[i + 1] = im.data[i + 2] = v < 0.5 ? 0 : 255;
    im.data[i + 3] = Math.abs(v - 0.5) * 2 * 17;
  }
  q.putImageData(im, 0, 0);
  for (let i = 0; i < 420; i++) {
    q.strokeStyle = rnd() < 0.5 ? 'rgba(255,255,255,.10)' : 'rgba(60,30,10,.08)';
    const x = rnd() * 256, y = rnd() * 256, a = rnd() * 7;
    q.beginPath();
    q.moveTo(x, y);
    q.lineTo(x + Math.cos(a) * 9, y + Math.sin(a) * 9);
    q.stroke();
  }
  const sheet = (rings: Vec2[][], colour: string, shadow: boolean) => {
    const path = new Path2D();
    for (const r of rings) {
      r.forEach(([x, y], i) => (i ? path.lineTo((x + SIDE) * PX, (ABOVE - y) * PX) : path.moveTo((x + SIDE) * PX, (ABOVE - y) * PX)));
      path.closePath();
    }
    g.save();
    if (shadow) (g.shadowColor = 'rgba(30,14,6,.55)'), (g.shadowBlur = 2.2 * PX), (g.shadowOffsetX = 0.5 * PX), (g.shadowOffsetY = 0.9 * PX), g.fill(path, 'evenodd');
    g.restore();
    g.save();
    g.clip(path, 'evenodd');
    g.fillStyle = colour;
    g.fillRect(0, 0, W, H);
    g.fillStyle = g.createPattern(grain, 'repeat')!;
    g.fillRect(0, 0, W, H);
    // the cut: the pale inside of the card
    g.strokeStyle = colours.edge;
    g.globalAlpha = 0.85;
    g.lineWidth = 0.75 * PX;
    g.stroke(path);
    g.restore();
  };
  sheet(hand, colours.hand, false);
  // (what the sleeve and the cuff throw on the hand must not hang in the air beside it)
  g.globalCompositeOperation = 'source-over';
  const alone = g.getImageData(0, 0, W, H);
  sheet(sleeve, colours.sleeve, true);
  sheet(cuff, colours.cuff, true);
  const all = g.getImageData(0, 0, W, H);
  for (let i = 3; i < all.data.length; i += 4) if (all.data[i] < 250 && alone.data[i] < 250) all.data[i] = all.data[i] > 200 ? all.data[i] : 0;
  g.putImageData(all, 0, 0);
  g.fillStyle = colours.edge;
  g.fillRect(W, 0, EDGE_PX, H);
  return { picture, half: 1, rings: [...hand, ...sleeve, ...cuff] };
}

/** How high the paper stands (mm), on a grid of `step` mm, 0 outside. */
export function heightsOf(pos: Float32Array): (x: number, y: number) => number {
  const S = 4, N = 80, f = new Float32Array(N * N);
  for (let i = 0; i < pos.length; i += 3) {
    const a = Math.round(pos[i] / S) + N / 2, b = Math.round(pos[i + 1] / S) + N / 2;
    for (let y = b - 1; y <= b + 1; y++) for (let x = a - 1; x <= a + 1; x++) if (x >= 0 && y >= 0 && x < N && y < N) f[y * N + x] = Math.max(f[y * N + x], pos[i + 2]);
  }
  return (x, y) => {
    const a = Math.round(x / S) + N / 2, b = Math.round(y / S) + N / 2;
    return a < 0 || b < 0 || a >= N || b >= N ? 0 : f[b * N + a];
  };
}

/**
 * The hand as triangles (x y z, normal, u v), folded so that its finger tips are where those of `q` are and all of it lies on the paper.
 * `lift` mm above that.
 */
export function layHand(h: PaperHand, q: Hand, high: (x: number, y: number) => number, lift: number): Float32Array {
  const c = Math.cos(q.turn), s = Math.sin(q.turn);
  const ahead = 66 * (1 - 0.5 * q.curl);
  const tip: Vec2 = [q.x - s * ahead, q.y + c * ahead];
  // the highest paper under the fingers' width, `back` mm behind the finger tips
  const under: number[] = [];
  const width = (back: number) => (back < 60 ? 24 : 34);
  for (let back = -4; back <= 200; back += 4) {
    let z = 0;
    for (let x = -width(back); x <= width(back); x += 6) z = Math.max(z, high(tip[0] + s * back + c * x, tip[1] - c * back + s * x));
    under.push(z);
  }
  // (a little rounder, so that it does not twitch with every fold of the paper)
  const round = under.map((_, i) => (under[Math.max(0, i - 1)] + 2 * under[i] + under[Math.min(under.length - 1, i + 1)]) / 4);
  const z0 = (back: number) => round[Math.min(round.length - 1, Math.max(0, Math.round((back + 4) / 4)))] + 2.4;
  // from the finger tips backwards: every part goes down as far as the paper under it lets it, and never steeper than card would
  const bend = Math.min(1, Math.max(0, (q.curl - 0.12) / 0.75));
  const back = [0], z = [Math.max(z0(-2), z0(2)) - 1];
  const part = [TIP - JOINT, JOINT - KNUCKLES, KNUCKLES - WRIST, BELOW + WRIST];
  const arch = [14 * bend + 2, 5 * bend, 0, 0];
  part.forEach((len, i) => {
    const b0 = back[i], from = z[i];
    let flat = len, to = 0;
    for (let n = 0; n < 4; n++) {
      to = 3;
      for (let b = b0 + 6; b <= b0 + flat; b += 4) to = Math.max(to, from + (z0(b) - from) / ((b - b0) / flat));
      to = Math.max(to, from + arch[i] - (i > 1 ? 1e3 : 40 * (1 - bend)), from - 0.62 * len);
      to = Math.min(to, from + 0.8 * len);
      flat = Math.sqrt(len * len - (to - from) ** 2);
    }
    back.push(b0 + flat);
    z.push(to);
  });
  const folds = [TIP, JOINT, KNUCKLES, WRIST, -BELOW];
  const at = (x: number, y: number, up: number): [number, number, number] => {
    let i = 0;
    while (i < 3 && y < folds[i + 1]) i++;
    const u = (folds[i] - y) / (folds[i] - folds[i + 1]);
    const dz = z[i + 1] - z[i], db = back[i + 1] - back[i], l = Math.hypot(dz, db);
    const b = back[i] + db * u - (dz / l) * up;
    return [tip[0] + s * b + c * x, tip[1] - c * b + s * x, z[i] + dz * u + (db / l) * up + lift];
  };
  const out: number[] = [];
  const tri = (p: [number, number, number][], uv: Vec2[]) => {
    const [a, b, d] = p;
    const n = [(b[1] - a[1]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[1] - a[1]), (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]), (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0])];
    const l = Math.hypot(...n) || 1;
    p.forEach((v, i) => out.push(...v, n[0] / l, n[1] / l, n[2] / l, ...uv[i]));
  };
  const uvOf = (x: number, y: number): Vec2 => [((x + SIDE) * PX) / (W + EDGE_PX), (ABOVE - y) / (ABOVE + BELOW)];
  const rows = [ABOVE, TIP, 62, JOINT, 34, KNUCKLES, 0, -22, WRIST, -90, -160, -240, -BELOW];
  for (let r = 0; r + 1 < rows.length; r++) {
    const [y1, y0] = [rows[r], rows[r + 1]];
    const A = at(-SIDE, y0, 0), B = at(SIDE, y0, 0), C = at(SIDE, y1, 0), D = at(-SIDE, y1, 0);
    const ua = uvOf(-SIDE, y0), ub = uvOf(SIDE, y0), uc = uvOf(SIDE, y1), ud = uvOf(-SIDE, y1);
    tri([A, B, C], [ua, ub, uc]);
    tri([A, C, D], [ua, uc, ud]);
  }
  // the cut edge all round: it leans out a little, so that one sees it from above
  const pale: Vec2 = [(W + EDGE_PX * 0.6) / (W + EDGE_PX), 0.5];
  for (const ring of h.rings) {
    let area = 0;
    ring.forEach(([x, y], i) => { const [a, b] = ring[(i + 1) % ring.length]; area += x * b - a * y; });
    const step = Math.max(1, Math.floor(ring.length / 420));
    const pts = ring.filter((_, i) => i % step === 0);
    if (area < 0) pts.reverse();
    pts.forEach((p, i) => {
      const e = pts[(i + 1) % pts.length], dx = e[0] - p[0], dy = e[1] - p[1], l = Math.hypot(dx, dy);
      if (l < 1e-6) return;
      const nx = (dy / l) * 0.4, ny = (-dx / l) * 0.4;
      // (from just inside the line: no gap between the sheet and its edge)
      const A = at(p[0] - nx * 0.6, p[1] - ny * 0.6, 0.06), B = at(e[0] - nx * 0.6, e[1] - ny * 0.6, 0.06), C = at(e[0] + nx, e[1] + ny, -THICK), D = at(p[0] + nx, p[1] + ny, -THICK);
      tri([D, C, B], [pale, pale, pale]);
      tri([D, B, A], [pale, pale, pale]);
    });
  }
  return new Float32Array(out);
}
