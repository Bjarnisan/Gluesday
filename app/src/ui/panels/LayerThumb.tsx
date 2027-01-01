/**
 * Small thumbnail of a layer: the built pieces' printed albedo, masked by the cut (fields.R > 0).
 * Redrawn only when the layer's build version changes. OWNER: panels/viewport agent.
 */
import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { engine } from '../../engine/Engine';
import type { BuiltLayer } from '../../build/types';
import type { GlueLayer, GlueTypeId, Layer } from '../../model/types';
import { ShapeGlyph } from './shapeIcons';
import { tapeSwatch } from './swatches';
import { Icon } from '../kit';
import { GlitterThumb } from '../../glitter/ui/glitterThumb';
import { farThumb } from './farThumbs';

const SIZE = 40;

/** Cache of rendered thumbs by build version (cheap to re-mount rows). */
const cache = new Map<string, HTMLCanvasElement>();

const keyOf = (built: BuiltLayer, dpr: number, wide: boolean): string => `${built.version}@${dpr}${wide ? 'w' : ''}`;

function drawBuilt(built: BuiltLayer, dpr: number, wide: boolean): HTMLCanvasElement {
  const key = keyOf(built, dpr, wide);
  const hit = cache.get(key);
  if (hit) return hit;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of built.pieces) {
    x0 = Math.min(x0, p.x + p.pad);
    y0 = Math.min(y0, p.y + p.pad);
    x1 = Math.max(x1, p.x + p.width - p.pad);
    y1 = Math.max(y1, p.y + p.height - p.pad);
  }
  const px = SIZE * dpr;
  const out = document.createElement('canvas');
  out.width = px;
  out.height = px;
  const g = out.getContext('2d')!;
  if (!isFinite(x0) || x1 <= x0 || y1 <= y0) return out;
  const pad = 2 * dpr;
  let k = Math.min((px - pad * 2) / (x1 - x0), (px - pad * 2) / (y1 - y0));
  let ox = (px - (x1 - x0) * k) / 2 - x0 * k;
  let oy = (px - (y1 - y0) * k) / 2 - y0 * k;
  // Long lettering ("MERRY XMAS") squeezed into a square is unreadable: show its first letters
  // big instead (left aligned, fading out to the right).
  const aspect = (x1 - x0) / (y1 - y0);
  const cropped = wide && aspect > 1.8;
  if (cropped) {
    k = Math.min((px - pad * 2) / (y1 - y0), (px * 1.6) / (x1 - x0)) * 0.92;
    ox = pad - x0 * k;
    oy = (px - (y1 - y0) * k) / 2 - y0 * k;
  }
  g.imageSmoothingQuality = 'high';
  for (const p of built.pieces) {
    const { width: w, height: h } = p.albedo;
    if (!w || !h) continue;
    // downsample big pieces while masking (thumb only needs a few px per texel)
    // (handwriting is thin lines: sampled in full, or strokes drop out)
    const step = p.ink ? Math.max(1, Math.min(3, Math.floor(1 / Math.max(1e-3, k) / 4))) : Math.max(1, Math.floor(1 / Math.max(1e-3, k) / 2));
    const sw = Math.ceil(w / step), sh = Math.ceil(h / step);
    const img = new ImageData(sw, sh);
    const src = p.albedo.data;
    const f = p.fields;
    for (let y = 0, j = 0; y < sh; y++) {
      const yy = Math.min(h - 1, y * step);
      for (let x = 0; x < sw; x++, j += 4) {
        const xx = Math.min(w - 1, x * step);
        const i = yy * w + xx;
        if (p.ink) {
          // ink: premultiplied colour, or for felt-tip what it lets through over white
          const a = src[i * 4 + 3];
          if (!a) continue;
          for (let c = 0; c < 3; c++) img.data[j + c] = p.ink.multiply ? 255 - ((255 - src[i * 4 + c]) * 255) / a : (src[i * 4 + c] * 255) / a;
          img.data[j + 3] = a;
          continue;
        }
        const d = f[i * 4];
        if (d <= 0) continue;
        img.data[j] = src[i * 4];
        img.data[j + 1] = src[i * 4 + 1];
        img.data[j + 2] = src[i * 4 + 2];
        img.data[j + 3] = d >= 1 ? 255 : Math.round(d * 255);
      }
    }
    const tmp = new OffscreenCanvas(sw, sh);
    tmp.getContext('2d')!.putImageData(img, 0, 0);
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.35)';
    g.shadowBlur = 1.5 * dpr;
    g.shadowOffsetY = 0.8 * dpr;
    g.drawImage(tmp, 0, 0, sw, sh, ox + p.x * k, oy + p.y * k, w * k, h * k);
    g.restore();
  }
  if (cropped) {
    // fade the cut-off end
    g.save();
    g.globalCompositeOperation = 'destination-out';
    const grad = g.createLinearGradient(px - 9 * dpr, 0, px, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,1)');
    g.fillStyle = grad;
    g.fillRect(px - 9 * dpr, 0, 9 * dpr, px);
    g.restore();
  }
  if (cache.size > 300) cache.delete(cache.keys().next().value!);
  cache.set(key, out);
  return out;
}

