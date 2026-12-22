/**
 * EXPERIMENT (pop-up): from a flat card to paper parts. The card is built as the app builds it; each piece is then lifted off
 * it (flat paper: x from its middle, y from its foot, z above the page) and handed to the solver.
 */
import type { Engine } from '../../engine/Engine';
import { getPaperType } from '../../model/papers';
import type { Project } from '../../model/types';
import type { RenderInput, LightInfo } from '../../render/contracts';
import { SceneBuilder, type Scene3D, type Sheet3D } from '../../three/scene3d';
import { cardBow } from '../../three/scene3d/build';
import { mapped, strip, turned, type P2 } from './mesh';
import type { Rect } from './solver';

export interface Card {
  input: RenderInput;
  full: Scene3D;
  project: Project;
  W: number;
  H: number;
  t: number;
  bow: (x: number, y: number) => number;
  light: LightInfo;
  /** The sheets of one layer built alone on the card, in card coordinates, z above the card's face. */
  alone: (layerId: string) => Sheet3D[];
}

/** Flat paper with its own middle and foot. */
export interface Art {
  id: string;
  sheets: Sheet3D[];
  /** Card x of the middle, card y (world, negative) of the foot, mm. */
  cx: number;
  foot: number;
  w: number;
  h: number;
}

export async function buildCard(engine: Engine, project: Project): Promise<Card> {
  engine.setProject(project);
  await engine.exportPng(0.25);
  const input = engine.renderInput(project);
  const mm = project.canvas.dpi / 25.4;
  const W = project.canvas.widthPx / mm, H = project.canvas.heightPx / mm;
  const paper = getPaperType(project.background.paper.type);
  const t = project.background.paper.thicknessMm ?? paper.thicknessMm;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { light } = (engine as any).renderer.sceneLight(input, t) as { light: LightInfo };
  const bow = cardBow(project.id, W, H, paper.stiffness);
  const flat = (s: Sheet3D): Sheet3D => ({ ...s, mesh: mapped(s.mesh, (x, y, z) => [x, y, Math.max(0.02, z - t - bow(x, y))], (x, y, z) => [x, y, z]) });
  const full = new SceneBuilder().build(input, { light });
  return {
    input, full: { ...full, sheets: [full.sheets[0], ...full.sheets.slice(1).map(flat)] }, project, W, H, t, bow, light,
    alone: (id) => new SceneBuilder().build({ ...input, layers: input.layers.filter((l) => l.layer.id === id) }, { light }).sheets.slice(1).filter((s) => !s.material.decal).map(flat),
  };
}

export function bounds(sheets: readonly Sheet3D[]): { x0: number; x1: number; y0: number; y1: number } {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const s of sheets) {
    const p = s.mesh.position;
    for (let i = 0; i < p.length; i += 3) {
      x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]);
      y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]);
    }
  }
  return { x0, x1, y0, y1 };
}

export const move = (s: Sheet3D, dx: number, dy: number, a = 0, px = 0, py = 0, k = 1, dz = 0): Sheet3D => ({ ...s, mesh: turned(s.mesh, a, px, py, dx, dy, k, dz) });

/** Sheets in card coordinates -> flat paper about its own middle and foot. */
export function artOf(id: string, sheets: Sheet3D[], W: number): Art {
  const b = bounds(sheets);
  let cx = (b.x0 + b.x1) / 2;
  const w = b.x1 - b.x0;
  cx = Math.max(w / 2 + 2, Math.min(W - w / 2 - 2, cx));
  const mid = (b.x0 + b.x1) / 2;
  return { id, sheets: sheets.map((s) => move(s, -mid, -b.y0)), cx, foot: b.y0, w, h: b.y1 - b.y0 };
}

