/**
 * EXPERIMENT (music box card). The whole table as one Gluesday card: punched strip under the card, pieces on it, a comb
 * with 15 loose teeth, a crank. Everything is real paper pieces; moving them only changes transforms.
 */
import { putAsset } from '../assets/assetStore';
import { captureFor, withCapture } from '../model/capture';
import { createImageLayer, createProject, createShapeLayer, createTextLayer } from '../model/factory';
import type { Layer, PaperTypeId, Project, ShapeKind } from '../model/types';
import { setSeededRandom } from '../util/random';
import { rng, type CardPiece, type Hole, type Material } from './tune';

export const W_MM = 254, H_MM = 143;
const PX = 300 / 25.4;
/** Where the teeth meet the strip. */
export const PLUCK_X = 146;
export const EIGHTH_MM = 7;
export const rowY = (row: number): number => 116 - row * 4;
export const CRANK = { x: 166, y: 29, arm: 17 };
/** Where the card is read: left to right, top is high. */
export const BOX = { x0: 30, x1: 102, y0: 16, y1: 112 };

type Pt = [number, number];
const ellipse = (x: number, y: number, rx: number, ry = rx, n = 40): Pt[] =>
  Array.from({ length: n }, (_, i): Pt => [x + rx * Math.cos((i / n) * 2 * Math.PI), y + ry * Math.sin((i / n) * 2 * Math.PI)]);
const star = (x: number, y: number, r: number): Pt[] =>
  Array.from({ length: 10 }, (_, i): Pt => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * 0.45 : r;
    return [x + q * Math.cos(a), y + q * Math.sin(a)];
  });

interface Art extends CardPiece {
  paper: PaperTypeId;
  /** Trim that makes no notes. */
  mute?: boolean;
}

const art = (id: string, ring: Pt[], color: string, paper: PaperTypeId = 'construction', material: Material = 'card', mute = false): Art => ({ id, ring, color, paper, material, mute });

/** A snowman on the left, a tree on the right. Listed bottom to top. */
export const PIECES: Art[] = [
  art('ground', [[27, 120], [44, 113], [66, 117], [86, 112], [105, 118], [106, 133], [27, 133]], '#eef0ee', 'cardstock', 'card', true),
  art('belly', ellipse(46, 100, 16), '#f6f4ee', 'cardstock', 'kraft'),
  art('chest', ellipse(46, 76, 12), '#f6f4ee', 'cardstock', 'kraft'),
  art('head', ellipse(46, 58, 9), '#f6f4ee', 'cardstock', 'kraft'),
  art('hat', [[39, 51], [40, 49], [41, 38], [52, 38], [53, 49], [54, 51]], '#25232a', 'construction', 'card'),
  art('nose', [[47, 57], [58, 60], [47, 61]], '#e2742c', 'construction', 'card', true),
  art('trunk', [[79, 104], [87, 104], [87, 116], [79, 116]], '#7a4b2b', 'kraft', 'kraft', true),
  art('tree', [[83, 30], [91, 50], [87, 50], [97, 74], [91, 74], [103, 106], [63, 106], [75, 74], [69, 74], [79, 50], [75, 50]], '#23744a', 'construction', 'card'),
  art('star', star(83, 27, 9), '#e8b530', 'foil', 'foil'),
  art('flake1', star(31, 25, 5), '#f6f4ee', 'tissue', 'tissue'),
  art('flake2', star(63, 40, 4), '#f6f4ee', 'tissue', 'tissue'),
  art('bauble1', ellipse(81, 69, 4), '#c8283a', 'foil', 'foil', true),
  art('bauble2', ellipse(90, 92, 4.5), '#e8b530', 'foil', 'foil', true),
];
export const SINGERS: CardPiece[] = PIECES.filter((p) => !p.mute);