/**
 * A stretched piece (Transform.aspect: its width is `aspect` times its height factor): the thumbnail shows the unstretched
 * build squashed along x by the aspect, then shrunk uniformly to stay inside the square (cheap: the cached build image is
 * only redrawn with another transform while a handle is dragged).
 */
function drawStretched(g: CanvasRenderingContext2D, src: HTMLCanvasElement, aspect: number): void {
  if (!(aspect > 0) || Math.abs(aspect - 1) < 1e-6) {
    g.drawImage(src, 0, 0);
    return;
  }
  const u = 1 / Math.max(1, aspect);
  g.save();
  g.translate(src.width / 2, src.height / 2);
  g.scale(aspect * u, u);
  g.drawImage(src, -src.width / 2, -src.height / 2);
  g.restore();
}

interface PieceThumbProps {
  layerId: string;
  wide?: boolean;
  aspect?: number;
  /** A flat shape of glitter paper is coloured here, as its built picture is the pale sheet under the flakes. */
  tint?: string;
  /** The piece is hidden: faint (in a row far from sight; a whole row does that itself). */
  faint?: boolean;
}

/** Draws the piece as it is cut now; `bare`: only the empty picture, where it is not at hand and would take a while. True: it is there. */
function drawPiece(c: HTMLCanvasElement, props: PieceThumbProps, bare: boolean): boolean {
  const built = engine.builder.latest(props.layerId), dpr = Math.min(2, window.devicePixelRatio || 1);
  c.width = SIZE * dpr;
  c.height = SIZE * dpr;
  if (!built) return true;
  if (bare && !cache.has(keyOf(built, dpr, !!props.wide))) return false;
  const g = c.getContext('2d')!;
  if (props.faint) g.globalAlpha = 0.4;
  drawStretched(g, drawBuilt(built, dpr, !!props.wide), props.aspect ?? 1);
  g.globalAlpha = 1;
  if (props.tint) {
    g.save();
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = props.tint;
    g.fillRect(0, 0, c.width, c.height);
    g.restore();
  }
  return true;
}

