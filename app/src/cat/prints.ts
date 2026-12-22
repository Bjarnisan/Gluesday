/** The glitter paw prints that fell inside the card become one glitter-paper layer: one undo step takes them away. */
import { useStore } from '../state/store';
import { createImageLayer } from '../model/factory';
import { maskToPngBlob, putAsset } from '../assets/assetStore';
import { COL, TOES } from './shapes';

/** `steps`: x, y in card px and the heading, one per paw put down. */
export async function printOnCard(steps: [number, number, number][], stillWanted: () => boolean): Promise<void> {
  const project = useStore.getState().project;
  const W = project.canvas.widthPx, H = project.canvas.heightPx;
  const on = steps.filter(([x, y]) => x > 0 && x < W && y > 0 && y < H);
  if (!on.length) return;
  // one print is about 9 mm across on the card, whatever the zoom
  const k = ((9 / 25.4) * project.canvas.dpi) / 45;
  const x0 = Math.floor(Math.min(...on.map((p) => p[0])) - 30 * k), y0 = Math.floor(Math.min(...on.map((p) => p[1])) - 30 * k);
  const w = Math.ceil(Math.max(...on.map((p) => p[0])) + 30 * k) - x0, h = Math.ceil(Math.max(...on.map((p) => p[1])) + 30 * k) - y0;
  const c = new OffscreenCanvas(w, h);
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#fff';
  for (const [x, y, a] of on) {
    g.setTransform(k * Math.cos(a), k * Math.sin(a), -k * Math.sin(a), k * Math.cos(a), x - x0, y - y0);
    g.beginPath();
    g.ellipse(0, 8, 13, 10, 0, 0, Math.PI * 2);
    g.fill();
    for (const [ox, oy] of TOES) {
      g.beginPath();
      g.ellipse(ox, oy, 5.5, 7, ox * 0.02, 0, Math.PI * 2);
      g.fill();
    }
  }
  const data = g.getImageData(0, 0, w, h).data;
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < mask.length; i++) mask[i] = data[i * 4];
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillRect(0, 0, w, h);
  const image = await putAsset(await c.convertToBlob({ type: 'image/png' }), 'source', 'paw-prints.png');
  const m = await putAsset(await maskToPngBlob({ width: w, height: h, data: mask }), 'mask', 'paw-prints-mask.png', { parentId: image.id });
  const now = useStore.getState().project;
  // (another card, or the person is back at work: nothing is put down)
  if (now.id !== project.id || !stillWanted()) return;
  const l = createImageLayer(now, { sourceAssetId: image.id, maskAssetId: m.id, crop: { x: 0, y: 0, w, h }, name: 'Paw prints' });
  l.sourceScale = 1;
  l.transform = { x: x0 + w / 2, y: y0 + h / 2, rotation: 0, scale: 1, flipX: false };
  l.elevationMm = 0;
  l.look = {
    cut: { tool: 'laser', skill: 1, marginMm: 0, roughness: 0 },
    paper: { type: 'glitter', tint: COL.gold, printMode: 'silhouette', wrinkle: 0, aging: 0 },
    glue: { type: 'glue-stick', amount: 0.3, mess: 0, lift: 0 },
  };
  useStore.getState().updateProject(
    (d) => {
      d.assets[image.id] = image;
      d.assets[m.id] = m;
      d.layers.push(l);
    },
    { label: 'Paw prints' },
  );
}