let pictures = 0;
async function picture(c: OffscreenCanvas, name: string): Promise<{ id: string; meta: Awaited<ReturnType<typeof putAsset>> }> {
  // an id of its own: the table's seeded ids would otherwise give two strips the same picture cache
  const meta = await putAsset(await c.convertToBlob({ type: 'image/png' }), 'source', name, {}, `a_musicbox_${++pictures}`);
  return { id: meta.id, meta };
}

/** A cut-out of any outline (with holes) as an image piece, `ppm` picture pixels per mm. */
async function cutOut(
  p: Project, name: string, box: { x: number; y: number; w: number; h: number }, ppm: number,
  paint: (g: OffscreenCanvasRenderingContext2D) => void, shape: (g: OffscreenCanvasRenderingContext2D) => void,
): Promise<Layer> {
  const make = (draw: (g: OffscreenCanvasRenderingContext2D) => void): OffscreenCanvas => {
    const c = new OffscreenCanvas(Math.round(box.w * ppm), Math.round(box.h * ppm));
    const g = c.getContext('2d')!;
    g.scale(ppm, ppm);
    g.translate(-box.x, -box.y);
    draw(g);
    return c;
  };
  const img = await picture(make(paint), `${name}.png`);
  const mask = await picture(make((g) => {
    g.fillStyle = '#000';
    g.fillRect(box.x, box.y, box.w, box.h);
    g.fillStyle = '#fff';
    shape(g);
  }), `${name}-mask.png`);
  p.assets[img.id] = img.meta;
  p.assets[mask.id] = { ...mask.meta, kind: 'mask' };
  const w = Math.round(box.w * ppm), h = Math.round(box.h * ppm);
  const l = createImageLayer(p, { sourceAssetId: img.id, maskAssetId: mask.id, crop: { x: 0, y: 0, w, h }, name });
  l.sourceScale = PX / ppm;
  l.transform = { x: (box.x + box.w / 2) * PX, y: (box.y + box.h / 2) * PX, rotation: 0, scale: 1, flipX: false };
  return l;
}

const trace = (g: OffscreenCanvasRenderingContext2D, ring: Pt[]): void => {
  g.beginPath();
  ring.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
};

/** The strip: printed lines like a bought one, holes punched through (ragged ones by young hands). */
function strip(p: Project, holes: readonly Hole[], length: number): Promise<Layer> {
  const x0 = -20, box = { x: x0, y: 54, w: length - x0, h: 68 };
  // hole.t = 0 lies at the pluck line when the strip has not been pulled yet
  const hx = (t: number): number => PLUCK_X + t * EIGHTH_MM;
  return cutOut(p, 'strip', box, Math.min(6, 3200 / box.w), (g) => {
    g.fillStyle = '#f1e7cb';
    g.fillRect(box.x, box.y, box.w, box.h);
    g.strokeStyle = 'rgba(90,70,60,0.55)';
    g.lineWidth = 0.28;
    for (let r = 0; r < 15; r++) {
      g.beginPath();
      g.moveTo(box.x, rowY(r));
      g.lineTo(box.x + box.w, rowY(r));
      g.stroke();
    }
    g.strokeStyle = 'rgba(160,50,50,0.5)';
    g.lineWidth = 0.4;
    for (let t = 0; hx(t) < length; t += 8) {
      g.beginPath();
      g.moveTo(hx(t) - 3.5, rowY(14));
      g.lineTo(hx(t) - 3.5, rowY(0));
      g.stroke();
    }
    // the punch crushes a ring of fibres round each hole
    g.strokeStyle = 'rgba(95,70,45,0.6)';
    g.lineWidth = 0.55;
    for (const h of holes) {
      g.beginPath();
      g.arc(hx(h.t), rowY(h.row), 2 * h.r, 0, 7);
      g.stroke();
    }
  }, (g) => {
    g.fillRect(box.x, box.y, box.w, box.h);
    g.fillStyle = '#000';
    const r = rng(5);
    for (const h of holes) {
      const n = 26;
      trace(g, Array.from({ length: n }, (_, i): Pt => {
        const a = (i / n) * 2 * Math.PI, q = 1.75 * h.r * (1 + (r() - 0.5) * h.ragged * 0.6);
        return [hx(h.t) + q * Math.cos(a), rowY(h.row) + q * Math.sin(a)];
      }));
      g.fill();
    }
  });
}

