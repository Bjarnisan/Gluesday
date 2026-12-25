/** Layers of a trip through the post taken off a card: their sheet of creases goes with them. Pure. */
import type { ID, Project } from '../model/types';

export function dropLayers(d: Project, ids: readonly ID[]): void {
  const sheets = d.layers.flatMap((l) => (l.kind === 'craft' && l.craft === 'post' && ids.includes(l.id) && l.sheet ? [l.sheet] : []));
  d.layers = d.layers.filter((l) => !ids.includes(l.id));
  for (const sheet of sheets) {
    // (a copy of the layer still uses it)
    if (d.layers.some((l) => l.kind === 'craft' && l.sheet === sheet)) continue;
    if (d.crease) {
      d.crease.sheets = d.crease.sheets.filter((s) => s !== sheet);
      if (!d.crease.sheets.length && !d.crease.fell?.length && !d.crease.letters) delete d.crease;
    }
    delete d.assets[sheet];
  }
}