/**
 * About 3000 pieces to cut, always the same ones, for tests/samecut/samecut.mjs (is every bit what it was?) and tests/samecut/inworker.mjs
 * (how long does it take?). Each is cut, painted into its picture and fields, given worn corners and the map of its shadow:
 *   crowd    shapes, letters, hands, slivers from 5 mm to 40 cm, any tool, level, roughness, margin, and the marks of older cards
 *   shapes   every shape of the shape tool by every tool, as the program makes them, new and from older cards
 *   letters  every font
 *   photos   subjects with a soft, lumpy, fringed edge and a gap in them
 *   cards    the outline of the card: every shape, tool and level, single and folded; torn cards and their edge fields
 *   later    a burn and a torn-off part put on a finished piece
 */
import { cutPiece } from '../../src/cut';
import { cardOutline } from '../../src/cut/cardOutline';
import { tearCard } from '../../src/cut/cardTear';
import { crowd, pick } from '../../src/cut/__tests__/crowd';
import { lookFor, MM, TOOLS } from '../../src/cut/__tests__/fixtures';
import { ensureFontLoader } from '../../src/cut/__tests__/gateFixtures';
import { letteringSources } from '../../src/fonts/lettering';
import { FONTS } from '../../src/fonts/registry';
import { shapeSources } from '../../src/build/shapes';
import { cardEdgeField } from '../../src/build/cardEdgeField';
import { rasterizePiece } from '../../src/build/rasterize';
import { wornParts } from '../../src/build/cornerPiece';
import { keptPieces } from '../../src/build/keptPiece';
import { burnPieces } from '../../src/build/burnPiece';
import { packMap, shadowSize } from '../../src/render/shadowMap';
import { createProject, createShapeLayer, createTextLayer } from '../../src/model/factory';
import { CARD_SHAPE_KINDS, CARD_SHAPE_VERSION } from '../../src/model/cardShapes';
import { emptyGrid, encodeBurn } from '../../src/model/burn';
import { resolveLook } from '../../src/model/look';
import { foldCard } from '../../src/model/pages';
import { getStyle } from '../../src/model/styles';
import { setSeededRandom, hashSeed, Rng } from '../../src/util/random';
import { SHAPE_TOOL_KINDS } from '../../src/ui/panels/shapeIcons';

/* eslint-disable @typescript-eslint/no-explicit-any */
const SK = [0, 0.25, 0.5, 0.75, 1];
interface Job { id: string; group: string; run: () => unknown }