export interface Table {
  project: Project;
  strip: Layer;
  teeth: Layer[];
  gear: Layer;
  arm: Layer;
  knob: Layer;
  pieces: Map<string, Layer>;
}

export async function buildTable(holes: readonly Hole[], skill: number, label: string): Promise<Table> {
  setSeededRandom(12);
  const p = createProject({ styleId: 'diorama', sizeMm: { w: W_MM, h: H_MM } });
  p.background = { ...p.background, color: '#27414a', imageAssetId: null, paper: { ...p.background.paper, type: 'construction', tint: null, printMode: 'none' } };
  p.finish = withCapture({ ...p.finish, showSurface: false, handling: 0.2 }, captureFor('clean', { clean: { vignette: 0.25, grain: 0.04 }, whiteBalance: 'mood' }));

  /** Loose parts (they move) are cut cleanly; only what a child makes follows the skill. */
  const add = (l: Layer, o: { paper?: PaperTypeId; cut?: number; glue?: boolean; lift?: number; tool?: 'scissors' | 'knife' }): Layer => {
    l.look = {
      cut: { tool: o.tool ?? 'knife', skill: o.cut ?? 0.85, marginMm: 0 },
      paper: { type: o.paper ?? 'cardstock', tint: null, printMode: o.paper === 'foil' ? 'none' : l.kind === 'image' ? 'inkjet' : 'none' },
      glue: { type: o.glue ? 'glue-stick' : 'none' },
    } as Layer['look'];
    l.elevationMm = o.lift ?? 0.3;
    l.transform.rotation = l.kind === 'image' ? 0 : l.transform.rotation;
    p.layers.push(l);
    return l;
  };
  /** A coloured shape at mm coordinates. */
  const shape = (kind: ShapeKind, color: string, cx: number, cy: number, w: number, h: number, ring?: Pt[]): Layer => {
    const l = createShapeLayer(p, kind, color);
    l.width = w * PX;
    l.height = h * PX;
    l.transform = { x: cx * PX, y: cy * PX, rotation: 0, scale: 1, flipX: false };
    if (ring) l.points = ring.map(([x, y]) => [(x - cx) * PX, (y - cy) * PX]);
    return l;
  };
  const poly = (color: string, ring: Pt[]): Layer => {
    const xs = ring.map((q) => q[0]), ys = ring.map((q) => q[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    return shape('polygon', color, cx, cy, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), ring);
  };

  const last = holes.reduce((m, h) => Math.max(m, h.t), 0);
  const stripLayer = add(await strip(p, holes, W_MM + (last + 8) * EIGHTH_MM), { cut: 1, lift: 0.2, paper: 'printer' });
  add(shape('rect', '#a8242f', 79, 72, 110, 130), { paper: 'construction', cut: Math.max(0.3, skill), tool: 'scissors', lift: 1.6 });
  const pieces = new Map<string, Layer>();
  for (const a of PIECES) {
    pieces.set(a.id, add(poly(a.color, a.ring), { paper: a.paper, cut: skill, tool: 'scissors', glue: true, lift: a.mute ? 0.5 : 0.7 }));
  }
  // the comb: a brass plate glued to the card's edge, fifteen teeth reaching over the strip, the low ones longest
  const root = (row: number): number => PLUCK_X - 26 + row * 0.95;
  add(poly('#8d6b2c', [[109, 56], [root(14) + 2, 56], [root(0) + 1, 119], [109, 119]]), { paper: 'foil', lift: 2.4 });
  for (const y of [63, 112]) add(shape('circle', '#d7d9dc', 114, y, 5, 5), { paper: 'foil', lift: 3 });
  const teeth = Array.from({ length: 15 }, (_, row) => {
    const a = root(row) - 1, y = rowY(row);
    return add(poly('#d9b25a', [[a, y - 1.55], [PLUCK_X - 1.5, y - 1], [PLUCK_X + 0.5, y], [PLUCK_X - 1.5, y + 1], [a, y + 1.55]]), { paper: 'foil', lift: 2.6 });
  });
  // the crank: a cardboard cog, an arm and a red knob on a split pin
  const cog: Pt[] = Array.from({ length: 48 }, (_, i): Pt => {
    const a = (i / 48) * 2 * Math.PI, r = i % 4 < 2 ? 17 : 14.5;
    return [CRANK.x + r * Math.cos(a), CRANK.y + r * Math.sin(a)];
  });
  const gear = add(poly('#b98c58', cog), { paper: 'kraft', lift: 1.2 });
  const arm = add(shape('rect', '#e9dfc6', CRANK.x + CRANK.arm / 2, CRANK.y, CRANK.arm + 6, 5.5), { paper: 'cardstock', lift: 3 });
  add(shape('circle', '#d7ae52', CRANK.x, CRANK.y, 6, 6), { paper: 'foil', lift: 4 });
  const knob = add(shape('circle', '#c8283a', CRANK.x + CRANK.arm, CRANK.y, 9, 9), { paper: 'cardstock', lift: 6 });

  if (label) {
    const t = createTextLayer(p, label);
    t.sizeMm = 9;
    t.transform = { ...t.transform, x: 218 * PX, y: 30 * PX, rotation: -0.03 };
    t.palette = ['#f3ead2'];
    t.backing = 'none';
    t.look = { cut: { skill: Math.max(0.15, skill) } } as Layer['look'];
    p.layers.push(t);
  }
  setSeededRandom(null as never);
  return { project: p, strip: stripLayer, teeth, gear, arm, knob, pieces };
}

export interface Motion {
  /** Eighth notes pulled through. */
  s: number;
  /** Row -> seconds since it was plucked; piece id -> the same. */
  teeth: Map<number, number>;
  pieces: Map<string, number>;
}

/** The table at one moment (a fresh project; the pieces' builds are reused). */
export function pose(t: Table, m: Motion): Project {
  const moved = new Map<string, Layer>();
  const set = (l: Layer, x: number, y: number, rotation: number, lift = l.elevationMm): void => {
    moved.set(l.id, { ...l, elevationMm: lift, transform: { ...l.transform, x, y, rotation } });
  };
  const s = t.strip.transform;
  set(t.strip, s.x - m.s * EIGHTH_MM * PX, s.y, 0);
  const a = (m.s / 6) * 2 * Math.PI;
  set(t.gear, t.gear.transform.x, t.gear.transform.y, a * 0.5);
  set(t.arm, (CRANK.x + (Math.cos(a) * CRANK.arm) / 2) * PX, (CRANK.y + (Math.sin(a) * CRANK.arm) / 2) * PX, a);
  set(t.knob, (CRANK.x + Math.cos(a) * CRANK.arm) * PX, (CRANK.y + Math.sin(a) * CRANK.arm) * PX, a);
  for (const [row, age] of m.teeth) {
    if (age > 0.22) continue;
    const l = t.teeth[row], k = Math.exp(-age / 0.07);
    set(l, l.transform.x, l.transform.y + Math.cos(age * 2 * Math.PI * 11.3) * 1.3 * k * PX, 0, l.elevationMm + 2 * k);
  }
  for (const [id, age] of m.pieces) {
    const l = t.pieces.get(id);
    if (!l || age > 0.35) continue;
    const k = Math.exp(-age / 0.11);
    set(l, l.transform.x, l.transform.y - 1.6 * k * PX, l.transform.rotation + Math.sin(age * 34) * 0.07 * k, l.elevationMm + 3.5 * k);
  }
  return { ...t.project, layers: t.project.layers.map((l) => moved.get(l.id) ?? l) };
}
