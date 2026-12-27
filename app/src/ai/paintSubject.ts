/**
 * The subject of a picture that is painted whole on watercolour paper (build/watercolourPaint.ts): found once per picture with the
 * same finder as the cut-out button, when the local helper runs and has its model on disk. Nothing is ever downloaded for it.
 *
 * The answer is a mask asset of the card (ImageLayer.paintSubject), so the view, the export and a reopened file paint from the same
 * one, with or without the helper. Without an answer the painter makes its own estimate. Not an edit: no undo step, and a saved card
 * stays saved.
 */
import { getAssetBlob, putAsset } from '../assets/assetStore';
import { resolveLook } from '../model/look';
import { getInkBleed } from '../model/papers';
import type { AssetMeta, ID, ImageLayer, Project } from '../model/types';
import { useStore } from '../state/store';
import { b64ToBlob, matting, modelAvailable } from './client';
import { getAiStatus, isWarming, refreshAiStatus, subscribeAiStatus } from './status';

/** Whole pictures on a paper that is painted on, without an answer for the picture they show. */
export function subjectsWanted(p: Project): ImageLayer[] {
  return p.layers.filter((l): l is ImageLayer => l.kind === 'image' && !l.maskAssetId && l.paintSubject?.of !== l.sourceAssetId && !!getInkBleed(resolveLook(p, l).paper.type));
}

/** Writes the found masks onto the layers that wait for them. */
export function attachSubjects(found: ReadonlyMap<ID, AssetMeta>): void {
  const st = useStore.getState();
  const ids = new Set(subjectsWanted(st.project).filter((l) => found.has(l.sourceAssetId)).map((l) => l.id));
  if (!ids.size) return;
  const saved = !st.dirty;
  st.updateProject(
    (d) => {
      for (const l of d.layers) {
        if (l.kind !== 'image' || !ids.has(l.id)) continue;
        const m = found.get(l.sourceAssetId)!;
        d.assets[m.id] = m;
        l.paintSubject = { of: l.sourceAssetId, mask: m.id };
      }
    },
    { noHistory: true },
  );
  if (saved) useStore.setState({ dirty: false });
}

/** Watches the card; returns the stop function. */
export function startPaintSubjects(): () => void {
  const found = new Map<ID, AssetMeta>();
  const failed = new Set<ID>();
  let busy = false, stopped = false, asked = false;
  let last: Project | null = null;

  const step = async (): Promise<void> => {
    if (busy || stopped) return;
    attachSubjects(found);
    const next = subjectsWanted(useStore.getState().project).find((l) => !failed.has(l.sourceAssetId) && getAssetBlob(l.sourceAssetId));
    if (!next) return;
    const ai = getAiStatus();
    if (ai.state !== 'online') {
      // one question; later answers come from whoever else watches the helper
      if (!asked) {
        asked = true;
        void refreshAiStatus();
      }
      return;
    }
    if (!modelAvailable(ai.health, 'matting')) return;
    // nobody asked for this: it waits its turn after a start, or it would fight with the card for the processor
    if (isWarming(ai.health)) return;
    const id = next.sourceAssetId;
    busy = true;
    try {
      const png = b64ToBlob(await matting(getAssetBlob(id)!), 'image/png');
      if (!stopped) found.set(id, await putAsset(png, 'mask', 'Painted subject', { parentId: id }));
    } catch {
      failed.add(id); // the painter's own estimate stays
    } finally {
      busy = false;
    }
    void step();
  };
  const offStore = useStore.subscribe((s) => {
    if (s.project === last) return;
    last = s.project;
    void step();
  });
  const offAi = subscribeAiStatus(() => void step());
  void step();
  return () => {
    stopped = true;
    offStore();
    offAi();
  };
}