function PieceThumb(props: PieceThumbProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [version, setVersion] = useState(() => engine.builder.latest(props.layerId)?.version ?? '');
  useEffect(() => {
    setVersion(engine.builder.latest(props.layerId)?.version ?? '');
    return engine.builder.onBuilt((id, built) => {
      if (id === props.layerId) setVersion(built.version);
    });
  }, [props.layerId]);
  // (one that was drawn before is there with its row: a row that comes into sight has its picture)
  useLayoutEffect(() => {
    const c = ref.current;
    if (!c || drawPiece(c, props, true)) return;
    // let the frame settle before the CPU work
    const t = setTimeout(() => {
      try {
        drawPiece(c, props, false);
      } catch {
        /* ignore */
      }
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, props.layerId, props.wide, props.aspect, props.tint]);
  return <canvas ref={ref} className="lp-thumb-canvas" style={{ width: SIZE, height: SIZE }} />;
}

/** The same in a row far from sight: drawn when there is time (farThumbs.ts). */
function FarPieceThumb(props: PieceThumbProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(
    () =>
      farThumb(props.layerId, () => {
        const c = ref.current, sign = c?.nextElementSibling;
        if (c) drawPiece(c, props, false);
        // (the sign of a shape goes when its picture is there)
        if (sign && engine.builder.latest(props.layerId)) (sign as SVGElement).style.display = 'none';
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [props.layerId, props.wide, props.aspect, props.tint, props.faint],
  );
  return <canvas ref={ref} className="lp-thumb-canvas" width={SIZE} height={SIZE} />;
}

/** Colour of a dried smear of each paintable glue in the thumbnail. */
const GLUE_INK: Partial<Record<GlueTypeId, string>> = {
  'glue-stick': 'rgba(236, 231, 214, 0.9)',
  pva: 'rgba(250, 248, 240, 0.95)',
  'rubber-cement': 'rgba(214, 164, 70, 0.85)',
  spray: 'rgba(240, 238, 230, 0.7)',
  'glitter-glue': '#d9a62b',
  'hot-glue': 'rgba(246, 244, 236, 0.95)',
};

/** The glue layer's strokes, drawn as fat smears scaled into the thumbnail. */
function GlueThumb(props: { layer: GlueLayer; dpi: number }) {
  const { layer } = props;
  const k = props.dpi / 25.4;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of layer.strokes) {
    const r = (s.widthMm * k) / 2;
    for (const [x, y] of s.points) {
      x0 = Math.min(x0, x - r); y0 = Math.min(y0, y - r);
      x1 = Math.max(x1, x + r); y1 = Math.max(y1, y + r);
    }
  }
  if (!isFinite(x0)) {
    return (
      <span className="lp-thumb lp-thumb-glue">
        <Icon name="glue" />
      </span>
    );
  }
  const pad = 3;
  const sc = Math.min((SIZE - pad * 2) / Math.max(1, x1 - x0), (SIZE - pad * 2) / Math.max(1, y1 - y0));
  const ox = (SIZE - (x1 - x0) * sc) / 2 - x0 * sc;
  const oy = (SIZE - (y1 - y0) * sc) / 2 - y0 * sc;
  const ink = GLUE_INK[layer.glue] ?? 'rgba(245, 242, 232, 0.9)';
  const paths = layer.strokes.map((s) => ({
    d: s.points.map(([x, y], i) => `${i ? 'L' : 'M'}${(ox + x * sc).toFixed(1)} ${(oy + y * sc).toFixed(1)}`).join('') + (s.points.length === 1 ? 'l0.01 0' : ''),
    w: Math.max(1.5, s.widthMm * k * sc),
  }));
  return (
    <span className="lp-thumb lp-thumb-glue">
      <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden>
        {paths.map((p, i) => (
          <path key={`s${i}`} d={p.d} fill="none" stroke="rgba(60, 45, 30, 0.35)" strokeWidth={p.w + 1.6} strokeLinecap="round" strokeLinejoin="round" />
        ))}
        {paths.map((p, i) => (
          <path key={`g${i}`} d={p.d} fill="none" stroke={ink} strokeWidth={p.w} strokeLinecap="round" strokeLinejoin="round" />
        ))}
        {layer.glue === 'glitter-glue' &&
          paths.map((p, i) => <path key={`x${i}`} d={p.d} fill="none" stroke="#fff6c0" strokeWidth={Math.max(1, p.w * 0.35)} strokeDasharray="0.5 2.5" strokeLinecap="round" />)}
      </svg>
    </span>
  );
}

function ThumbImpl(props: { layer: Layer; dpi: number; far?: boolean; faint?: boolean }) {
  const l = props.layer, Piece = props.far ? FarPieceThumb : PieceThumb;
  if (l.kind === 'tape') {
    return (
      <span className="lp-thumb lp-thumb-tape">
        <span className="lp-tape-strip" style={{ background: tapeSwatch(l.tape, l.color), transform: `rotate(${(l.transform.rotation * 180) / Math.PI}deg)` }} />
      </span>
    );
  }
  if (l.kind === 'glue') return <GlueThumb layer={l} dpi={props.dpi} />;
  if (l.kind === 'glitter') return <GlitterThumb layer={l} />;
  if (l.kind === 'craft') {
    return (
      <span className="lp-thumb">
        <Icon name={l.craft} size={26} />
      </span>
    );
  }
  // (a shape cut from glitter paper with nothing printed on it, as the cat's paw prints are)
  const paper = l.kind === 'image' ? l.look.paper : undefined;
  const tint = paper?.type === 'glitter' && paper.printMode === 'silhouette' ? (paper.tint ?? undefined) : undefined;
  return (
    <span className={props.faint ? 'lp-thumb is-faint' : 'lp-thumb'}>
      <Piece layerId={l.id} wide={l.kind === 'text' || !!tint} aspect={l.transform.aspect} tint={tint} faint={props.faint} />
      {l.kind === 'shape' && !l.look.paper?.sheetId && !engine.builder.latest(l.id) && <ShapeGlyph kind={l.shape} size={26} color={l.fill.kind === 'color' ? l.fill.color : undefined} />}
    </span>
  );
}

export const LayerThumb = memo(ThumbImpl);
