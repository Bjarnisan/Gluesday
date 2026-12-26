/**
 * Where wet brush paint lies, for the waves it leaves in thin paper (PAP-NEW-1: spill/paintRelief.ts makes them).
 * Only paint drawn from now on (poster strokes with edge 3, build/marks/media.ts paintFlat): felt pen and crayon do not wet
 * a sheet enough, and older strokes keep their look. How much the sheet waves goes by the paper under the paint (thin paper that
 * cockles, hardly card) and by the hand that painted (next to nothing at God-like).
 */
import { resolveLook } from '../model/look';
import { getPaperType } from '../model/papers';
import { getStyle } from '../model/styles';
import { groupIndex } from '../model/groups';
import { pxPerMm } from '../model/units';
import { layerScaleXY } from '../engine/layerGeometry';
import { unpackStroke } from '../build/drawing';
import type { ID, Layer, Project } from '../model/types';

/** One painted line, as points on the card (canvas px), its half width (canvas px) and how much the sheet under each point waves. */
export interface Wetting {
  pts: [number, number, number][];
  half: number;
  /** The layer the paint lies on; absent = the card itself. */
  on?: ID;
  /** The way that sheet's fibres run on the card, radians from the card's x axis. */
  grain: number;
  /** That sheet's outline on the card (canvas px, flat x, y); absent = the card. */
  rings?: number[][];
}

/** Which way the fibres of a sheet run on the card: along its long side (a set grain angle goes first), turned as it is turned. */
function grainOn(p: Project, l: Layer | undefined): number {
  if (!l) return p.canvas.heightPx > p.canvas.widthPx ? Math.PI / 2 : 0;
  const size = l as { width?: number; height?: number };
  return (l.grainAngle ?? ((size.height ?? 0) > (size.width ?? 0) ? Math.PI / 2 : 0)) + l.transform.rotation;
}

/** Below this the waves are not made at all (card, God-like): nothing to see, and nothing to pay for. */
const NONE = 0.06;

/** How much this sheet waves under wet paint: plain copy paper 1, thick card about 0.03. */
export function sheetTakes(type: string, thicknessMm: number | undefined): number {
  const p = getPaperType(type as never);
  return Math.min(1, (p.cockle / 0.85) * Math.min(1, 0.1 / (thicknessMm ?? p.thicknessMm)) ** 1.5);
}

/** The five levels: how wet the hand leaves the sheet. A clumsy hand floods it, God-like has no mistake to show. */
export function handFloods(skill: number): number {
  const at = [1.3, 1.15, 1, 0.55, 0.04], x = Math.min(1, Math.max(0, skill)) * 4, i = Math.min(3, Math.floor(x));
  return at[i] + (at[i + 1] - at[i]) * (x - i);
}

type Way = (x: number, y: number) => [number, number];
/** A layer's own coordinates -> canvas px. */
function ontoCard(l: Layer): Way {
  const t = l.transform;
  const [sx, sy] = layerScaleXY(t);
  const c = Math.cos(t.rotation), s = Math.sin(t.rotation), fx = t.flipX ? -sx : sx;
  return (x, y) => [t.x + c * fx * x - s * sy * y, t.y + s * fx * x + c * sy * y];
}

