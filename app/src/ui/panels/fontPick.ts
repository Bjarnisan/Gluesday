/** Choosing another font for a line of letters: the font, what it suggests for tool and paper, and a size that still fits the card. One undo step. */
import { sizeInFont } from '../../fonts/fitFont';
import { measureLettering } from '../../fonts/measure';
import { getFont, type CutoutFont } from '../../fonts/registry';
import type { ID, Project, TextLayer } from '../../model/types';
import { useStore } from '../../state/store';
import { editLayers, effectiveLook, fontOverride } from './layerOps';

let asked = 0;

/** Resolves when it is done: at once, unless a font still has to be loaded. Another choice made meanwhile wins. */
export async function pickFont(id: ID, f: CutoutFont): Promise<void> {
  const mine = ++asked, line = (): TextLayer | undefined => useStore.getState().project.layers.find((l): l is TextLayer => l.id === id && l.kind === 'text');
  let l = line();
  if (!l) return;
  const at = useStore.getState().project;
  if (!sizeInFont(at, l, { ...l, fontId: f.id })) {
    await Promise.all([measureLettering(at, l), measureLettering(at, { ...l, fontId: f.id })]);
    l = line();
    if (mine !== asked || !l) return;
  }
  change(useStore.getState().project, l, f);
}

function change(project: Project, layer: TextLayer, f: CutoutFont): void {
  const prev = getFont(layer.fontId);
  // what the style + the new font's look give for tool / paper without the layer's own overrides
  const bare = (sec: 'cut' | 'paper', key: string): TextLayer => {
    const s = { ...((layer.look[sec] as Record<string, unknown> | undefined) ?? {}) };
    delete s[key];
    return { ...layer, fontId: f.id, look: { ...layer.look, [sec]: s } };
  };
  const tool = fontOverride(layer.look.cut?.tool, prev.defaults?.cutTool, f.defaults?.cutTool, effectiveLook(project, bare('cut', 'tool')).cut.tool);
  const paper = fontOverride(layer.look.paper?.type, prev.defaults?.paper, f.defaults?.paper, effectiveLook(project, bare('paper', 'type')).paper.type);
  const letters = (l: TextLayer): void => {
    l.fontId = f.id;
    if (f.defaults?.backing) l.backing = 'font';
    // letters clipped out of print that are chosen now are made as they are now, also on a card saved before
    if (l.fontId !== prev.id && (f.id === 'ransom' || f.id === 'headline')) l.clipV = 2;
  };
  const now = { ...layer };
  letters(now);
  const size = f.id === prev.id ? null : sizeInFont(project, layer, now);
  // font + only the suggestions that change something (Reset to style undoes them)
  editLayers(
    [layer.id],
    (d) => {
      const l = d as TextLayer;
      letters(l);
      if (size) {
        l.sizeMm = size.sizeMm;
        if (size.fontFit) l.fontFit = size.fontFit;
        else delete l.fontFit;
      }
      const setOvr = (sec: 'cut' | 'paper', key: string, v: unknown) => {
        const cur = { ...((l.look[sec] as Record<string, unknown> | undefined) ?? {}) };
        if (v === undefined) delete cur[key];
        else cur[key] = v;
        if (Object.keys(cur).length) (l.look as Record<string, unknown>)[sec] = cur;
        else delete (l.look as Record<string, unknown>)[sec];
      };
      setOvr('cut', 'tool', tool);
      setOvr('paper', 'type', paper);
    },
    'Change font',
  );
}
