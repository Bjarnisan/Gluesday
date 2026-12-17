/**
 * Text layer -> paper pieces. OWNER: fonts agent.
 * PLACEHOLDER: draws each letter with a bundled webfont into a mask, one piece per glyph.
 */
import type { PieceSource, SourceContext } from '../build/types';
import type { TextLayer } from '../model/types';

export async function letteringSources(layer: TextLayer, ctx: SourceContext): Promise<PieceSource[]> {
  const capPx = layer.sizeMm * ctx.pxPerMm * ctx.buildScale;
  const fontPx = capPx / 0.72;
  const font = `700 ${fontPx}px "Archivo Black", sans-serif`;
  await document.fonts.load(font);
  const out: PieceSource[] = [];
  const chars = [...layer.text.replace(/\n/g, ' ')];
  const measure = new OffscreenCanvas(4, 4).getContext('2d')!;
  measure.font = font;
  const widths = chars.map((ch) => measure.measureText(ch).width + layer.letterSpacing * fontPx);
  const total = widths.reduce((a, b) => a + b, 0);
  let x = -total / 2;
  chars.forEach((ch, i) => {
    const w = Math.ceil(widths[i]);
    if (ch.trim()) {
      const h = Math.ceil(fontPx * 1.2);
      const c = new OffscreenCanvas(w + 4, h);
      const g = c.getContext('2d', { willReadFrequently: true })!;
      g.font = font;
      g.fillStyle = '#fff';
      g.textBaseline = 'alphabetic';
      g.fillText(ch, 2, fontPx * 0.95);
      const img = g.getImageData(0, 0, c.width, c.height).data;
      const data = new Uint8Array(c.width * c.height);
      for (let j = 0; j < data.length; j++) data[j] = img[j * 4 + 3];
      const color = layer.palette[i % Math.max(1, layer.palette.length)] ?? '#b3202a';
      out.push({
        key: `g${i}`,
        mask: { width: c.width, height: c.height, data },
        originX: x,
        originY: -h / 2,
        fill: { kind: 'color', color: layer.letterColors[i] ?? color },
        look: ctx.look,
        elevationMm: 0,
        marginMm: 0,
        seed: layer.seed + i * 7919,
      });
    }
    x += widths[i];
  });
  return out;
}
