/** The demo card the advent calendar is tried on: a dog cut out of a sample photo, two trees, a star and a greeting. */
import type { SceneFn } from '../main';
import { createImageLayer, createProject, createShapeLayer, createTextLayer } from '../../model/factory';
import { maskToPngBlob, putAsset } from '../../assets/assetStore';
import type { Project, ShapeKind } from '../../model/types';

/** The corgi of the sample photo, its outline as a hand would trace it (fractions of the picture). */
const DOG: [number, number][] = [
  [0.315, 0.287], [0.345, 0.295], [0.375, 0.312], [0.41, 0.296], [0.47, 0.29], [0.53, 0.243], [0.558, 0.246], [0.568, 0.285], [0.556, 0.318], [0.578, 0.362], [0.596, 0.4], [0.624, 0.45], [0.63, 0.49],
  [0.66, 0.54], [0.672, 0.6], [0.668, 0.63], [0.69, 0.685], [0.695, 0.73], [0.71, 0.79], [0.702, 0.85], [0.66, 0.885], [0.672, 0.9], [0.66, 0.906], [0.6, 0.905], [0.59, 0.885], [0.53, 0.88], [0.45, 0.885], [0.442, 0.905], [0.38, 0.906], [0.368, 0.892], [0.39, 0.87],
  [0.385, 0.83], [0.39, 0.77], [0.405, 0.73], [0.42, 0.7], [0.41, 0.66], [0.39, 0.62], [0.35, 0.57], [0.33, 0.52], [0.318, 0.47], [0.31, 0.43], [0.32, 0.39], [0.335, 0.37], [0.314, 0.325],
];

export async function adventCardProject(skill?: number): Promise<Project> {
  const p = createProject({ styleId: 'diorama' });
  p.background.color = '#2c4a6e';
  p.background.paper = { ...p.background.paper, type: 'construction', tint: null };
  const W = p.canvas.widthPx;
  const H = p.canvas.heightPx;
  const blob = await (await fetch('/samples/dog-corgi.jpg')).blob();
  const image = await putAsset(blob, 'source', 'dog.jpg');
  const bmp = await createImageBitmap(blob);
  const m = new OffscreenCanvas(bmp.width, bmp.height);
  const g = m.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, m.width, m.height);
  g.fillStyle = '#fff';
  g.beginPath();
  DOG.forEach(([x, y], i) => (i ? g.lineTo(x * m.width, y * m.height) : g.moveTo(x * m.width, y * m.height)));
  g.fill();
  const px = g.getImageData(0, 0, m.width, m.height).data;
  const data = new Uint8Array(m.width * m.height);
  for (let i = 0; i < data.length; i++) data[i] = px[i * 4];
  const mask = await putAsset(await maskToPngBlob({ width: m.width, height: m.height, data }), 'mask', 'dog-mask.png', { parentId: image.id });
  p.assets[image.id] = image;
  p.assets[mask.id] = mask;
  const shape = (kind: ShapeKind, color: string, x: number, y: number, w: number, h: number, turn = 0) => {
    const l = createShapeLayer(p, kind, color);
    l.width = Math.round(W * w);
    l.height = Math.round(W * h);
    l.transform = { ...l.transform, x: W * x, y: H * y, rotation: turn };
    p.layers.push(l);
  };
  // a snowy hill
  shape('circle', '#f3efe4', 0.5, 1.24, 1.7, 1.02);
  shape('tree', '#2f6b45', 0.17, 0.66, 0.3, 0.44, -0.03);
  shape('tree', '#24583a', 0.85, 0.69, 0.24, 0.36, 0.04);
  shape('star', '#e8b23a', 0.8, 0.29, 0.19, 0.19, 0.15);
  shape('star', '#f3efe4', 0.14, 0.33, 0.08, 0.08, -0.3);
  shape('star', '#f3efe4', 0.24, 0.45, 0.05, 0.05, 0.2);
  const dog = createImageLayer(p, { sourceAssetId: image.id, maskAssetId: mask.id, crop: { x: Math.round(bmp.width * 0.29), y: Math.round(bmp.height * 0.23), w: Math.round(bmp.width * 0.44), h: Math.round(bmp.height * 0.69) }, fitFraction: 0.64 });
  dog.transform = { ...dog.transform, x: W * 0.5, y: H * 0.55, rotation: -0.02 };
  p.layers.push(dog);
  const t = createTextLayer(p, 'MERRY\nCHRISTMAS', { balance: false });
  t.sizeMm = 13;
  t.transform = { ...t.transform, y: H * 0.135 };
  p.layers.push(t);
  if (skill !== undefined) {
    p.pieceDefaults = { ...p.pieceDefaults, skill };
    for (const l of p.layers) l.look.cut = { ...l.look.cut, skill };
  }
  bmp.close();
  return p;
}

export const scenes: Record<string, SceneFn> = {
  advent: (params) => adventCardProject(params.has('skill') ? Number(params.get('skill')) : undefined),
};
