/**
 * The marks of hands (plan.ts) as ink (BuiltPiece.ink) right under or right on the piece they belong to (among.ts), so that Standard, 3D paper, photos and
 * files all draw them, and what is glued on later covers them. They are in no list and are never saved.
 *
 * While something is in the hand nothing is thought of anew: each mark goes with its piece. Once it lies, the marks are planned again, and those that came
 * out the same stay the same pictures.
 */
import { getPaperType } from '../model/papers';
import type { Layer, PieceLook, Project } from '../model/types';
import type { BuiltLayer } from '../build/types';
import { mat3Mul, type Mat3 } from '../render/glkit';
import type { HandMark, RenderLayer } from '../render/contracts';
import { hashSeed } from '../util/random';
import { cardDirt } from './amount';
import { DOTS, type Picture } from './paint';
import { finish } from '../util/steps';
import { planInSteps, type Mark } from './plan';

interface Laid {
  host: string | null;
  place: Mark['place'];
  /** From the picture's dots to the host's own px (to canvas px, without one). */
  rel: Mat3;
  /** Where the host lay. */
  was: Mat3 | null;
  layer: Layer;
  built: BuiltLayer;
}
const invert = (m: Mat3): Mat3 => {
  const q = m[0] * m[4] - m[1] * m[3] || 1e-9;
  return Float32Array.of(m[4] / q, -m[1] / q, 0, -m[3] / q, m[0] / q, 0, (m[3] * m[7] - m[4] * m[6]) / q, (m[1] * m[6] - m[0] * m[7]) / q, 1);
};
const at = (x: number, y: number, k: number): Mat3 => Float32Array.of(k, 0, 0, 0, k, 0, x, y, 1);
/** A sum over all dots: the same picture has the same name, and keeps its place on the graphics card. */
function nameOf(p: Picture): string {
  const a = new Uint32Array(p.rgba.buffer, p.rgba.byteOffset, p.rgba.length >> 2), b = new Uint32Array(p.map.buffer, p.map.byteOffset, p.map.length >> 2);
  let s = 0x811c9dc5, t = 0x9e3779b9;
  for (let i = 0; i < a.length; i++) (s = Math.imul(s ^ a[i], 0x01000193)), (t = Math.imul(t ^ b[i], 0x5bd1e995) + (t >>> 13));
  return `hands|${p.kind}|${p.w}x${p.h}|${(s >>> 0).toString(36)}${(t >>> 0).toString(36)}`;
}

export class HandMarks {
  /** Of the card as it lay when these marks were planned. */
  key = '';
  private laid: Laid[] = [];
  private built = new Map<string, { layer: Layer; built: BuiltLayer }>();
  /** For tests and measuring. */
  last = { ms: 0, marks: 0, what: [] as Mark['what'][] };

  keyOf(project: Project, layers: readonly RenderLayer[]): string {
    const bg = project.background, parts: (string | number)[] = [project.id, project.canvas.widthPx, project.canvas.heightPx, bg.color, bg.paper.type, bg.paper.tint ?? '', bg.imageAssetId ?? '', cardDirt(project)];
    for (const { layer, built, layerMatrix } of layers) parts.push(layer.id, built?.version ?? '', layer.opacity ?? 1, ...[...layerMatrix].map((v) => Math.round(v * 1e4)));
    return String(hashSeed(...parts)) + layers.length;
  }

  /** Are the marks of this card, as it lies now, there? */
  current(project: Project, layers: readonly RenderLayer[]): boolean {
    return this.key === this.keyOf(project, layers);
  }

  plan(project: Project, layers: readonly RenderLayer[], pxPerMm: number): void {
    finish(this.inSteps(project, layers, pxPerMm));
  }

  /** The same for the page, which goes on answering meanwhile (util/stepRunner.ts): the old marks stay until all of the new ones are there. */
  *inSteps(project: Project, layers: readonly RenderLayer[], pxPerMm: number): Generator<void, void> {
    const key = this.keyOf(project, layers);
    if (key === this.key) return;
    const t0 = performance.now(), marks = yield* planInSteps(project, layers, pxPerMm), k = pxPerMm / DOTS, kept = new Map<string, { layer: Layer; built: BuiltLayer }>();
    const laid: Laid[] = [];
    for (const { host, place, picture: p } of marks) {
      yield;
      let name = nameOf(p);
      while (kept.has(name)) name += "'";
      const one = this.built.get(name) ?? make(name, p);
      kept.set(name, one);
      const to = at(p.x * pxPerMm, p.y * pxPerMm, k);
      laid.push({ host: host && host.rl.layer.id, place, rel: host ? mat3Mul(invert(host.rl.layerMatrix), to) : to, was: host && host.rl.layerMatrix, ...one });
    }
    this.laid = laid;
    this.built = kept;
    this.key = key;
    this.last = { ms: performance.now() - t0, marks: marks.length, what: marks.map((m) => m.what) };
  }

  clear(): void {
    this.key = '';
    this.laid = [];
    this.built.clear();
  }

  /** As they lie now. `along`: with their pieces, wherever a hand has those; else where they were planned (3D paper: glue that lies on the card stays there while its piece is in the hand, or the card would be built again at every step). */
  lying(layers: readonly RenderLayer[], along: boolean): HandMark[] {
    const at = new Map(along ? layers.map((rl) => [rl.layer.id, rl.layerMatrix]) : []);
    return this.laid.flatMap(({ host, place, rel, was, layer, built }): HandMark[] => {
      const m = host === null ? null : along ? at.get(host) : was;
      return m === undefined ? [] : [{ host, place, rl: { layer, built, baseHeightMm: 0, elevationMm: 0, layerMatrix: m ? mat3Mul(m, rel) : rel } }];
    });
  }
}

const LOOK: PieceLook = { cut: { tool: 'scissors', skill: 1, marginMm: 0, seed: 1 }, paper: { type: 'printer', tint: null, printMode: 'none', halftoneLpi: 150, wrinkle: 0, aging: 0 }, glue: { type: 'none', amount: 0, mess: 0, lift: 0 } } as unknown as PieceLook;

function make(name: string, p: Picture): { layer: Layer; built: BuiltLayer } {
  const layer = { id: name, kind: 'text', name: 'Mark of a hand', text: '', visible: true, locked: true, opacity: 1, elevationMm: 0, seed: 1, look: {}, transform: { x: 0, y: 0, scale: 1, rotation: 0 } } as unknown as Layer;
  const rub = p.kind === 'rub';
  return {
    layer,
    built: {
      layerId: name, buildScale: 1, version: name,
      pieces: [{
        key: 'mark', x: 0, y: 0, width: p.w, height: p.h, pad: 0, albedo: { width: p.w, height: p.h, data: p.rgba }, fields: new Float32Array(4 * p.w * p.h), glue: null, look: LOOK, paper: getPaperType('printer'),
        elevationMm: 0, rings: [], seed: 1, version: name, ink: { multiply: rub, map: p.map, ...(rub ? {} : { gloss: true as const }), ...(p.grip ? { grip: p.grip } : {}) },
      }],
    },
  };
}