const inside = (rings: number[][], x: number, y: number): boolean => {
  let in_ = false;
  for (const r of rings)
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2)
      if (r[i + 1] > y !== r[j + 1] > y && x < ((r[j] - r[i]) * (y - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) in_ = !in_;
  return in_;
};

const paints = (l: Layer): boolean =>
  (l.kind === 'text' && !!l.written?.strokes?.some((s) => s.t === 'poster' && s.e === 3)) || !!l.look.paper?.marks?.strokes.some((s) => s.tool === 'poster' && s.edge === 3);

/** Whether anything on the card was painted so that its sheet may wave (cheap: asked before anything is worked out). */
export const hasWetPaint = (p: Project): boolean => p.layers.some(paints);

/** What the waves of the paint depend on (the cache of spill/paintRelief.ts): the painted layers and what their paint lies on. */
export function paintKey(p: Project): unknown[] {
  if (!hasWetPaint(p)) return [];
  const painted = p.layers.filter(paints);
  const hosts = new Set(painted.flatMap((l) => (l.kind === 'text' ? (l.written?.strokes ?? []) : []).flatMap((s) => (s.on ?? []).map((h) => h.id))));
  const groups = groupIndex(p);
  return [p.background.paper, p.styleId, p.pieceDefaults, p.easedAs, ...p.layers.filter((l) => hosts.has(l.id) || painted.includes(l)).flatMap((l) => [l, groups.visible(l)])];
}

export function wettings(p: Project): Wetting[] {
  if (!hasWetPaint(p)) return [];
  const k = pxPerMm(p.canvas.dpi), style = getStyle(p.styleId), groups = groupIndex(p);
  const byId = new Map(p.layers.map((l) => [l.id, l]));
  const takes = new Map<ID, number>();
  const card = sheetTakes(p.background.paper.type, p.background.paper.thicknessMm);
  const takesOn = (l: Layer): number => {
    let v = takes.get(l.id);
    if (v === undefined) {
      const paper = resolveLook(p, l, style).paper;
      takes.set(l.id, (v = sheetTakes(paper.type, paper.thicknessMm)));
    }
    return v;
  };
  const out: Wetting[] = [];
  /** points: [x, y] in mm of the layer's own frame */
  const line = (points: number[][], widthMm: number, skill: number, layer: Layer, hosts: { layer: Layer; m: number[]; rings: number[][] }[], own: boolean): void => {
    const flood = handFloods(skill), here = ontoCard(layer), ons = hosts.map((h) => ontoCard(h.layer));
    const half = (widthMm / 2) * k * layerScaleXY(layer.transform)[0];
    // (a long straight step of a mouse line is walked: the paint lies all along it)
    const step = Math.max(1, widthMm / 2);
    let run: Wetting | undefined;
    const outline = (i: number): number[][] => hosts[i].rings.map((r) => Array.from({ length: r.length / 2 }, (_, j) => here(r[2 * j] * k, r[2 * j + 1] * k)).flat());
    const ownOutline = (): number[][] => {
      const size = layer as { width?: number; height?: number };
      const w = (size.width ?? p.canvas.widthPx) / 2, h = (size.height ?? p.canvas.heightPx) / 2;
      return [[here(-w, -h), here(w, -h), here(w, h), here(-w, h)].flat()];
    };
    const put = (mx: number, my: number): void => {
      const i = hosts.findIndex((h) => inside(h.rings, mx, my));
      const lx = mx * k, ly = my * k;
      let at: [number, number], amount: number, on: ID | undefined;
      if (i >= 0) {
        const m = hosts[i].m;
        at = ons[i](m[0] * lx + m[3] * ly + m[6], m[1] * lx + m[4] * ly + m[7]);
        amount = takesOn(hosts[i].layer);
        on = hosts[i].layer.id;
      } else {
        at = here(lx, ly);
        amount = own ? takesOn(layer) : card;
        on = own ? layer.id : undefined;
      }
      amount *= flood;
      if (amount < NONE) return void (run = undefined);
      if (!run || run.on !== on)
        out.push((run = { pts: [], half, on, grain: grainOn(p, on === undefined ? undefined : byId.get(on)), rings: i >= 0 ? outline(i) : own ? ownOutline() : undefined }));
      run.pts.push([at[0], at[1], amount]);
    };
    points.forEach(([x, y], n) => {
      const [a, b] = points[Math.max(0, n - 1)];
      const parts = Math.max(1, Math.ceil(Math.hypot(x - a, y - b) / step));
      for (let q = n ? 1 : parts; q <= parts; q++) put(a + ((x - a) * q) / parts, b + ((y - b) * q) / parts);
    });
  };
  for (const l of p.layers) {
    if (!paints(l) || !groups.visible(l)) continue;
    if (l.kind === 'text' && l.written?.strokes)
      for (const s of l.written.strokes) {
        if (s.t !== 'poster' || s.e !== 3) continue;
        const u = unpackStroke(s);
        const hosts = (s.on ?? []).flatMap((h) => {
          const host = byId.get(h.id);
          return host && groups.visible(host) ? [{ layer: host, m: h.m, rings: h.r.map((r) => r.map((v) => v / 10)) }] : [];
        });
        line(u.points, u.widthMm, s.k / 100, l, hosts, false);
      }
    for (const m of l.look.paper?.marks?.strokes ?? []) if (m.tool === 'poster' && m.edge === 3) line(m.points, m.widthMm, m.skill ?? 0.5, l, [], true);
  }
  return out;
}
