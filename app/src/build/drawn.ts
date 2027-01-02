/**
 * A drawing layer: ink pieces per stroke, each stroke rendered once and kept, so a new stroke costs one stroke
 * however many are already there. A stroke drawn over pieces is parted along their outlines; each part is tied to
 * its piece (ink.on) and the renderer draws it with that piece.
 */
import { strokeOutline } from '../engine/layerGeometry';
import { layerMatrix } from '../engine/layerMatrix';
import { getPaperType } from '../model/papers';
import type { PaperTypeId, Project, TextLayer } from '../model/types';
import { hashSeed } from '../util/random';
import { SLICE_MS, yieldToMain } from '../util/stepRunner';
import { unpackStroke, type StoredStroke } from './drawing';
import { inkOffThread } from './inkClient';
import { intoWet, loose, onCrayonBelow, onPaintBelow, onRidges, onWax, onWaxBelow, overlapping, soaked, soakedBelow, split, waxResist } from './inkMix';
import { penDepth, soaking, soakingFine } from './marks/media';
import type { InkResult } from './inkRun';
import type { Bed } from './marks/bed';
import { bedOf } from './settle';
import type { BuiltPiece, SourceContext } from './types';
import { paperUnder } from './written';

/** A least-recently-used cache. */
function keeper<T>(size: number) {
  const map = new Map<string, T>();
  return {
    get(k: string): T | undefined {
      const v = map.get(k);
      if (v !== undefined) {
        map.delete(k);
        map.set(k, v);
      }
      return v;
    },
    set(k: string, v: T): void {
      map.set(k, v);
      for (const old of map.keys()) {
        if (map.size <= size) break;
        map.delete(old);
      }
    },
  };
}

/** Felt-tip strokes below one that are asked how wet the paper is: more would not change it. */
const MOST_WET = 12;
/** (`laid`: for which card and place, as build/settle.ts says it: of a copy of the card they are laid anew) */
const rendered = keeper<{ ink: InkResult; laid?: string }>(1000);
const built = keeper<BuiltPiece[]>(1500);

interface Base {
  stroke: StoredStroke;
  hash: number;
  ink: InkResult;
  laid?: string;
}

/** `bed`: the card, for a stroke with nothing else under it. */
async function base(stroke: StoredStroke, pxPerMm: number, paper: PaperTypeId, seed: number, bed: Bed, laid: string): Promise<Base> {
  const { on: _on, ...alone } = stroke;
  const hash = hashSeed(0, JSON.stringify(alone));
  const key = `${hash}:${paper}:${seed}:${pxPerMm.toFixed(3)}`;
  let made = rendered.get(key);
  if (!made) {
    const byItself = !!stroke.bite && !stroke.on?.length;
    rendered.set(key, (made = { ink: await inkOffThread({ stroke: alone, pxPerMm, paper, seed, ...(byItself ? { bed } : {}) }), ...(byItself ? { laid } : {}) }));
  }
  return { stroke, hash, ...made };
}

/** Where the part on the card can be clicked: along the line, not its whole box (which would cover the pieces). */
function cardOutline(stroke: StoredStroke, hosts: number[][][], pxPerMm: number): [number, number][][] {
  const st = unpackStroke(stroke);
  const hw = Math.max(1, st.widthMm / 2) * pxPerMm;
  // even-odd over one piece's rings (flat x, y lists)
  const onPiece = ([x, y]: [number, number]) =>
    hosts.some((rings) => {
      let inside = false;
      for (const r of rings)
        for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2)
          if (r[i + 1] > y !== r[j + 1] > y && x < ((r[j] - r[i]) * (y - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) inside = !inside;
      return inside;
    });
  const runs: [number, number][][] = [[]];
  const pts = st.points.map(([x, y]): [number, number] => [x * pxPerMm, y * pxPerMm]);
  pts.forEach((b, i) => {
    const a = pts[Math.max(0, i - 1)];
    // (a mouse line has long straight steps: walk them, or a piece between two points would be missed)
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / hw));
    for (let k = 1; k <= n; k++) {
      const p: [number, number] = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
      if (onPiece(p)) runs.push([]);
      else runs[runs.length - 1].push(p);
    }
  });
  return runs.filter((r) => r.length).map((r) => strokeOutline(r, hw, 4) as [number, number][]);
}

