/**
 * Shape layers -> paper pieces (stars, trees, hearts, snowflakes...). OWNER: fonts agent.
 * PLACEHOLDER: rectangle / ellipse only.
 */
import type { PieceSource, SourceContext } from './types';
import type { ShapeLayer } from '../model/types';

export function shapeSources(layer: ShapeLayer, ctx: SourceContext): PieceSource[] {
  const w = Math.max(2, Math.round(layer.width * ctx.buildScale));
  const h = Math.max(2, Math.round(layer.height * ctx.buildScale));
  const c = new OffscreenCanvas(w, h);
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#fff';
  if (layer.shape === 'circle') {
    g.beginPath();
    g.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    g.fill();
  } else g.fillRect(0, 0, w, h);
  const img = g.getImageData(0, 0, w, h).data;
  const data = new Uint8Array(w * h);
  for (let i = 0; i < data.length; i++) data[i] = img[i * 4 + 3];
  return [
    {
      key: 'main',
      mask: { width: w, height: h, data },
      originX: -w / 2,
      originY: -h / 2,
      fill: layer.fill.kind === 'color' ? { kind: 'color', color: layer.fill.color } : { kind: 'color', color: '#ccc' },
      look: ctx.look,
      elevationMm: 0,
      marginMm: 0,
      seed: layer.seed,
    },
  ];
}
