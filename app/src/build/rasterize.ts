/**
 * Rasterises a cut into GPU-ready textures. OWNER: geometry/cut agent.
 * PLACEHOLDER: crude fields (no real distance transform). Replace with the real implementation
 * (antialiased polygon raster + exact signed EDT + flaps/creases/slits/lift + albedo + glue map).
 */
import type { BuiltPiece, CutResult, PieceSource, Ring } from './types';
import { getPaperType } from '../model/papers';
import { buildGlueMap } from '../glue/glueMap';

export function rasterizePiece(src: PieceSource, cut: CutResult, pxPerMm: number): BuiltPiece {
  const paper = getPaperType(src.look.paper.type);
  const pad = Math.ceil(12 * pxPerMm);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const r of cut.rings) for (const [x, y] of r) {
    minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
  }
  if (!isFinite(minX)) { minX = 0; minY = 0; maxX = 1; maxY = 1; }
  const ox = Math.floor(minX) - pad;
  const oy = Math.floor(minY) - pad;
  const w = Math.ceil(maxX) - ox + pad;
  const h = Math.ceil(maxY) - oy + pad;

  const c = new OffscreenCanvas(w, h);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  for (const r of cut.rings) {
    r.forEach(([x, y], i) => (i ? ctx.lineTo(x - ox, y - oy) : ctx.moveTo(x - ox, y - oy)));
    ctx.closePath();
  }
  ctx.fill('evenodd');
  const cov = ctx.getImageData(0, 0, w, h).data;
  const fields = new Float32Array(w * h * 4);
  for (let i = 0; i < w * h; i++) fields[i * 4] = cov[i * 4 + 3] > 127 ? 4 : -4;

  // albedo
  const a = new OffscreenCanvas(w, h);
  const actx = a.getContext('2d', { willReadFrequently: true })!;
  actx.fillStyle = src.look.paper.tint ?? paper.baseColor;
  actx.fillRect(0, 0, w, h);
  const f = src.fill;
  if (f.kind === 'color') { actx.fillStyle = f.color; actx.fillRect(0, 0, w, h); }
  else if (f.kind === 'image') actx.drawImage(f.image, f.sx, f.sy, f.sw, f.sh, f.dx - ox, f.dy - oy, f.dw, f.dh);
  else { actx.fillStyle = f.paperColor; actx.fillRect(0, 0, w, h); actx.save(); actx.translate(-ox, -oy); f.draw(actx, src.mask.width, src.mask.height); actx.restore(); }
  const albedo = actx.getImageData(0, 0, w, h);
  // alpha = subject mask
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const mx = x + ox, my = y + oy;
    const inside = mx >= 0 && my >= 0 && mx < src.mask.width && my < src.mask.height ? src.mask.data[my * src.mask.width + mx] : 0;
    albedo.data[(y * w + x) * 4 + 3] = inside;
  }

  const rings: Ring[] = cut.rings.map((r) => r.map(([x, y]) => [x + src.originX, y + src.originY]));
  const glue = buildGlueMap({ cut, rectX: ox, rectY: oy, width: w, height: h, look: src.look, paper, pxPerMm, seed: src.seed });
  return {
    key: src.key,
    x: ox + src.originX,
    y: oy + src.originY,
    width: w,
    height: h,
    pad,
    albedo: { width: w, height: h, data: albedo.data },
    fields,
    glue,
    look: src.look,
    paper,
    elevationMm: src.elevationMm,
    rings,
    seed: src.seed,
    version: `${src.key}:${src.seed}:${w}x${h}:${Math.random().toString(36).slice(2, 8)}`,
  };
}
