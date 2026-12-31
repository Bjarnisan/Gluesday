/**
 * Demo card for trying the editor (and for UI tests): http://localhost:5173/?demo=1[&style=<id>]
 * Uses the procedural test photos so it never depends on files. OWNER: panels/viewport agent.
 * `&ids=fixed` (screenshot baselines): the card gets deterministic ids, seeds and placement, so the
 * same URL renders the same pixels every time (render keys hash the project and layer ids).
 * Without it the project's id is new each time, but the pieces still get the same seeds and ids: the same cut edges,
 * so that whatever is worked out from them (the pop-up card) comes out the same on every load.
 */
import { sameCard, useStore } from '../../state/store';
import { newGroupId, nextGroupName } from '../../model/groups';
import type { Project } from '../../model/types';
import { createGlueLayer, createImageLayer, createProject, createShapeLayer, createTapeLayer, createTextLayer, startStickingOut } from '../../model/factory';
import { DEFAULT_STYLE_ID } from '../../model/styleIds';
import { ornamentPhoto, treePhoto } from '../../harness/testImages';
import { mmToPx } from '../../model/units';
import { removeAsset } from '../../assets/assetStore';
import { engine } from '../../engine/Engine';
import { hashSeed, setSeededRandom } from '../../util/random';
import { fitLetteringSize } from './layerOps';

/**
 * `?groups=1` (headless tests of layer groups): the tree and the bauble go into one group, "Group 1" (they are neighbours in the
 * stack, so the card is the same picture). The group id is the model's counter (`g_1`), never a random draw, so `&ids=fixed`
 * stays identical. Does nothing when a piece is missing.
 */
export function wrapDemoInGroup(p: Project): void {
  const tree = p.layers.find((l) => l.name === 'Christmas tree');
  const bauble = p.layers.find((l) => l.name === 'Bauble');
  if (!tree || !bauble) return;
  const id = newGroupId(p);
  p.groups = { v: 1, list: [{ id, name: nextGroupName(p), visible: true, locked: false }], parent: { [tree.id]: id, [bauble.id]: id } };
}

/** `?groups=1` of the page address, false where there is no address (tests, workers). */
function groupsRequested(): boolean {
  try {
    return typeof location !== 'undefined' && new URLSearchParams(location.search).get('groups') === '1';
  } catch {
    return false;
  }
}

/** `always`: also over a card that came while its pictures were made (a page that was asked for the demo card in its address). */
export async function loadDemoProject(styleId?: string, opts: { fixedIds?: boolean; groups?: boolean; always?: boolean } = {}): Promise<void> {
  const s = useStore.getState(), same = sameCard();
  s.setUi({ busy: 'Laying out the demo card…' });
  if (opts.fixedIds) setSeededRandom(hashSeed('demo', styleId ?? DEFAULT_STYLE_ID));
  try {
    const p = startStickingOut(createProject({ styleId: styleId ?? DEFAULT_STYLE_ID, name: 'Demo card' }));
    const W = p.canvas.widthPx;
    const H = p.canvas.heightPx;
    const mm = (v: number) => mmToPx(v, p.canvas.dpi);
    const [orn, tree] = await Promise.all([ornamentPhoto(), treePhoto()]);
    const pictures = [orn.image, orn.mask, tree.image, tree.mask];
    // (another card was opened meanwhile: that is the one wanted now, and the pictures may have gone with the card before)
    if (!opts.always && !opts.fixedIds && !same()) {
      for (const a of pictures) removeAsset(a.id);
      return;
    }
    for (const a of pictures) p.assets[a.id] = a;

    // (from here to the last piece nothing waits, so nothing else draws from the seeded source)
    if (!opts.fixedIds) setSeededRandom(hashSeed('demo', p.styleId));

    const moon = createShapeLayer(p, 'moon', '#f4d35e');
    moon.name = 'Moon';
    moon.transform = { ...moon.transform, x: W * 0.22, y: H * 0.13, scale: 0.45, rotation: -0.25 };
    p.layers.push(moon);

    const star = createShapeLayer(p, 'star', '#e8b23a');
    star.name = 'Gold star';
    star.transform = { ...star.transform, x: W * 0.74, y: H * 0.17, scale: 0.55 };
    p.layers.push(star);

    const t = createImageLayer(p, { sourceAssetId: tree.image.id, maskAssetId: tree.mask.id, crop: { x: 0, y: 0, w: 900, h: 900 }, fitFraction: 0.68, name: 'Christmas tree' });
    t.transform = { ...t.transform, x: W * 0.44, y: H * 0.53 };
    p.layers.push(t);

    const o = createImageLayer(p, { sourceAssetId: orn.image.id, maskAssetId: orn.mask.id, crop: { x: 0, y: 0, w: 900, h: 900 }, fitFraction: 0.34, name: 'Bauble' });
    o.transform = { ...o.transform, x: W * 0.72, y: H * 0.66, rotation: 0.2 };
    p.layers.push(o);

    const tape = createTapeLayer(p, W * 0.72, H * 0.51, -0.35);
    tape.name = 'Masking tape';
    tape.tape = 'masking';
    tape.color = '#e6d3a3';
    tape.lengthMm = 34;
    tape.widthMm = 16;
    p.layers.push(tape);

    const txt = createTextLayer(p, 'MERRY XMAS');
    txt.name = 'MERRY XMAS';
    txt.sizeMm = fitLetteringSize(p, txt.text, txt.letterSpacing, 14, 0.9);
    txt.transform = { ...txt.transform, x: W / 2, y: H * 0.87 };
    p.layers.push(txt);

    const glue = createGlueLayer(p);
    glue.name = 'Glue smear';
    glue.glue = 'pva';
    const gx = W * 0.2, gy = H * 0.78;
    glue.strokes = [
      { widthMm: 9, points: [[gx, gy], [gx + mm(6), gy - mm(3)], [gx + mm(14), gy - mm(2)], [gx + mm(20), gy - mm(6)]] },
    ];
    p.layers.splice(2, 0, glue);
    if (opts.fixedIds) {
      p.id = 'p_demo';
      p.layers.forEach((l, i) => (l.id = `l${i}`));
    } else {
      setSeededRandom(null);
      // (the layer ids are pinned too: a photo's piece takes its paper, and so its edge, from the id)
      p.layers.forEach((l, i) => (l.id = `l_demo${i}`));
    }
    if (opts.groups ?? groupsRequested()) wrapDemoInGroup(p);

    s.setProject(p, { savedName: null });
    s.select([]);
    s.setUi({ status: 'Demo card loaded — click a piece to edit it', tool: 'select' });
    void engine.whenIdle();
  } finally {
    setSeededRandom(null);
    useStore.getState().setUi({ busy: null });
  }
}