/** A subject as a mask with a soft edge: a lumpy outline with hair-like fringes, limbs and a gap, `mm` tall. */
function photoMask(seed: number, mm: number, ppm = MM): { width: number; height: number; data: Uint8Array } {
  const S = Math.round(mm * ppm), pad = Math.round(S * 0.12), W = S + 2 * pad, d = new Uint8Array(W * W), r = new Rng(seed);
  const waves = Array.from({ length: 26 }, (_, k) => [k + 2, (r.float() * 0.16) / (1 + k * 0.45), r.float() * 6.283] as const), fr = 60 + Math.floor(r.float() * 60), fa = r.float() * 0.03, gx = 0.12 + r.float() * 0.1, gy = 0.1 + r.float() * 0.1, gr = 0.05 + r.float() * 0.06;
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const u = (x + 0.5 - W / 2) / S, v = (y + 0.5 - W / 2) / S, a = Math.atan2(v, u * 1.25), R = Math.hypot(u * 1.25, v);
    let e = 0.36;
    for (const [k, m, p] of waves) e += m * 0.36 * Math.sin(k * a + p);
    if (v < 0) e += fa * Math.abs(Math.sin(fr * a));
    let s = Math.min(e - R, 9);
    s = Math.min(s, Math.hypot(u - gx, v - gy) - gr);
    d[y * W + x] = Math.max(0, Math.min(255, Math.round(255 * (0.5 + s * S * 0.6))));
  }
  return { width: W, height: W, data: d };
}
export function photoSource(seed: number, mm: number, tool: any, skill: number, fill: 'subject' | 'source' = 'source', over: object = {}): any {
  const p = project(), l = shapeLayer(p, 'rect', seed, 300, tool, skill), look = resolveLook(p, l as any);
  look.cut = { ...look.cut, marginFill: fill, seed, ...over } as never;
  const mask = photoMask(seed, mm);
  return { key: 'main', mask, originX: -mask.width / 2, originY: -mask.height / 2, fill: { kind: 'color', color: '#806040' }, look, elevationMm: 0, seed, paperSeed: seed * 3, grainAngle: (seed % 2) * 1.5708 + 0.02 };
}
function project(style = 'cutglue', skill = 0.5): any { setSeededRandom(1); const p: any = createProject({ styleId: style }); p.id = 'probe'; p.createdAt = p.updatedAt = 0; p.pieceDefaults = { ...p.pieceDefaults, skill }; setSeededRandom(null); return p; }
function shapeLayer(p: any, kind: any, seed: number, size: number, tool: any, skill: number, over: object = {}): any {
  setSeededRandom(2); const l: any = createShapeLayer(p, kind, '#b03a2e'); setSeededRandom(null);
  l.id = `l${seed}`; l.seed = seed; const k = size / Math.max(l.width, l.height); l.width *= k; l.height *= k;
  l.look = { ...l.look, cut: { ...l.look?.cut, tool, skill, seed, ...over } };
  return l;
}
export async function shapeSrc(kind: any, seed: number, size: number, tool: any, skill: number, over: object = {}, style = 'cutglue', drawV?: number): Promise<any[]> {
  const p = project(style, skill), l = shapeLayer(p, kind, seed, size, tool, skill, over);
  if (drawV !== undefined) l.drawV = drawV; else p.burnedAs = 3;
  return shapeSources(l, { project: p, style: getStyle(p.styleId), pxPerMm: MM, buildScale: 1, look: resolveLook(p, l) });
}
export async function textSrc(text: string, font: string, mm: number, seed: number, tool: any, skill: number, over: object = {}): Promise<any[]> {
  await ensureFontLoader();
  const p = project('cutglue', skill); setSeededRandom(3); const l: any = createTextLayer(p, text); setSeededRandom(null);
  l.id = `t${seed}`; l.seed = seed; l.fontId = font; l.sizeMm = mm; l.look = { ...l.look, cut: { ...l.look?.cut, tool, skill, seed, ...over } };
  return letteringSources(l, { project: p, style: getStyle(p.styleId), pxPerMm: MM, buildScale: 1, look: resolveLook(p, l) });
}
/** All of a piece: the cut, the picture and its fields, its worn corners, the map of its shadow. */
function whole(src: any, mm = MM, extra = true): unknown {
  const cut = cutPiece(src, mm);
  if (!cut.rings.length) return cut;
  const p = rasterizePiece(src, cut, mm);
  if (!extra) return [cut, bare(p)];
  const w = wornParts(p, { pxPerMm: mm, chance: 0.8 } as never);
  return [cut, bare(p), w, packMap(p.fields, p.width, p.height, ...shadowSize(p.paper, mm, 1))];
}
const bare = (p: any): unknown => { const { look: _l, paper: _p, ...r } = p; return r; };

