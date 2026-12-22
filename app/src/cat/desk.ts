/** EXPERIMENT (paper cat): the desk of the film and the pictures: a cutting mat and a half-made card, both rendered by the app. */
import { createShapeLayer, createTextLayer } from '../model/factory';
import { blankCard, studio } from './sprites';
import type { Project } from '../model/types';

async function photograph(p: Project): Promise<ImageBitmap> {
  const engine = await studio();
  engine.setProject(p);
  await engine.whenIdle();
  return createImageBitmap(await engine.exportPng(1));
}

export async function mat(w: number, h: number): Promise<OffscreenCanvas> {
  const p = blankCard(w, h);
  p.background = { ...p.background, color: '#3d735c', imageAssetId: null, edge: 'clean' };
  const c = new OffscreenCanvas(w, h);
  const g = c.getContext('2d')!;
  g.drawImage(await photograph(p), 0, 0, w, h);
  // the printed grid of the mat
  g.strokeStyle = 'rgba(214,236,214,0.28)';
  g.fillStyle = 'rgba(214,236,214,0.5)';
  g.font = '13px sans-serif';
  for (let x = 40, i = 0; x < w - 20; x += 59, i++) {
    g.lineWidth = i % 5 ? 1 : 2;
    g.beginPath();
    g.moveTo(x, 30);
    g.lineTo(x, h - 30);
    g.stroke();
    g.fillText(String(i), x + 3, 24);
  }
  for (let y = 30; y < h - 20; y += 59) {
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(40, y);
    g.lineTo(w - 30, y);
    g.stroke();
  }
  return c;
}

export async function card(w: number, h: number): Promise<ImageBitmap> {
  const p = blankCard(w, h);
  p.background = { ...p.background, color: '#f2ecdd', imageAssetId: null, edge: 'clean' };
  const put = (shape: 'tree' | 'star' | 'circle', color: string, x: number, y: number, size: number, rot: number, seed: number) => {
    const l = createShapeLayer(p, shape, color);
    l.width = size;
    l.height = shape === 'tree' ? size * 1.25 : size;
    l.seed = seed;
    l.transform = { ...l.transform, x: w * x, y: h * y, rotation: rot };
    p.layers.push(l);
  };
  put('tree', '#2a7a4a', 0.3, 0.34, w * 0.34, -0.05, 3);
  put('star', '#e8b737', 0.73, 0.22, w * 0.18, 0.2, 5);
  put('circle', '#c22f3d', 0.66, 0.46, w * 0.1, 0, 8);
  const t = createTextLayer(p, 'Merry\nChristmas');
  t.sizeMm = ((w * 0.085) / 150) * 25.4;
  t.seed = 4;
  t.transform = { ...t.transform, x: w * 0.5, y: h * 0.74 };
  p.layers.push(t);
  return photograph(p);
}
