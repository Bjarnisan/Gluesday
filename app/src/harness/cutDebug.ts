/**
 * Canvas2D debug page for the cut tools + rasterizer (independent of the GPU renderer).
 *
 *   http://localhost:5173/cutdebug.html?subject=tree&tools=scissors,knife&skills=0.05,0.4,0.8,1&view=paper&scale=0.35
 *
 * Params: subject = tree|ornament|star|heart|letters|circle|snowflake ; tools ; skills (ladder values: 0 Daycare,
 * .25 Kindergarten, .5 Weekend crafter, .75 Master paper artist, 1 God-like) ; view = paper|outline|fields|plan|events ;
 * scale (display px per piece px) ; size (subject mm) ; margin (mm) ; paper ; glue ; lift ; rough ; seed ;
 * holes = keep (cut out) | fill (leave) | auto ;
 * crop=x,y,w,h (fractions 0..1 of the piece rect, e.g. to inspect at 100 %) ; cols ; bg (#hex) ; fill = photo|color ; text.
 * view=plan draws the cut outline over the scissors plan (the line the hand intends) coloured by vertex kind: run
 * white, chord orange, mitre green, flat cyan, V notch red, shoulder magenta; the subject outline in blue and the
 * ideal region dashed. view=events marks every execution event (snips, joins, chops, overcuts, bites...) with a
 * coloured dot per kind, listed under the tile. Both need the cut debug hook (cut/index.ts setCutDebug).
 * Sets window.__harnessDone when finished (screenshot with scripts/shot.mjs --url "...&_=harness.html").
 */
import '../fonts/loadFonts';
import type { BuiltPiece, CutResult, FillSpec, PieceSource, Raster } from '../build/types';
import type { CutToolId, GlueTypeId, PaperTypeId, PieceLook, Vec2 } from '../model/types';
import * as cutMod from '../cut';
import { cutPiece, lastCutTimings } from '../cut';
import { lastRasterTimings, rasterizePiece } from '../build/rasterize';
import { getStyle } from '../model/styles';
import { getPaperType } from '../model/papers';
import { getCutTool } from '../model/cutTools';
import { fbm2D } from '../geometry/noise';

declare global {
  interface Window {
    __harnessDone?: boolean;
    __harnessError?: string;
    __cutStats?: unknown;
  }
}

const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => (q.has(k) ? parseFloat(q.get(k)!) : d);
const MM = num('dpi', 300) / 25.4;
const log = (s: string) => {
  document.getElementById('log')!.textContent += s + '\n';
};

interface Subj {
  key: string;
  mask: Raster;
  fill: FillSpec;
  marginMm?: number;
  outline?: Vec2[][];
}

function maskFrom(c: OffscreenCanvas): Raster {
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const px = g.getImageData(0, 0, c.width, c.height).data;
  const data = new Uint8Array(c.width * c.height);
  for (let i = 0; i < data.length; i++) data[i] = px[i * 4 + 3];
  return { width: c.width, height: c.height, data };
}

function treePath(g: OffscreenCanvasRenderingContext2D, size: number, ox: number, oy: number) {
  g.beginPath();
  const tiers = 4, top = size * 0.08, bottom = size * 0.8;
  g.moveTo(ox + size / 2, oy + top);
  for (let i = 1; i <= tiers; i++) {
    const y = top + ((bottom - top) * i) / tiers, half = size * (0.1 + 0.09 * i);
    g.lineTo(ox + size / 2 + half, oy + y);
    if (i < tiers) g.lineTo(ox + size / 2 + half * 0.45, oy + y);
  }
  for (let i = tiers; i >= 1; i--) {
    const y = top + ((bottom - top) * i) / tiers, half = size * (0.1 + 0.09 * i);
    if (i < tiers) g.lineTo(ox + size / 2 - half * 0.45, oy + y);
    g.lineTo(ox + size / 2 - half, oy + y);
  }
  g.closePath();
  g.fill();
  g.fillRect(ox + size / 2 - size * 0.05, oy + bottom, size * 0.1, size * 0.12);
}

function photoBackground(g: OffscreenCanvasRenderingContext2D, W: number, H: number, seed: number) {
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#d9d2c3');
  bg.addColorStop(1, '#a9b7c6');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y += 18) {
    g.fillStyle = (y / 18) % 2 ? 'rgba(120,90,60,0.18)' : 'rgba(255,255,255,0.15)';
    g.fillRect(0, y, W, 9);
  }
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `hsla(${(i * 47 + seed) % 360},45%,55%,0.22)`;
    g.beginPath();
    g.arc((i * 197) % W, (i * 131) % H, 10 + (i % 7) * 6, 0, Math.PI * 2);
    g.fill();
  }
}