export async function jobs(only?: string): Promise<Job[]> {
  const out: Job[] = [], add = (group: string, id: string, run: () => unknown): void => void ((!only || only === group) && out.push({ group, id: `${group} ${id}`, run }));
  const MARKS: object[] = [{}, { v: 2, tagsFall: true }, { v: 2, tagsFall: true, handCut: true, lips: true }, { v: 2, tagsFall: true, handCut: true, lips: true, steered: true, unevenRim: true, smallRound: true, snipJoins: true, eaten: true, held: true }];
  if (!only || only === 'crowd') {
    const shapes = await crowd('AEGQRS8&');
    for (let n = 0; n < 1600; n++) {
      const { shape, cut: c } = pick(shapes, n);
      add('crowd', `${n} ${c.tool} ${c.skill} ${c.id} ${c.sizeMm}`, () => {
        const look = lookFor(c.tool, c.skill, { roughness: c.rough, seed: c.seed, marginMm: n % 5 === 0 ? -c.marginMm / 4 : c.marginMm, ...(MARKS[n % 4] as object) });
        const src: any = shape.piece ? { ...shape.piece, look, seed: c.seed * 7 } : { key: 'k', mask: { width: 0, height: 0, data: new Uint8Array(0) }, originX: 0, originY: 0, outline: shape.rings!.map((r) => r.map(([x, y]) => [(x * c.sizeMm + 20) * MM, (y * c.sizeMm + 20) * MM])), fill: { kind: 'color', color: '#c33' }, look, elevationMm: 0, seed: c.seed * 7 };
        return shape.piece || c.sizeMm > 45 ? cutPiece(src, MM) : [cutPiece(src, MM)];
      });
    }
  }
  if (!only || only === 'shapes') {
    let n = 0;
    for (const kind of SHAPE_TOOL_KINDS as any[]) for (const tool of TOOLS) for (const skill of SK) {
      n++;
      if ((n * 7) % 5 > 1) continue;
      const drawAt = n % 6, seed = 1000 + n, size = [120, 240, 420][n % 3], over = { roughness: [0.1, 0.4, 1][(n >> 2) % 3], ...(n % 4 === 0 ? { marginMm: -0.8 } : {}), };
      add('shapes', `${kind} ${tool} ${skill}`, async () => (await shapeSrc(kind, seed, size, tool, skill, over, 'cutglue', [undefined, 0, 3, 5, undefined, 7][drawAt])).map((s) => whole(s)));
    }
  }
  if (!only || only === 'letters') {
    let n = 0;
    for (const f of FONTS as any[]) for (const tool of TOOLS) for (const skill of SK) {
      n++;
      if ((n * 11) % 13 > 5) continue;
      add('letters', `${f.id} ${tool} ${skill}`, async () => (await textSrc(['Ae8', 'GQ', 'kR&', 'BÅ'][n % 4], f.id, [9, 16, 28][n % 3], 2000 + n, tool, skill, n % 2 ? {} : { roughness: 0.7 })).map((s) => whole(s)));
    }
  }
  if (!only || only === 'photos') {
    let n = 0;
    for (const tool of TOOLS) for (const skill of SK) for (const mm of [14, 26, 45]) for (const fill of ['subject', 'source'] as const) {
      n++;
      const seed = 300 + n;
      add('photos', `${tool} ${skill} ${mm} ${fill}`, () => whole(photoSource(seed, mm, tool, skill, fill, n % 3 ? {} : { roughness: 0.8, ...(MARKS[(n >> 1) % 4] as object) }), MM, n % 2 === 0));
    }
  }
  if (!only || only === 'cards') {
    let n = 0;
    const card = (kind: any, edge: any, skill: number, fold: any): any => { const p = project('cutglue', skill); p.id = `card${n}`; p.background.edge = edge; if (kind) p.background.shape = { v: CARD_SHAPE_VERSION, kind, ...(n % 2 ? { foot: 1 } : {}) }; return fold ? foldCard(p, fold) : p; };
    for (const kind of [null, ...CARD_SHAPE_KINDS] as any[]) for (const edge of ['clean', ...TOOLS] as any[]) for (const skill of SK) {
      n++;
      if ((n * 3) % 5 > 1 && kind) continue;
      const p = card(kind, edge, skill, [null, 'side', 'top'][n % 3]);
      add('cards', `${kind} ${edge} ${skill} ${n % 3}`, () => cardOutline(p));
    }
    for (const skill of SK) for (const type of ['cardstock', 'tissue', 'printer', 'kraft'] as any[]) for (const [w, h] of [[700, 500], [1500, 2100]]) for (const whole of [undefined, ['left'], ['top', 'right']] as any[])
      add('cards', `tear ${skill} ${type} ${w} ${whole}`, () => { const t = tearCard({ widthPx: w, heightPx: h, pxPerMm: w === 700 ? 5 : MM, skill, seed: hashSeed(type, w), whole, paper: { type, tint: null, printMode: 'photo', halftoneLpi: 150, wrinkle: 0, aging: 0 } as never }); return [t, w === 700 ? cardEdgeField(t) : null, w === 700 ? cardEdgeField({ ...t, shaped: true }) : null]; });
  }
  if (!only || only === 'later') {
    let n = 0;
    for (const kind of ['star', 'heart', 'tree', 'circle', 'rect'].filter((k) => (SHAPE_TOOL_KINDS as string[]).includes(k)) as any[]) for (const tool of ['scissors', 'torn', 'burned', 'deckle'] as any[]) for (const skill of [0, 0.5, 1]) {
      const seed = 7000 + ++n;
      add('later', `${kind} ${tool} ${skill}`, async () => {
        const r: unknown[] = [];
        for (const s of await shapeSrc(kind, seed, 300, tool, skill)) {
          const cut = cutPiece(s, MM), p: any = rasterizePiece(s, cut, MM), g = emptyGrid(-120, -120, 8, 30, 30);
          for (let k = 0; k < 900; k++) { const x = (k % 30) - 9 - (seed % 9), y = Math.floor(k / 30) - 12, d = Math.hypot(x, y); g.scorch[k] = Math.max(0, 255 - d * 24); g.gone[k] = d < 4 + Math.sin(k) ? 255 : 0; }
          r.push(burnPieces([p], { map: encodeBurn(g), pxPerMm: MM, buildScale: 1, tag: 'x' } as never).map(bare));
          const e = p.width / 2;
          r.push(keptPieces([p], { map: { keep: [[-200, -200, 200, -200, 200, 20, 60, 34, -40, 12, -200, 26]], torn: [[200, 20, 60, 34, -40, 12, -200, 26]] }, buildScale: 1, pxPerMm: MM, tag: 'x' } as never).map(bare), e);
        }
        return r;
      });
    }
  }
  return out;
}
