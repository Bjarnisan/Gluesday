/**
 * EXPERIMENT (pop-up): the card as two A4 sheets to cut out and glue. Sheet 1 is the folded card itself with the places to
 * glue on, sheet 2 the parts. Every length is the solver's, times SCALE.
 */
import type { Sheet3D } from '../../three/scene3d';
import { artOf, bounds } from './build';
import { TAB } from './solver';
import type { Xmas } from './stage';

const PPM = 6;
/** 127 x 178 mm pages do not fit A4 one above the other: everything at three quarters. */
const SCALE = 0.75;
const S = PPM * SCALE;
const CUT = '#d3261c', FOLD = '#1f5fbf', INK = '#222';

function sheetOfPaper(title: string): { c: HTMLCanvasElement; g: CanvasRenderingContext2D } {
  const c = document.createElement('canvas');
  c.width = 210 * PPM;
  c.height = 297 * PPM;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  text(g, title, 8 * PPM, 9 * PPM, 4.6, true);
  return { c, g };
}

function text(g: CanvasRenderingContext2D, s: string, x: number, y: number, mm = 3.2, bold = false, color = INK): void {
  g.font = `${bold ? 'bold ' : ''}${mm * PPM}px sans-serif`;
  g.fillStyle = color;
  g.fillText(s, x, y);
}

function line(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, fold: boolean): void {
  g.strokeStyle = fold ? FOLD : CUT;
  g.lineWidth = 0.35 * PPM;
  g.setLineDash(fold ? [2.2 * PPM, 1.4 * PPM] : []);
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();
  g.setLineDash([]);
}

function glue(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, label = ''): void {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.fillStyle = 'rgba(0,0,0,0.07)';
  g.fill();
  g.clip();
  g.strokeStyle = 'rgba(0,0,0,0.3)';
  g.lineWidth = 0.18 * PPM;
  g.beginPath();
  for (let k = -h; k < w; k += 1.6 * PPM) {
    g.moveTo(x + k, y + h);
    g.lineTo(x + k + h, y);
  }
  g.stroke();
  g.restore();
  if (label) text(g, label, x + 1 * PPM, y + Math.min(h - 0.8 * PPM, 3.2 * PPM), 2.8, true);
}

const srgb = (v: number) => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055));

/** The printed face of flat paper (x from its middle, y up from its foot) as a picture with a red cutting line round it. */
function picture(sheets: readonly Sheet3D[]): { img: HTMLCanvasElement; x0: number; y1: number } {
  const b = bounds(sheets);
  const pad = 1;
  const w = Math.ceil((b.x1 - b.x0 + 2 * pad) * S), h = Math.ceil((b.y1 - b.y0 + 2 * pad) * S);
  const img = document.createElement('canvas');
  img.width = w;
  img.height = h;
  const data = new ImageData(w, h);
  for (const s of sheets) {
    const { position: p, uv, index, groups } = s.mesh;
    const m = s.material;
    const face = m.faceColor.map(srgb);
    for (let t = groups[0].start; t < groups[0].start + groups[0].count; t += 3) {
      const id = [index[t], index[t + 1], index[t + 2]];
      const q = id.map((i) => [(p[3 * i] - b.x0 + pad) * S, (b.y1 + pad - p[3 * i + 1]) * S]);
      const det = (q[1][1] - q[2][1]) * (q[0][0] - q[2][0]) + (q[2][0] - q[1][0]) * (q[0][1] - q[2][1]);
      if (Math.abs(det) < 1e-9) continue;
      for (let y = Math.floor(Math.min(q[0][1], q[1][1], q[2][1])); y <= Math.max(q[0][1], q[1][1], q[2][1]); y++)
        for (let x = Math.floor(Math.min(q[0][0], q[1][0], q[2][0])); x <= Math.max(q[0][0], q[1][0], q[2][0]); x++) {
          const l0 = ((q[1][1] - q[2][1]) * (x + 0.5 - q[2][0]) + (q[2][0] - q[1][0]) * (y + 0.5 - q[2][1])) / det;
          const l1 = ((q[2][1] - q[0][1]) * (x + 0.5 - q[2][0]) + (q[0][0] - q[2][0]) * (y + 0.5 - q[2][1])) / det;
          const l2 = 1 - l0 - l1;
          if (l0 < -0.01 || l1 < -0.01 || l2 < -0.01 || x < 0 || y < 0 || x >= w || y >= h) continue;
          let rgb = face;
          if (m.albedo) {
            const u = l0 * uv[2 * id[0]] + l1 * uv[2 * id[1]] + l2 * uv[2 * id[2]];
            const v = l0 * uv[2 * id[0] + 1] + l1 * uv[2 * id[1] + 1] + l2 * uv[2 * id[2] + 1];
            const a = 4 * (Math.min(m.albedo.height - 1, Math.max(0, Math.floor(v * m.albedo.height))) * m.albedo.width + Math.min(m.albedo.width - 1, Math.max(0, Math.floor(u * m.albedo.width))));
            rgb = [m.albedo.data[a], m.albedo.data[a + 1], m.albedo.data[a + 2]];
          }
          data.data.set([rgb[0], rgb[1], rgb[2], 255], 4 * (y * w + x));
        }
    }
  }
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && data.data[4 * (y * w + x) + 3] === 255;
  const rim: [number, number][] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) if (!on(x, y) && (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1))) rim.push([x, y]);
  const g = img.getContext('2d')!;
  g.putImageData(data, 0, 0);
  g.fillStyle = CUT;
  for (const [x, y] of rim) g.fillRect(x - 1, y - 1, 2.5, 2.5);
  return { img, x0: b.x0 - pad, y1: b.y1 + pad };
}