function subjects(kind: string, sizeMm: number): Subj[] {
  const S = Math.round(sizeMm * MM);
  const pad = Math.round(S * 0.25);
  const W = S + 2 * pad, H = S + 2 * pad;
  const photo = new OffscreenCanvas(W, H);
  const pg = photo.getContext('2d')!;
  const mc = new OffscreenCanvas(W, H);
  const mg = mc.getContext('2d', { willReadFrequently: true })!;
  mg.fillStyle = '#fff';
  mg.strokeStyle = '#fff';
  photoBackground(pg, W, H, 11);
  const imgFill: FillSpec = { kind: 'image', image: photo, sx: 0, sy: 0, sw: W, sh: H, dx: 0, dy: 0, dw: W, dh: H };
  const colorFill = (c: string): FillSpec => ({ kind: 'color', color: c });
  const useColor = q.get('fill') === 'color';
  switch (kind) {
    case 'ornament': {
      const cx = W / 2, cy = pad + S * 0.58, r = S * 0.4;
      const draw = (g: OffscreenCanvasRenderingContext2D, isMask: boolean) => {
        if (!isMask) {
          const ball = g.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.05, cx, cy, r);
          ball.addColorStop(0, '#ffd0d0');
          ball.addColorStop(0.25, '#e03030');
          ball.addColorStop(1, '#5a0808');
          g.fillStyle = ball;
        }
        g.beginPath();
        g.arc(cx, cy, r, 0, Math.PI * 2);
        g.fill();
        if (!isMask) {
          g.strokeStyle = '#f2c94c';
          g.lineWidth = S * 0.04;
          g.beginPath();
          g.ellipse(cx, cy, r * 0.98, r * 0.25, 0, 0, Math.PI * 2);
          g.stroke();
          g.fillStyle = '#c9a227';
        }
        g.fillRect(cx - r * 0.22, cy - r - r * 0.22, r * 0.44, r * 0.3);
        if (!isMask) g.strokeStyle = '#b08a1a';
        g.lineWidth = S * 0.035;
        g.beginPath();
        g.arc(cx, cy - r - r * 0.36, r * 0.15, 0, Math.PI * 2);
        g.stroke();
      };
      draw(pg, false);
      draw(mg, true);
      return [{ key: 'orn', mask: maskFrom(mc), fill: useColor ? colorFill('#c0262d') : imgFill }];
    }
    case 'star':
    case 'circle':
    case 'heart':
    case 'snowflake': {
      const cx = W / 2, cy = H / 2, R = S / 2;
      const path = (g: OffscreenCanvasRenderingContext2D) => {
        g.beginPath();
        if (kind === 'circle') g.arc(cx, cy, R * 0.95, 0, Math.PI * 2);
        else if (kind === 'star') {
          for (let i = 0; i < 10; i++) {
            const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? R * 0.42 : R;
            g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
          }
        } else if (kind === 'heart') {
          for (let i = 0; i < 200; i++) {
            const t = (i / 200) * Math.PI * 2;
            const x = 16 * Math.pow(Math.sin(t), 3), y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
            g.lineTo(cx + (x / 17) * R, cy + (y / 17) * R - R * 0.05);
          }
        } else {
          // snowflake: 6 arms with side branches + holes
          for (let i = 0; i < 6; i++) {
            const a = (i * Math.PI) / 3;
            const ca = Math.cos(a), sa = Math.sin(a);
            const seg = (x0: number, y0: number, x1: number, y1: number, wdt: number) => {
              g.save();
              g.lineCap = 'round';
              g.lineWidth = wdt;
              g.beginPath();
              g.moveTo(cx + (x0 * ca - y0 * sa) * R, cy + (x0 * sa + y0 * ca) * R);
              g.lineTo(cx + (x1 * ca - y1 * sa) * R, cy + (x1 * sa + y1 * ca) * R);
              g.stroke();
              g.restore();
            };
            seg(0, 0, 0.95, 0, R * 0.12);
            seg(0.45, 0, 0.7, 0.25, R * 0.09);
            seg(0.45, 0, 0.7, -0.25, R * 0.09);
            seg(0.7, 0, 0.88, 0.14, R * 0.07);
            seg(0.7, 0, 0.88, -0.14, R * 0.07);
          }
          g.beginPath();
          g.arc(cx, cy, R * 0.28, 0, Math.PI * 2);
        }
        g.closePath();
        g.fill();
        if (kind === 'snowflake') {
          g.save();
          g.globalCompositeOperation = 'destination-out';
          g.beginPath();
          g.arc(cx, cy, R * 0.12, 0, Math.PI * 2);
          g.fill();
          g.restore();
        }
      };
      const grad = pg.createLinearGradient(0, 0, W, H);
      grad.addColorStop(0, '#f6d04d');
      grad.addColorStop(1, '#d8901a');
      pg.fillStyle = grad;
      pg.strokeStyle = grad;
      path(pg);
      path(mg);
      const col = kind === 'heart' ? '#c8302c' : kind === 'snowflake' ? '#e8eef4' : '#e8b23a';
      return [{ key: kind, mask: maskFrom(mc), fill: useColor || kind !== 'circle' ? colorFill(col) : imgFill, marginMm: q.has('margin') ? undefined : 0 }];
    }
    case 'letters': {
      const text = q.get('text') ?? 'MERRY';
      const cap = num('cap', 16) * MM;
      const fontPx = cap / 0.72;
      const font = `400 ${fontPx}px "Archivo Black"`;
      const out: Subj[] = [];
      const colors = ['#d62828', '#2a9d3c', '#f4d35e', '#3a86ff', '#ff70a6'];
      [...text].forEach((ch, i) => {
        if (!ch.trim()) return;
        const c = new OffscreenCanvas(Math.ceil(fontPx * 1.1), Math.ceil(fontPx * 1.25));
        const g = c.getContext('2d', { willReadFrequently: true })!;
        g.font = font;
        g.fillStyle = '#fff';
        g.fillText(ch, fontPx * 0.05, fontPx * 0.98);
        out.push({ key: `g${i}`, mask: maskFrom(c), fill: colorFill(colors[i % colors.length]), marginMm: q.has('margin') ? undefined : 0 });
      });
      return out;
    }
    case 'tree':
    default: {
      const grad = pg.createLinearGradient(0, 0, W, H);
      grad.addColorStop(0, '#2f8f46');
      grad.addColorStop(1, '#0f4a22');
      pg.fillStyle = grad;
      treePath(pg, S, pad, pad);
      pg.fillStyle = '#6b4423';
      pg.fillRect(pad + S / 2 - S * 0.05, pad + S * 0.8, S * 0.1, S * 0.12);
      for (let i = 0; i < 16; i++) {
        pg.fillStyle = ['#e63946', '#f4d35e', '#3a86ff'][i % 3];
        pg.beginPath();
        pg.arc(pad + S * (0.36 + (0.28 * ((i * 37) % 10)) / 10), pad + S * (0.25 + (0.5 * ((i * 53) % 10)) / 10), S * 0.02, 0, Math.PI * 2);
        pg.fill();
      }
      treePath(mg, S, pad, pad);
      return [{ key: 'tree', mask: maskFrom(mc), fill: useColor ? colorFill('#2f8f46') : imgFill }];
    }
  }
}

