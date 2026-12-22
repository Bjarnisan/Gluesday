/** How the edge of each sheet was made, in numbers for edges.ts: from the tool, the hand and the paper. */
import type { Sheet3D } from '../../three/scene3d';
import type { EdgeLook } from './edges';
import { messOf } from './life';

/**
 * Estimated by eye from references 14 (cardstock green-card, copy-paper three-sheet-edges), 03 (white-paper-on-black) and 01: a cut stands proud by a
 * few hundredths of a millimetre, copy paper less than card, and carries a loose fibre of 0.1-0.4 mm every millimetre or so; a tear
 * is a mat of them, thirty a millimetre, most under 0.2 mm, a few as long as the paper's own fibres.
 */
export function edgeLookOf(s: Sheet3D): EdgeLook {
  const m = s.material, t = m.thicknessMm, fuzz = m.paper.edgeFuzz, seed = m.seed ^ 0x2e6b;
  // the card came from a machine; a folded-over flap was cut with its piece
  const mess = s.kind === 'card' ? 0.4 : messOf(s.piece?.look.cut.skill ?? 0.5), some = 0.35 + 0.65 * mess;
  if (m.cut === 'torn') return { bulge: 0.01, rough: 0.05 + 0.1 * t, burr: 0.02, hairs: 32 + 14 * fuzz, hairMm: 0.03 + 0.07 * m.paper.tearFiberMm, hairMax: 0.6 * m.paper.tearFiberMm, hairR: 0.0045, band: 0.6 * m.tornBandMm, seed };
  const clean = m.cut === 'laser' || m.cut === 'clean' ? 0.35 : m.cut === 'knife' ? 0.55 : 1;
  return {
    bulge: 0.05 * t, rough: (0.006 + 0.09 * t) * some * clean, burr: Math.min(0.045, 0.012 + 0.11 * t) * some * clean,
    hairs: 2.6 * fuzz * some * clean, hairMm: 0.075, hairMax: 0.45, hairR: 0.006, band: 0, seed,
  };
}