const NAME: Record<string, [string, string]> = { arch: ['A', 'arch'], tree: ['T', 'tree'], bauble: ['B', 'bauble'] };

export function printSheet(x: Xmas): string[] {
  const { plan, card } = x;
  const { W, D } = plan;

  // ---- sheet 1: the card
  const one = sheetOfPaper('1 of 2: the card. Cut round it, score the blue line, fold. Hatched = glue here.');
  let g = one.g;
  const left = 12 * PPM, fold = 156 * PPM;
  const X = (mm: number) => left + mm * S, P = (p: number) => fold + p * S, Q = (q: number) => fold - q * S;
  for (const [x0, y0, x1, y1] of [[0, -D, W, -D], [W, -D, W, D], [W, D, 0, D], [0, D, 0, -D]] as const) line(g, X(x0), P(y0), X(x1), P(y1), false);
  line(g, X(0), fold, X(W), fold, true);
  text(g, 'back page (stands up)', X(3), Q(D) + 5 * PPM, 3.2);
  text(g, 'floor page (lies on the table)', X(3), P(D) - 3 * PPM, 3.2);
  text(g, 'FOLD', X(W) + 2 * PPM, fold + 1 * PPM, 3, true, FOLD);
  for (const l of plan.layers) {
    const [letter, name] = NAME[l.piece.id];
    l.tabs.forEach(([a, b]) => glue(g, X(l.piece.cx + a), P(l.a - TAB), (b - a) * S, TAB * S, `${letter} foot`));
    l.struts.forEach((s, i) => {
      if (!s.back) glue(g, X(s.x0), Q(s.b), (s.x1 - s.x0) * S, 6 * S, `${letter}${i + 1}`);
    });
    text(g, `${name}: ${(l.a * SCALE).toFixed(0)} mm from the fold`, X(W) + 2 * PPM, P(l.a) - 1 * PPM, 3);
    line(g, X(W), P(l.a), X(W) + 3 * PPM, P(l.a), true);
  }
  // where the sky goes
  for (const n of ['Moon', 'Gold star']) {
    const own = x.sky.filter((s) => s.layerId === card.project.layers.find((q) => q.name === n)!.id);
    const b = bounds(own);
    const q0 = b.y0 + card.H, q1 = b.y1 + card.H;
    g.setLineDash([1.5 * PPM, 1.5 * PPM]);
    g.strokeStyle = '#777';
    g.strokeRect(X(b.x0), Q(q1), (b.x1 - b.x0) * S, (q1 - q0) * S);
    g.setLineDash([]);
    text(g, n === 'Moon' ? 'moon' : 'star', X(b.x0), Q(q0) + 4 * PPM, 3);
  }
  const help = [
    'How to build',
    '1. Cut along red, fold along blue',
    '    (score first with an empty pen).',
    '2. Glue each foot (tab folded back,',
    '    under its piece) on the floor page.',
    '3. Glue the strut ends: one behind the',
    '    piece, the other on its mark.',
    '4. Fold the card shut while the glue',
    '    is still wet, press, open slowly.',
    '',
    'A tick beside a part: that high up,',
    'on its back, goes the strut.',
    '',
    'At 90 degrees the floor and the back',
    'make the stage. Every part folds flat.',
  ];
  help.forEach((s, i) => text(g, s, 124 * PPM, (22 + 5.4 * i) * PPM, i ? 3.2 : 4, !i));

  // ---- sheet 2: the parts
  const two = sheetOfPaper('2 of 2: the parts (same scale). Red = cut, blue = fold, hatched = glue.');
  g = two.g;
  let cx = 8 * PPM, cy = 16 * PPM, row = 0;
  const room = (w: number, h: number): [number, number] => {
    if (cx + w > two.c.width - 6 * PPM) {
      cx = 8 * PPM;
      cy += row + 7 * PPM;
      row = 0;
    }
    const at: [number, number] = [cx, cy];
    cx += w + 8 * PPM;
    row = Math.max(row, h);
    return at;
  };
  for (const l of plan.layers) {
    const [letter, name] = NAME[l.piece.id];
    const art = x.arts.get(l.piece.id)!;
    const pic = picture(art);
    // a post is a part of its own: the piece has a tab of its own only where its feet are its own
    const own = l.post ? [] : l.tabs;
    const h = pic.img.height + (own.length ? TAB * S : 0) + 5 * PPM;
    const [ox, oy] = room(pic.img.width, h);
    g.drawImage(pic.img, ox, oy);
    const px = (mm: number) => ox + (mm - pic.x0) * S, py = (v: number) => oy + (pic.y1 - v) * S;
    for (const [a, b] of own) {
      glue(g, px(a), py(0), (b - a) * S, TAB * S);
      line(g, px(a), py(0), px(a), py(-TAB), false);
      line(g, px(b), py(0), px(b), py(-TAB), false);
      line(g, px(a), py(-TAB), px(b), py(-TAB), false);
      line(g, px(a), py(0), px(b), py(0), true);
    }
    l.struts.forEach((s, i) => {
      // glued on the BACK of the piece: nothing is printed on its face, only a tick beside it says how high
      const [from, to] = i ? [ox + pic.img.width, ox + pic.img.width + 3 * PPM] : [ox - 3 * PPM, ox];
      line(g, from, py(s.b), to, py(s.b), true);
      text(g, `${letter}${i + 1}`, from - (i ? 0 : 1 * PPM), py(s.b) - 1 * PPM, 2.6, true);
    });
    text(g, `${letter}  ${name}`, ox, oy + h - 1 * PPM, 3.4, true);
  }
  for (const [n, list] of [['moon', x.sky.filter((s) => s.layerId === card.project.layers.find((q) => q.name === 'Moon')!.id)], ['star', x.sky.filter((s) => s.layerId === card.project.layers.find((q) => q.name === 'Gold star')!.id)]] as const) {
    const art = artOf(n, [...list], card.W);
    const pic = picture(art.sheets);
    const [ox, oy] = room(pic.img.width, pic.img.height + 5 * PPM);
    g.drawImage(pic.img, ox, oy);
    text(g, n, ox, oy + pic.img.height + 4 * PPM, 3);
  }
  const strips: { label: string; w: number; parts: number[] }[] = [];
  for (const l of plan.layers) {
    const [letter] = NAME[l.piece.id];
    l.struts.forEach((s, i) => strips.push({ label: `${letter}${i + 1} strut`, w: s.x1 - s.x0, parts: [6, l.a - s.pBack, 6] }));
    if (l.post) strips.push({ label: `${letter} post: top behind the piece, foot on the floor`, w: l.post.x1 - l.post.x0, parts: [l.post.v1, TAB] });
  }
  cx = 8 * PPM;
  cy += row + 9 * PPM;
  row = 0;
  for (const s of strips) {
    const len = s.parts.reduce((a, b) => a + b, 0);
    const [ox, oy] = room(Math.max(s.w * S, 22 * PPM), len * S + 6 * PPM);
    const w = s.w * S;
    let at = 0;
    s.parts.forEach((p, i) => {
      // the ends are glued, the middle of a strut stays free; a post is glued at both
      if (s.parts.length === 2 || i !== 1) glue(g, ox, oy + at * S, w, p * S);
      at += p;
      if (i < s.parts.length - 1) line(g, ox, oy + at * S, ox + w, oy + at * S, true);
    });
    for (const [a, b, c, d] of [[0, 0, w, 0], [w, 0, w, len * S], [w, len * S, 0, len * S], [0, len * S, 0, 0]]) line(g, ox + a, oy + b, ox + c, oy + d, false);
    text(g, s.label.split(':')[0], ox, oy + len * S + 4.5 * PPM, 3, true);
    if (s.parts.length === 3) text(g, `${(s.parts[1] * SCALE).toFixed(0)} mm`, ox + w + 1 * PPM, oy + (len * S) / 2, 2.6);
  }
  return [one.c.toDataURL('image/png'), two.c.toDataURL('image/png')];
}
