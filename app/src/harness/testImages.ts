/**
 * Procedural test pictures + masks so harness scenes don't depend on external photos.
 * Also loads sample photos from /samples/ (public/samples) when present.
 */
import { putAsset, maskToPngBlob } from '../assets/assetStore';
import type { AssetMeta } from '../model/types';

async function canvasBlob(c: OffscreenCanvas, type = 'image/png'): Promise<Blob> {
  return c.convertToBlob({ type });
}

/** A colourful "photo" of a Christmas ornament on a busy background, with its mask. */
export async function ornamentPhoto(size = 900): Promise<{ image: AssetMeta; mask: AssetMeta }> {
  const c = new OffscreenCanvas(size, size);
  const g = c.getContext('2d')!;
  // busy background: stripes + gradient (so margins show "photo background")
  const bg = g.createLinearGradient(0, 0, size, size);
  bg.addColorStop(0, '#2d4a6b');
  bg.addColorStop(1, '#6b8f4e');
  g.fillStyle = bg;
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 30; i++) {
    g.fillStyle = `hsla(${(i * 47) % 360},50%,60%,0.25)`;
    g.fillRect((i * 97) % size, 0, 18, size);
  }
  // ornament ball
  const cx = size / 2, cy = size * 0.56, r = size * 0.3;
  const ball = g.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.05, cx, cy, r);
  ball.addColorStop(0, '#ffd0d0');
  ball.addColorStop(0.25, '#e03030');
  ball.addColorStop(1, '#5a0808');
  g.fillStyle = ball;
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fill();
  // decoration band
  g.strokeStyle = '#f2c94c';
  g.lineWidth = size * 0.035;
  g.beginPath();
  g.ellipse(cx, cy, r * 0.98, r * 0.25, 0, 0, Math.PI * 2);
  g.stroke();
  // cap
  g.fillStyle = '#c9a227';
  g.fillRect(cx - r * 0.22, cy - r - r * 0.22, r * 0.44, r * 0.26);
  g.strokeStyle = '#b08a1a';
  g.lineWidth = size * 0.012;
  g.beginPath();
  g.arc(cx, cy - r - r * 0.3, r * 0.12, 0, Math.PI * 2);
  g.stroke();
  const image = await putAsset(await canvasBlob(c, 'image/jpeg'), 'source', 'ornament.jpg');

  // mask
  const m = new OffscreenCanvas(size, size);
  const mg = m.getContext('2d')!;
  mg.fillStyle = '#000';
  mg.fillRect(0, 0, size, size);
  mg.fillStyle = '#fff';
  mg.beginPath();
  mg.arc(cx, cy, r, 0, Math.PI * 2);
  mg.fill();
  mg.fillRect(cx - r * 0.22, cy - r - r * 0.22, r * 0.44, r * 0.3);
  mg.strokeStyle = '#fff';
  mg.lineWidth = size * 0.012;
  mg.beginPath();
  mg.arc(cx, cy - r - r * 0.3, r * 0.12, 0, Math.PI * 2);
  mg.stroke();
  const px = mg.getImageData(0, 0, size, size).data;
  const data = new Uint8Array(size * size);
  for (let i = 0; i < data.length; i++) data[i] = px[i * 4];
  const mask = await putAsset(await maskToPngBlob({ width: size, height: size, data }), 'mask', 'ornament-mask.png', { parentId: image.id });
  return { image, mask };
}

/** A star/tree silhouette "photo" with concave corners (tests overcuts, facets). */
export async function treePhoto(size = 900): Promise<{ image: AssetMeta; mask: AssetMeta }> {
  const c = new OffscreenCanvas(size, size);
  const g = c.getContext('2d')!;
  g.fillStyle = '#d9d2c3';
  g.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 24) {
    g.fillStyle = y % 48 ? '#cfc7b6' : '#e3dccd';
    g.fillRect(0, y, size, 12);
  }
  const tree = (ctx: OffscreenCanvasRenderingContext2D, fill: string | CanvasGradient) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    const tiers = 4;
    const top = size * 0.08;
    const bottom = size * 0.8;
    ctx.moveTo(size / 2, top);
    for (let i = 1; i <= tiers; i++) {
      const y = top + ((bottom - top) * i) / tiers;
      const half = size * (0.1 + 0.09 * i);
      ctx.lineTo(size / 2 + half, y);
      if (i < tiers) ctx.lineTo(size / 2 + half * 0.45, y);
    }
    for (let i = tiers; i >= 1; i--) {
      const y = top + ((bottom - top) * i) / tiers;
      const half = size * (0.1 + 0.09 * i);
      if (i < tiers) ctx.lineTo(size / 2 - half * 0.45, y);
      ctx.lineTo(size / 2 - half, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(size / 2 - size * 0.05, bottom, size * 0.1, size * 0.12);
  };
  const grad = g.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#2f8f46');
  grad.addColorStop(1, '#0f4a22');
  tree(g, grad);
  g.fillStyle = '#6b4423';
  g.fillRect(size / 2 - size * 0.05, size * 0.8, size * 0.1, size * 0.12);
  for (let i = 0; i < 14; i++) {
    g.fillStyle = ['#e63946', '#f4d35e', '#3a86ff'][i % 3];
    g.beginPath();
    g.arc(size * (0.35 + 0.3 * ((i * 37) % 10) / 10), size * (0.25 + 0.5 * ((i * 53) % 10) / 10), size * 0.018, 0, Math.PI * 2);
    g.fill();
  }
  const image = await putAsset(await canvasBlob(c, 'image/jpeg'), 'source', 'tree.jpg');
  const m = new OffscreenCanvas(size, size);
  const mg = m.getContext('2d')!;
  mg.fillStyle = '#000';
  mg.fillRect(0, 0, size, size);
  tree(mg, '#fff');
  const px = mg.getImageData(0, 0, size, size).data;
  const data = new Uint8Array(size * size);
  for (let i = 0; i < data.length; i++) data[i] = px[i * 4];
  const mask = await putAsset(await maskToPngBlob({ width: size, height: size, data }), 'mask', 'tree-mask.png', { parentId: image.id });
  return { image, mask };
}

/** Loads /samples/<name> (+ optional /samples/<base>.mask.png) if it exists. */
export async function samplePhoto(name: string): Promise<{ image: AssetMeta; mask: AssetMeta | null } | null> {
  const r = await fetch(`/samples/${name}`);
  if (!r.ok) return null;
  const image = await putAsset(await r.blob(), 'source', name);
  const base = name.replace(/\.[^.]+$/, '');
  const mr = await fetch(`/samples/${base}.mask.png`);
  const mask = mr.ok && (mr.headers.get('content-type') ?? '').includes('image') ? await putAsset(await mr.blob(), 'mask', `${base}.mask.png`, { parentId: image.id }) : null;
  return { image, mask };
}