/** The silhouette as rows of rectangles (2 mm), from the front faces. */
export function silhouette(sheets: readonly Sheet3D[]): Rect[] {
  const b = bounds(sheets);
  const nx = Math.ceil(b.x1 - b.x0) + 1, ny = Math.ceil((b.y1 - b.y0) / 2) + 1;
  const on = new Uint8Array(nx * ny);
  for (const s of sheets) {
    const { position: p, index, groups } = s.mesh;
    const g = groups[0];
    for (let t = g.start; t < g.start + g.count; t += 3) {
      const [a, c, d] = [0, 1, 2].map((k) => [p[3 * index[t + k]], p[3 * index[t + k] + 1]]);
      const lo = Math.max(0, Math.floor((Math.min(a[1], c[1], d[1]) - b.y0) / 2)), hi = Math.min(ny - 1, Math.floor((Math.max(a[1], c[1], d[1]) - b.y0) / 2));
      for (let j = lo; j <= hi; j++) {
        const y = Math.min(b.y1 - 0.05, b.y0 + 2 * j + 1);
        const xs: number[] = [];
        for (const [u, v] of [[a, c], [c, d], [d, a]]) if (u[1] > y !== v[1] > y) xs.push(u[0] + ((v[0] - u[0]) * (y - u[1])) / (v[1] - u[1]));
        if (xs.length < 2) continue;
        for (let i = Math.round(Math.min(...xs) - b.x0); i <= Math.round(Math.max(...xs) - b.x0); i++) if (i >= 0 && i < nx) on[j * nx + i] = 1;
      }
    }
  }
  const out: Rect[] = [];
  for (let j = 0; j < ny; j++) {
    let from = -1;
    for (let i = 0; i <= nx; i++) {
      const s = i < nx && on[j * nx + i];
      if (s && from < 0) from = i;
      if (!s && from >= 0) {
        out.push({ x0: b.x0 + from - 0.5, x1: b.x0 + i - 0.5, v0: 2 * j, v1: Math.min(2 * j + 2, b.y1 - b.y0) });
        from = -1;
      }
    }
  }
  return out;
}

/** A plain piece of the card's stock (or of another colour) as a sheet of its own. */
export function cardPiece(card: Card, id: string, mesh: Sheet3D['mesh'], color?: [number, number, number]): Sheet3D {
  const base = card.full.sheets[0];
  return {
    ...base, id, mesh, meshVersion: id, materialVersion: `${base.materialVersion}|${color?.join(',') ?? ''}`,
    material: color ? { ...base.material, faceColor: color, coreColor: color, backColor: color, picture: null } : base.material,
  };
}

export const ARCH = { w: 120, leg: 14, spring: 95, rise: 38, inner: 18 };

/** The greeting's arch: a band of coloured card on two legs, the card's own letters glued along it. About x = 0, foot y = 0. */
export function archSheets(card: Card, letters: Sheet3D[], color: [number, number, number]): Sheet3D[] {
  const { w, leg, spring, rise, inner } = ARCH;
  const rx = w / 2, ri = rx - leg;
  const N = 48;
  const out: P2[] = [[-rx, 0]], ins: P2[] = [[-ri, 0]];
  for (let i = 0; i <= N; i++) {
    const a = Math.PI * (1 - i / N);
    out.push([rx * Math.cos(a), spring + rise * Math.sin(a)]);
    ins.push([ri * Math.cos(a), spring + inner * Math.sin(a)]);
  }
  out.push([rx, 0]);
  ins.push([ri, 0]);
  const band = cardPiece(card, 'arch-band', strip(out, ins, 0.02, card.t, (x, y) => [(x + rx) / w, 1 - y / (spring + rise)]), color);
  // the letters, in reading order, laid along the middle of the band
  const boxes = letters.map((s) => ({ s, b: bounds([s]) })).sort((a, b) => a.b.x0 - b.b.x0);
  if (!boxes.length) return [band];
  const x0 = boxes[0].b.x0, x1 = Math.max(...boxes.map((q) => q.b.x1));
  const mx = rx - leg / 2, my = (rise + inner) / 2;
  const curve: { x: number; y: number; s: number; a: number }[] = [];
  let s = 0, px = -mx, py = spring;
  for (let i = 0; i <= 200; i++) {
    const g = Math.PI * (1 - i / 200);
    const x = mx * Math.cos(g), y = spring + my * Math.sin(g);
    s += Math.hypot(x - px, y - py);
    curve.push({ x, y, s, a: Math.atan2(my * Math.cos(g) * 1, mx * Math.sin(g)) });
    px = x; py = y;
  }
  const k = Math.min(1.05, (s * 0.86) / (x1 - x0));
  const base = boxes.reduce((n, q) => n + q.b.y0, 0) / boxes.length;
  const tall = Math.max(...boxes.map((q) => q.b.y1 - q.b.y0));
  const placed = boxes.map(({ s: sheet, b }, i) => {
    const bx = (b.x0 + b.x1) / 2;
    const at = s / 2 + (bx - (x0 + x1) / 2) * k;
    const c = curve.find((q) => q.s >= at) ?? curve[curve.length - 1];
    const off = (b.y0 - base - tall / 2) * k;
    const nx = -Math.sin(c.a), ny = Math.cos(c.a);
    return { ...move(sheet, c.x + nx * off - bx, c.y + ny * off - b.y0, c.a, bx, b.y0, k, card.t + 0.03 * i), id: sheet.id };
  });
  return [band, ...placed];
}