function makeLook(tool: CutToolId, skill: number): PieceLook {
  const base = getStyle(q.get('style') ?? 'cartoon').look;
  const look: PieceLook = JSON.parse(JSON.stringify(base));
  look.cut.tool = tool;
  look.cut.skill = skill;
  look.cut.marginMm = q.has('margin') ? num('margin', 2) : getCutTool(tool).defaultMarginMm;
  look.cut.roughness = num('rough', 0.2);
  look.cut.seed = num('seed', 7);
  look.cut.marginFill = (q.get('marginFill') as PieceLook['cut']['marginFill']) ?? 'source';
  look.cut.fillHoles = q.get('holes') === 'keep' ? false : q.get('holes') === 'fill' ? true : 'auto';
  look.paper.type = (q.get('paper') as PaperTypeId) ?? 'printer';
  look.glue.type = (q.get('glue') as GlueTypeId) ?? 'glue-stick';
  look.glue.lift = num('lift', 0.3);
  look.glue.amount = num('amount', 0.6);
  return look;
}

// ---------------------------------------------------------------------------
// Fake shading (debug only): background card, soft shadow, paper with edge core/char, creases, flaps.
// ---------------------------------------------------------------------------
function hex(h: string): [number, number, number] {
  const v = parseInt(h.replace('#', ''), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
const sstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function shade(p: BuiltPiece, cut: CutResult, view: string): ImageData {
  const { width: w, height: h, fields, albedo } = p;
  const img = new ImageData(w, h);
  const out = img.data;
  const bg = hex(q.get('bg') ?? '#2f5d3f');
  const paper = getPaperType(p.look.paper.type);
  const core = hex(paper.coreColor);
  const back = hex(paper.backColor);
  const tool = p.look.cut.tool;
  const meta = cut.meta ?? {};
  const R = (x: number, y: number) => {
    const xi = Math.max(0, Math.min(w - 1, Math.round(x))), yi = Math.max(0, Math.min(h - 1, Math.round(y)));
    return fields[(yi * w + xi) * 4];
  };
  const shOff = 1.1 * MM;
  const shBlur = 1.0 * MM;
  const coreW = tool === 'torn' ? (meta.coreWidthMm ?? 1) * MM : Math.max(0.6, paper.thicknessMm * MM * 0.9);
  const charW = (meta.charWidthMm ?? 1) * MM, scorchW = (meta.scorchWidthMm ?? 4) * MM;
  const seed = p.seed;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = y * w + x;
      const d = fields[k * 4], fl = fields[k * 4 + 1], dk = fields[k * 4 + 2], lift = fields[k * 4 + 3];
      if (view === 'fields') {
        const v = Math.max(0, Math.min(1, 0.5 + d / (2 * p.pad)));
        const iso = Math.abs(((d / MM) % 1 + 1) % 1 - 0.5) < 0.04 ? 0.6 : 1;
        out[k * 4] = (d > 0 ? 255 * v : 80 * v) * iso + lift * 255;
        out[k * 4 + 1] = (60 + 180 * fl) * iso;
        out[k * 4 + 2] = (d > 0 ? 60 : 160 * v) * iso + dk * 200;
        out[k * 4 + 3] = 255;
        continue;
      }
      // shadow
      const o = shOff * (1 + 3 * lift);
      const ds = R(x - o * 0.6, y - o);
      const sh = 0.55 * sstep(-shBlur, shBlur * 0.6, ds);
      let r = bg[0] * (1 - sh), g = bg[1] * (1 - sh), b = bg[2] * (1 - sh);
      const a = Math.min(1, Math.max(0, d + 0.5));
      if (a > 0) {
        let pr = albedo.data[k * 4], pg = albedo.data[k * 4 + 1], pb = albedo.data[k * 4 + 2];
        // edge normal from the distance gradient (light from top-left)
        const gx = R(x + 1, y) - R(x - 1, y), gy = R(x, y + 1) - R(x, y - 1);
        const gl = Math.hypot(gx, gy) || 1;
        const lit = (-gx / gl) * -0.6 + (-gy / gl) * -0.8; // outward normal . light dir
        if (tool === 'burned') {
          const t = sstep(0, charW, d);
          const s = sstep(0, scorchW, d) * (0.85 + 0.15 * fbm2D(x, y, seed, 3 * MM, 2));
          pr = pr * (0.55 + 0.45 * s) * (0.75 + 0.25 * s) + 0;
          pg = pg * (0.42 + 0.58 * s) * (0.7 + 0.3 * s);
          pb = pb * (0.3 + 0.7 * s) * (0.7 + 0.3 * s);
          pr = 25 + (pr - 25) * t;
          pg = 18 + (pg - 18) * t;
          pb = 14 + (pb - 14) * t;
        } else if (tool === 'torn') {
          const nz = fbm2D(x, y, seed, 1.2 * MM, 3);
          const cw = coreW * (0.6 + 0.7 * (fbm2D(x, y, seed + 9, 12 * MM, 2) * 0.5 + 0.5));
          const t = sstep(cw * 0.6, cw * (1.1 + 0.2 * nz), d);
          pr = core[0] + (pr - core[0]) * t;
          pg = core[1] + (pg - core[1]) * t;
          pb = core[2] + (pb - core[2]) * t;
        } else if (!p.look.cut.tool.startsWith('fold')) {
          // thin bright/dark cut edge
          const t = sstep(0, coreW, d);
          const e = (0.85 + 0.35 * lit) * 1;
          pr = core[0] * e + (pr - core[0] * e) * t;
          pg = core[1] * e + (pg - core[1] * e) * t;
          pb = core[2] * e + (pb - core[2] * e) * t;
        } else {
          const t = sstep(0, 0.8 * MM, d);
          const e = 0.8 + 0.3 * lit;
          pr *= e + (1 - e) * t;
          pg *= e + (1 - e) * t;
          pb *= e + (1 - e) * t;
        }
        if (fl > 0) {
          pr = pr + (back[0] * 0.93 - pr) * fl;
          pg = pg + (back[1] * 0.93 - pg) * fl;
          pb = pb + (back[2] * 0.93 - pb) * fl;
        }
        const m = 1 - 0.55 * dk;
        const lb = 1 + 0.12 * lift;
        pr *= m * lb;
        pg *= m * lb;
        pb *= m * lb;
        r = r + (pr - r) * a;
        g = g + (pg - g) * a;
        b = b + (pb - b) * a;
      }
      out[k * 4] = r;
      out[k * 4 + 1] = g;
      out[k * 4 + 2] = b;
      out[k * 4 + 3] = 255;
    }
  return img;
}

function drawOutline(ctx: CanvasRenderingContext2D, p: BuiltPiece, cut: CutResult, src: PieceSource, s: number) {
  const ox = p.x - src.originX, oy = p.y - src.originY; // rect origin in mask px
  ctx.save();
  ctx.scale(s, s);
  ctx.translate(-ox, -oy);
  ctx.lineWidth = 1 / s;
  ctx.strokeStyle = '#ffeb3b';
  for (const r of cut.rings) {
    ctx.beginPath();
    r.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.stroke();
  }
  ctx.strokeStyle = '#ff3b3b';
  ctx.lineWidth = 2 / s;
  for (const sl of cut.slits) {
    ctx.beginPath();
    sl.points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
  }
  ctx.strokeStyle = '#3bd1ff';
  for (const c of cut.creases) {
    ctx.beginPath();
    ctx.moveTo(c.a[0], c.a[1]);
    ctx.lineTo(c.b[0], c.b[1]);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,120,255,0.35)';
  for (const f of cut.flaps) {
    ctx.beginPath();
    f.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Plan and events views (scissors v2 debug hook; feature-detected)
// ---------------------------------------------------------------------------
interface DebugPlanRing {
  pts: Vec2[];
  kind: Uint8Array;
}
interface DebugCapture {
  plan?: { rings: DebugPlanRing[] };
  region?: Vec2[][];
  subject?: Vec2[][];
  events?: { kind: string; x: number; y: number }[];
}
const dbgApi = cutMod as unknown as { setCutDebug?: (on: boolean) => void; lastCutDebug?: DebugCapture };
const KIND_COLOR = ['#ffffff', '#ff9800', '#4caf50', '#00e5ff', '#ff1744', '#e040fb'];
const KIND_NAME = ['run', 'chord', 'mitre', 'flat', 'V notch', 'shoulder'];
const EVENT_COLOR: Record<string, string> = {
  snip: '#9e9e9e', join: '#bdbdbd', restart: '#ffffff', regrip: '#ffeb3b', jog: '#ffc107', refineJog: '#ffc107', kink: '#ff9800',
  chop: '#f44336', round: '#e91e63', tornTag: '#9c27b0', overcut: '#ff1744', undershoot: '#673ab7', hangnail: '#3f51b5',
  notch: '#2196f3', chew: '#03a9f4', overshoot: '#00bcd4', accidental: '#ff5722', gross: '#cddc39', lip: '#8bc34a',
};
const eventColor = (k: string) => EVENT_COLOR[k] ?? '#ffffff';

function copyDebug(): DebugCapture | null {
  const d = dbgApi.lastCutDebug;
  if (!d) return null;
  return { plan: d.plan ? { rings: d.plan.rings.map((r) => ({ pts: r.pts.slice(), kind: r.kind.slice() })) } : undefined, region: d.region?.map((r) => r.slice()), subject: d.subject?.map((r) => r.slice()), events: d.events?.slice() };
}

function strokeRing(ctx: CanvasRenderingContext2D, r: readonly Vec2[], closed = true) {
  ctx.beginPath();
  r.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  if (closed) ctx.closePath();
  ctx.stroke();
}

function drawPlan(ctx: CanvasRenderingContext2D, p: BuiltPiece, dbg: DebugCapture, src: PieceSource, s: number) {
  const ox = p.x - src.originX, oy = p.y - src.originY;
  ctx.save();
  ctx.scale(s, s);
  ctx.translate(-ox, -oy);
  ctx.lineWidth = 1 / s;
  ctx.strokeStyle = '#4f8cff';
  for (const r of dbg.subject ?? src.outline ?? []) strokeRing(ctx, r);
  ctx.setLineDash([4 / s, 3 / s]);
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  for (const r of dbg.region ?? []) strokeRing(ctx, r);
  ctx.setLineDash([]);
  ctx.lineWidth = 2 / s;
  for (const r of dbg.plan?.rings ?? []) {
    const n = r.pts.length;
    for (let i = 0; i < n; i++) {
      const a = r.pts[i], b = r.pts[(i + 1) % n];
      ctx.strokeStyle = KIND_COLOR[r.kind[i]] ?? '#ffffff';
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
    }
    for (let i = 0; i < n; i++)
      if (r.kind[i] >= 2) {
        ctx.fillStyle = KIND_COLOR[r.kind[i]];
        ctx.beginPath();
        ctx.arc(r.pts[i][0], r.pts[i][1], 3 / s, 0, 2 * Math.PI);
        ctx.fill();
      }
  }
  ctx.restore();
}

function drawEvents(ctx: CanvasRenderingContext2D, p: BuiltPiece, dbg: DebugCapture, src: PieceSource, s: number): Record<string, number> {
  const ox = p.x - src.originX, oy = p.y - src.originY;
  const counts: Record<string, number> = {};
  ctx.save();
  ctx.scale(s, s);
  ctx.translate(-ox, -oy);
  for (const e of dbg.events ?? []) {
    counts[e.kind] = (counts[e.kind] ?? 0) + 1;
    const small = e.kind === 'snip' || e.kind === 'join';
    ctx.fillStyle = eventColor(e.kind);
    ctx.beginPath();
    ctx.arc(e.x, e.y, (small ? 1.5 : 3.5) / s, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.restore();
  return counts;
}

async function main() {
  await document.fonts.ready;
  await document.fonts.load(`400 40px "Archivo Black"`);
  const tools = (q.get('tools') ?? 'scissors,knife,torn,burned,folded,pinking,deckle,laser').split(',') as CutToolId[];
  const skills = (q.get('skills') ?? '0.05,0.4,0.8,1').split(',').map(parseFloat);
  const view = q.get('view') ?? 'paper';
  const scale = num('scale', 0.35);
  const subjKind = q.get('subject') ?? 'tree';
  const subj = subjects(subjKind, num('size', 70));
  const grid = document.getElementById('grid')!;
  grid.style.gridTemplateColumns = `repeat(${num('cols', skills.length)}, auto)`;
  const crop = q.get('crop')?.split(',').map(parseFloat);
  const stats: { tool: string; skill: number; cutMs: number; rastMs: number; w: number; h: number; verts: number }[] = [];
  for (const tool of tools)
    for (const skill of skills) {
      const look = makeLook(tool, skill);
      // lay out all pieces of the subject (letters) side by side
      const built: { p: BuiltPiece; cut: CutResult; src: PieceSource; dbg: DebugCapture | null }[] = [];
      let cutMs = 0, rastMs = 0, verts = 0;
      let xoff = 0;
      const wantDebug = (view === 'plan' || view === 'events') && typeof dbgApi.setCutDebug === 'function';
      for (const s of subj) {
        const src: PieceSource = { key: s.key, mask: s.mask, outline: s.outline, originX: xoff, originY: 0, fill: s.fill, look, elevationMm: 0, marginMm: s.marginMm, seed: num('pieceSeed', 1234) + s.key.length * 17 + s.key.charCodeAt(s.key.length - 1) };
        if (wantDebug) dbgApi.setCutDebug!(true);
        const t0 = performance.now();
        const cut = cutPiece(src, MM);
        const t1 = performance.now();
        const dbg = wantDebug ? copyDebug() : null;
        if (wantDebug) dbgApi.setCutDebug!(false);
        if (!cut.rings.length) continue;
        const ct = JSON.stringify(lastCutTimings, (_k, v) => (typeof v === 'number' ? Math.round(v) : v));
        const p = rasterizePiece(src, cut, MM);
        const t2 = performance.now();
        log(`${tool}@${skill} ${s.key}: cut ${ct} raster ${JSON.stringify(lastRasterTimings, (_k, v) => (typeof v === 'number' ? Math.round(v) : v))}`);
        cutMs += t1 - t0;
        rastMs += t2 - t1;
        verts += cut.rings.reduce((a, r) => a + r.length, 0);
        built.push({ p, cut, src, dbg });
        xoff += s.mask.width * 0.92;
      }
      if (!built.length) continue;
      const minX = Math.min(...built.map((b) => b.p.x)), minY = Math.min(...built.map((b) => b.p.y));
      const maxX = Math.max(...built.map((b) => b.p.x + b.p.width)), maxY = Math.max(...built.map((b) => b.p.y + b.p.height));
      let cx0 = 0, cy0 = 0, cw = maxX - minX, ch = maxY - minY;
      if (crop) {
        cx0 = crop[0] * cw;
        cy0 = crop[1] * ch;
        cw = crop[2] * cw;
        ch = crop[3] * ch;
      }
      const fig = document.createElement('figure');
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(cw * scale));
      cv.height = Math.max(1, Math.round(ch * scale));
      const ctx = cv.getContext('2d')!;
      ctx.imageSmoothingQuality = 'high';
      ctx.fillStyle = q.get('bg') ?? '#2f5d3f';
      ctx.fillRect(0, 0, cv.width, cv.height);
      const evCounts: Record<string, number> = {};
      for (const b of built) {
        const img = shade(b.p, b.cut, view === 'fields' ? 'fields' : 'paper');
        const tmp = new OffscreenCanvas(b.p.width, b.p.height);
        tmp.getContext('2d')!.putImageData(img, 0, 0);
        ctx.save();
        ctx.scale(scale, scale);
        ctx.translate(-cx0, -cy0);
        ctx.globalCompositeOperation = built.length > 1 ? 'darken' : 'source-over';
        ctx.drawImage(tmp, b.p.x - minX, b.p.y - minY);
        ctx.restore();
        if (view === 'outline' || view === 'plan' || view === 'events') {
          ctx.save();
          ctx.translate((b.p.x - minX - cx0) * scale, (b.p.y - minY - cy0) * scale);
          if (view === 'plan' && b.dbg) drawPlan(ctx, b.p, b.dbg, b.src, scale);
          drawOutline(ctx, b.p, b.cut, b.src, scale);
          if (view === 'events' && b.dbg) for (const [k, v] of Object.entries(drawEvents(ctx, b.p, b.dbg, b.src, scale))) evCounts[k] = (evCounts[k] ?? 0) + v;
          ctx.restore();
        }
      }
      const cap = document.createElement('figcaption');
      cap.textContent = `${tool} skill ${skill}  cut ${cutMs.toFixed(0)}ms rast ${rastMs.toFixed(0)}ms  ${built[0].p.width}x${built[0].p.height} v${verts} s${built.reduce((a, b) => a + b.cut.slits.length, 0)}`;
      if (view === 'plan') cap.textContent += built.some((b) => b.dbg?.plan) ? `\n${KIND_NAME.map((n, i) => `${n}: ${KIND_COLOR[i]}`).join('  ')}` : '\n(no plan for this tool / build)';
      if (view === 'events') {
        const ev = Object.entries(evCounts).sort((a, b) => b[1] - a[1]);
        cap.textContent += ev.length ? '\n' + ev.map(([k, v]) => `${k} ${v}`).join('  ') : '\n(no events reported)';
        for (const [k] of ev) {
          const sw = document.createElement('span');
          sw.textContent = ` ${k} `;
          sw.style.background = eventColor(k);
          sw.style.color = '#000';
          sw.style.marginRight = '2px';
          cap.appendChild(sw);
        }
      }
      fig.appendChild(cv);
      fig.appendChild(cap);
      grid.appendChild(fig);
      stats.push({ tool, skill, cutMs, rastMs, w: built[0].p.width, h: built[0].p.height, verts });
      await new Promise((r) => setTimeout(r, 0));
    }
  window.__cutStats = stats;
  log(stats.map((s) => `${s.tool}@${s.skill}: cut ${s.cutMs.toFixed(1)} ms, raster ${s.rastMs.toFixed(1)} ms (${s.w}x${s.h}), ${s.verts} verts`).join('\n'));
  window.__harnessDone = true;
}

main().catch((e) => {
  const msg = e instanceof Error ? `${e.message}\n${e.stack}` : String(e);
  log('ERROR: ' + msg);
  window.__harnessError = msg;
  window.__harnessDone = true;
});
