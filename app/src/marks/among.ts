/**
 * The marks of hands beside the layers of a card (RenderInput.hands). They are kept out of RenderInput.layers on purpose: a mark has no thickness, presses no
 * glue, is not picked and not dragged, and nothing that looks through the layers should have to know that. Only who draws asks for them: 3D paper and
 * photos lay them on the finished sheets (three/scene3d/build.ts), the Standard view draws them in their place among the layers. Pure, and there from the start.
 */
import type { HandMark, RenderInput, RenderLayer } from '../render/contracts';

/** The layers with the marks in their places, bottom to top. */
export function withHands({ layers, hands }: Pick<RenderInput, 'layers' | 'hands'>): RenderLayer[] {
  if (!hands?.length) return layers;
  const at = new Map<string, HandMark[]>(), key = (host: string | null, place: HandMark['place']): string => `${place} ${host ?? ''}`, out: RenderLayer[] = [];
  for (const h of hands) at.set(key(h.host, h.place), [...(at.get(key(h.host, h.place)) ?? []), h]);
  const lay = (host: string | null, place: HandMark['place'], like?: RenderLayer): void => {
    for (const h of at.get(key(host, place)) ?? []) out.push({ ...h.rl, baseHeightMm: like?.baseHeightMm ?? 0, elevationMm: like?.elevationMm ?? 0, rides: host });
  };
  lay(null, 'on');
  layers.forEach((rl, i) => {
    // (one layer may have several entries, loose letters: they are never parted)
    if (layers[i - 1]?.layer.id !== rl.layer.id) lay(rl.layer.id, 'under', rl);
    out.push(rl);
    if (layers[i + 1]?.layer.id !== rl.layer.id) lay(rl.layer.id, 'on', rl);
  });
  lay(null, 'top');
  return out;
}

/** The same marks in the same places (they are planned again for every file, and come out the same). */
export const sameHands = (a: RenderInput['hands'], b: RenderInput['hands']): boolean =>
  a === b || ((a?.length ?? 0) === (b?.length ?? 0) && (a ?? []).every((h, i) => { const k = b![i]; return h.host === k.host && h.place === k.place && h.rl.built!.version === k.rl.built!.version && h.rl.layerMatrix.every((v, n) => v === k.rl.layerMatrix[n]); }));

/** What is in the hand, with the marks that go with it. */
export const withTheirs = (ids: readonly string[], layers: readonly RenderLayer[]): readonly string[] => {
  const theirs = ids.length ? layers.filter((rl) => rl.rides && ids.includes(rl.rides)).map((rl) => rl.layer.id) : [];
  return theirs.length ? [...ids, ...theirs] : ids;
};
