/**
 * A card that has been worked on, for measuring how long the page stands still while it is saved, opened and undone (app/tests/perf/stops.mjs)
 * and for comparing what is written, byte for byte: the 150 pieces of the crowded card with ten photos, one piece that burnt, one that was
 * crumpled up and flattened again, and 100 steps to undo. Fixed ids, seeds and steps: the same card every time and everywhere.
 */
import { emptyGrid, encodeBurn } from '../../model/burn';
import { createShapeLayer } from '../../model/factory';
import type { AssetMeta, ID, Project } from '../../model/types';
import { crowdedCard } from '../../ui/panels/__tests__/crowdedCard';

export const PHOTOS: readonly ID[] = Array.from({ length: 10 }, (_, i) => `a_photo${i}`);
export const BURNT = 's10', CRUMPLED = 's11', STEPS = 100;

/** Seeded, 0..1. */
export const seeded = (s: number) => (): number => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;

/** The card before its steps. `photo` says how large a photo is and what kind of file. */
export function workedCard(photo: { mime: string; width: number; height: number }): Project {
  const p = crowdedCard();
  p.id = 'p_worked';
  p.name = 'Worked on';
  p.createdAt = p.updatedAt = 1_700_000_000_000;
  p.assets = Object.fromEntries(PHOTOS.map((id, i) => [id, { id, kind: 'source', name: `photo ${i}`, createdAt: 0, ...photo } as AssetMeta]));
  let n = 0;
  for (const l of p.layers) {
    if (l.kind === 'image') l.sourceAssetId = PHOTOS[n++ % PHOTOS.length];
    if (l.id === BURNT) l.burn = burnt(l.kind === 'shape' ? l.width : 400, l.kind === 'shape' ? l.height : 400);
    if (l.id === CRUMPLED) l.fromDesk = { v: 1, creased: 4711, folds: 2 };
  }
  return p;
}

/** One corner eaten away with a ragged edge, brown round it: a map of the size and unevenness a real fire leaves. */
function burnt(widthPx: number, heightPx: number): ReturnType<typeof encodeBurn> {
  const w = 260, h = Math.max(8, Math.round((260 * heightPx) / widthPx)), g = emptyGrid(-widthPx / 2, -heightPx / 2, widthPx / w, w, h), rnd = seeded(77);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const d = Math.hypot(i, j) / (0.45 * w) + 0.05 * (rnd() - 0.5) + 0.06 * Math.sin(Math.atan2(j, i) * 17);
      g.gone[j * w + i] = d < 0.9 ? 255 : d < 1 ? Math.round((1 - d) * 2550) : 0;
      g.scorch[j * w + i] = d < 1.5 ? Math.round(255 * Math.min(1, Math.max(0, (1.5 - d) / 0.6))) : 0;
    }
  return encodeBurn(g);
}

type Edit = { recipe(d: Project): void; label: string };

/** The hundred steps: moved, turned, resized, renamed, recoloured, cut worse, hidden, laid higher, taken off and put on. */
export function workedSteps(): Edit[] {
  const rnd = seeded(5), out: Edit[] = [];
  const at = (d: Project, k: number) => d.layers[k % d.layers.length];
  // (a piece that tape holds would not move)
  const loose = (d: Project, k: number) => {
    const held = new Set(d.layers.flatMap((l) => (l.kind === 'tape' ? [l.id, ...(l.holds?.ids ?? [])] : []))), free = d.layers.filter((l) => !held.has(l.id));
    return free[k % free.length];
  };
  for (let i = 0; i < STEPS; i++) {
    const k = Math.floor(rnd() * 140), a = rnd() - 0.5, b = rnd() - 0.5;
    const kinds: Edit[] = [
      { label: 'Move', recipe: (d) => { const t = loose(d, k).transform; t.x += a * 80; t.y += b * 80; } },
      { label: 'Turn', recipe: (d) => void (loose(d, k).transform.rotation += a) },
      { label: 'Resize', recipe: (d) => void (loose(d, k).transform.scale *= 1 + 0.2 * b) },
      { label: 'Rename', recipe: (d) => void (at(d, k).name = `Piece ${i}`) },
      { label: 'Colour', recipe: (d) => { const l = d.layers.find((x) => x.kind === 'shape' && x.id === `s${13 + 15 * (i % 9)}`); if (l?.kind === 'shape') l.fill = { kind: 'color', color: `#${(0x2a3322 + i * 0x010203).toString(16)}` }; } },
      { label: 'Hide', recipe: (d) => void (at(d, k).visible = !at(d, k).visible) },
      { label: 'Move eight pieces', recipe: (d) => { for (let n = 0; n < 8; n++) loose(d, k + n).transform.x += a * 40; } },
      { label: 'Lay higher', recipe: (d) => { const [l] = d.layers.splice(k, 1); d.layers.splice(Math.min(k + 5, d.layers.length), 0, l); } },
      { label: 'Put on', recipe: (d) => { const l = createShapeLayer(d, 'star', '#c9a227'); d.layers.push({ ...l, id: `n${i}`, name: `Star ${i}`, seed: 500 + i, transform: { ...l.transform, rotation: a } }); } },
      { label: 'Take off', recipe: (d) => void (d.layers = d.layers.filter((l) => l.id !== `n${i - 1}`)) },
    ];
    out.push(kinds[i % kinds.length]);
  }
  return out;
}

/** The part of the store the steps need. */
interface Store {
  getState(): { setProject(p: Project, o: { savedName: string | null }): void; updateProject(r: (d: Project) => void, o: { label: string }): void; past: unknown[] };
}

/** Lays the card in the store with its steps to undo. The clock is fixed meanwhile: whether a piece tears as it is taken off hangs on it. */
export function layWorkedCard(store: Store, photo: { mime: string; width: number; height: number }, savedName: string | null = 'Worked on'): void {
  const clock = Date.now;
  let t = 1_700_000_000_000;
  Date.now = () => (t += 1000);
  try {
    store.getState().setProject(workedCard(photo), { savedName });
    for (const s of workedSteps()) store.getState().updateProject(s.recipe, { label: s.label });
  } finally {
    Date.now = clock;
  }
  (store.getState().past as { id?: string }[]).forEach((e, i) => void (e.id = `h_${i}`));
  if (store.getState().past.length !== STEPS) throw new Error(`${store.getState().past.length} steps, not ${STEPS}: one of them was refused`);
}