export async function buildDrawn(project: Project, layer: TextLayer, strokes: StoredStroke[], ctx: SourceContext, pxPerMm: number): Promise<BuiltPiece[]> {
  const paper = paperUnder(project, layer);
  const { bed, laid } = bedOf(project, layerMatrix(layer, ctx)), bases = await Promise.all(strokes.map((s) => base(s, pxPerMm, paper, layer.seed, bed, laid)));
  // (a large drawing is some hundred strokes: the page answers in between)
  let from = performance.now();
  const turn = async (): Promise<void> => {
    if (performance.now() - from < SLICE_MS) return;
    await yieldToMain();
    from = performance.now();
  };
  /** Each stroke as the strokes under it let it be; or its pieces, when they are made already. */
  const all: { version: string; had?: BuiltPiece[]; own?: InkResult | Promise<InkResult>; laid?: string }[] = [];
  for (const [i, { stroke, hash, ink, laid: first }] of bases.entries()) {
    await turn();
    // what lies under it and changes how it takes: wax repels felt-tip, dry paint only lets crayon on its ridges
    const under = stroke.t === 'felt' ? 'crayon' : stroke.t === 'crayon' ? 'poster' : null;
    const below = under ? bases.slice(0, i).filter((b) => b.stroke.t === under && overlapping(ink, b.ink)) : [];
    const wet = stroke.t === 'felt' ? bases.slice(0, i).filter((b) => b.stroke.t === 'felt' && overlapping(ink, b.ink)).slice(-MOST_WET) : [];
    const wax = stroke.t === 'crayon' && stroke.e ? bases.slice(0, i).filter((b) => b.stroke.t === 'crayon' && overlapping(ink, b.ink)).slice(-MOST_WET) : [];
    const paint = stroke.t === 'poster' && stroke.e ? bases.slice(0, i).filter((b) => b.stroke.t === 'poster' && b.stroke.e && overlapping(ink, b.ink)).slice(-MOST_WET) : [];
    const version = `draw:${layer.id}:${i}:${hash}:${hashSeed(0, JSON.stringify(stroke.on ?? []), ...below.map((b) => b.hash), ...wet.map((b) => b.hash), ...wax.map((b) => b.hash), ...paint.map((b) => b.hash))}:${paper}:${pxPerMm.toFixed(3)}`;
    const had = built.get(version);
    if (had) {
      all.push({ version, had });
      continue;
    }
    let own: InkResult | Promise<InkResult> = ink;
    const grip = ink.grip;
    if (grip && (below.length || wet.length || wax.length)) {
      // (a stroke with a bite: what its pen leaves is changed, then it is laid again)
      const now = loose({ ...ink, grip });
      for (const b of below) if (under === 'crayon') onWaxBelow(now, b.ink, pxPerMm); else onPaintBelow(now, b.ink, pxPerMm, b.stroke.e ? 0.65 : undefined);
      for (const b of wax) onCrayonBelow(now, b.ink, paper);
      const less = wet.length ? soakingFine(penDepth(unpackStroke(stroke).color)) : 0;
      for (const b of wet) soakedBelow(now, b.ink, less);
      own = stroke.on?.length ? now : inkOffThread({ lay: { grip: now.grip, x: ink.x, y: ink.y, width: ink.width, height: ink.height, box: ink.box }, bed });
    } else if (below.length || wet.length || wax.length || paint.length) {
      const now = (own = { ...ink, rgba: ink.rgba.slice(), map: ink.map.slice() });
      // (paint drawn from now on lies flat: crayon takes on it as on a matt surface, not only on ridges)
      for (const b of below) if (under === 'crayon') waxResist(now, b.ink, pxPerMm); else onRidges(now, b.ink, pxPerMm, b.stroke.e ? 0.65 : undefined);
      for (const b of wax) onWax(now, b.ink);
      intoWet(now, paint.map((b) => b.ink), pxPerMm);
      const less = wet.length ? (stroke.e ? soakingFine : soaking)(penDepth(unpackStroke(stroke).color)) : 0;
      for (const b of wet) soaked(now, b.ink, less);
    }
    all.push({ version, own, laid: own === ink ? first : stroke.on?.length ? undefined : laid });
  }
  const out: BuiltPiece[][] = [];
  for (const [i, { version, had, own, laid }] of all.entries()) {
    if (had) {
      out.push(had);
      continue;
    }
    const { stroke } = bases[i], ink = await own!;
    await turn();
    const on = stroke.on ?? [];
    const hosts = on.map((h) => h.r.map((r) => r.map((v) => (v / 10) * pxPerMm)));
    const parts = split(ink, hosts);
    const picked = cardOutline(stroke, hosts, pxPerMm);
    const pieces = parts.flatMap((p, k): BuiltPiece[] => {
      if (!p) return [];
      const host = k ? on[k - 1] : null;
      const { width, height } = p;
      return [{
        key: `ink${i}.${k}`,
        x: p.x,
        y: p.y,
        width,
        height,
        pad: 0,
        albedo: { width, height, data: p.rgba },
        fields: new Float32Array(width * height * 4),
        glue: null,
        look: ctx.look,
        paper: getPaperType(paper),
        elevationMm: 0,
        // (a part on a piece is picked through that piece)
        rings: host ? [] : picked,
        seed: stroke.s,
        // (the same stroke laid somewhere else is another picture)
        version: `${version}:${k}${laid ? `:${hashSeed(0, laid)}` : ''}`,
        ink: { multiply: p.multiply, map: p.map, dry: p.dry, ...(p.dent ? { dent: true } : {}), ...(host ? { on: { id: host.id, m: host.m } } : {}), ...(p.grip ? { grip: p.grip, over: on, ...(laid ? { laid } : {}) } : {}) },
      }];
    });
    built.set(version, pieces);
    out.push(pieces);
  }
  return out.flat();
}
