/**
 * What a simulation job is turned into before it runs: the scene as a field spec, and the deposit bytes as a deposit
 * fitted to the scene's card. Shared by the pour (sim/port.ts) and the blow (sim2/liveRun.ts). Pure and DOM-free.
 */
import { addLattice, emptyDeposit, tryDecodeDeposit, type Deposit } from '../deposit/format';
import { clingClassOfPaper, CLING_CLASS_TAPE } from '../skill';
import type { SimScene } from '../simPort';
import type { FieldLayerSpec, FieldSpec } from './field';

/** The scene as a field spec: glue and pieces interleaved by their place in the stack (a higher piece covers lower glue). */
export function sceneToFieldSpec(scene: SimScene): FieldSpec {
  type Item = { order: number; seq: number; layer: FieldLayerSpec };
  const items: Item[] = [];
  let seq = 0;
  for (const g of scene.glue) {
    items.push({
      order: g.order,
      seq: seq++,
      layer: {
        kind: 'glue',
        grab: g.grab,
        strokes: g.strokes.map((s) => {
          const pts = new Float64Array(s.points.length * 2);
          s.points.forEach((q, i) => {
            pts[2 * i] = q[0];
            pts[2 * i + 1] = q[1];
          });
          return { pts, widthMm: s.widthMm };
        }),
        ...(g.cover ? { cover: g.cover } : {}),
      },
    });
  }
  for (const pc of scene.pieces) {
    items.push({ order: pc.order, seq: seq++, layer: { kind: 'pieces', pieces: [{ rings: pc.rings, stepMm: pc.stepMm, cling: pc.tape ? CLING_CLASS_TAPE : clingClassOfPaper(pc.paperId), onTop: pc.tape }] } });
  }
  items.sort((a, b) => a.order - b.order || a.seq - b.seq);
  return { wMm: scene.widthMm, hMm: scene.heightMm, layers: items.map((i) => i.layer) };
}

/** The deposit of a job: decoded bytes (an empty deposit for null or damaged bytes), fitted to the scene's card. */
export function depositForJob(bytes: Uint8Array | null, scene: SimScene): Deposit {
  const fresh = emptyDeposit(scene.widthMm, scene.heightMm);
  if (!bytes) return fresh;
  const d = tryDecodeDeposit(bytes);
  if (!d) return fresh;
  if (Math.abs(d.wMm - fresh.wMm) < 0.011 && Math.abs(d.hMm - fresh.hMm) < 0.011) return d;
  // another card size: anchored at the top-left, clipped (not rescaled)
  fresh.offCard = d.offCard;
  for (const l of d.lattices) {
    const n = addLattice(fresh, l.key, l.ink, l.pitchMm);
    const w = Math.min(n.w, l.w);
    const h = Math.min(n.h, l.h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) n.data[j * n.w + i] = l.data[j * l.w + i];
  }
  return fresh;
}
